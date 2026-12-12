/**
 * Makes llama.rn build on iOS with React Native 0.88. Runs after every `npm install` (postinstall).
 *
 * llama.rn's `install` method reaches the JavaScript runtime through RCTCxxBridge, the legacy bridge
 * class React Native 0.88 removed, so RNLlama.mm no longer compiles for iOS. React Native's
 * replacement is the RCTTurboModuleWithJSIBindings protocol: it calls
 * installJSIBindingsWithRuntime:callInvoker: on the JS thread when the module is created. React
 * Native only does that for real TurboModules (classes that conform to RCTTurboModule); without it
 * the module is loaded through the legacy interop layer, the hook never runs, and the app says "JSI
 * bindings not installed". llama.rn's JavaScript only calls `install` when global.llamaInitContext
 * is missing, so with the bindings installed by that hook `install` isn't needed; it keeps the
 * install:reject: selector the codegen spec calls. Android isn't touched.
 *
 * Safe to run more than once. Fails loudly if llama.rn's files changed, so a newer llama.rn that
 * no longer needs it (or needs a new one) gets noticed: then update or delete this script.
 */
const fs = require('fs')
const path = require('path')

const ios = path.join(__dirname, '..', 'node_modules', 'llama.rn', 'ios')
const header = path.join(ios, 'RNLlama.h')
const impl = path.join(ios, 'RNLlama.mm')

if (!fs.existsSync(impl)) {
  console.log('[patch-llama-rn] llama.rn not installed, nothing to do')
  process.exit(0)
}

function replaceOnce(file, from, to) {
  const text = fs.readFileSync(file, 'utf8')
  if (text.includes(to)) return
  const count = text.split(from).length - 1
  if (count !== 1) {
    console.error(`[patch-llama-rn] ${path.basename(file)} changed (expected text found ${count} times): update scripts/patch-llama-rn.js`)
    process.exit(1)
  }
  fs.writeFileSync(file, text.replace(from, to))
}

replaceOnce(header, '#import <ReactCommon/RCTTurboModule.h>\n', '#import <ReactCommon/RCTTurboModule.h>\n#import <ReactCommon/RCTTurboModuleWithJSIBindings.h>\n')
{
  // Also upgrades the first version of this patch, which left out RCTTurboModule.
  const want = '@interface RNLlama : NSObject <RCTBridgeModule, RCTTurboModule, RCTTurboModuleWithJSIBindings>\n'
  const h = fs.readFileSync(header, 'utf8')
  if (!h.includes(want)) {
    const re = /@interface RNLlama : NSObject <RCTBridgeModule(, RCTTurboModuleWithJSIBindings)?>\n/
    if (!re.test(h)) {
      console.error('[patch-llama-rn] RNLlama.h changed: update scripts/patch-llama-rn.js')
      process.exit(1)
    }
    fs.writeFileSync(header, h.replace(re, want))
  }
}

let text = fs.readFileSync(impl, 'utf8')
// Upgrade the first version of this patch: as a TurboModule, `install` must use the codegen selector.
const oldInstall = 'RCT_EXPORT_METHOD(install:(RCTPromiseResolveBlock)resolve\n                 withRejecter:(RCTPromiseRejectBlock)reject)\n{\n    resolve(@false);'
if (text.includes('installJSIBindingsWithRuntime') && text.includes(oldInstall)) {
  text = text.replace(oldInstall, 'RCT_EXPORT_METHOD(install:(RCTPromiseResolveBlock)resolve\n                  reject:(RCTPromiseRejectBlock)reject)\n{\n    resolve(@false);')
  fs.writeFileSync(impl, text)
}
if (!text.includes('installJSIBindingsWithRuntime')) {
  const start = text.indexOf('RCT_EXPORT_METHOD(install:')
  const end = text.indexOf('- (void)invalidate {')
  if (start < 0 || end < start) {
    console.error('[patch-llama-rn] RNLlama.mm changed: update scripts/patch-llama-rn.js')
    process.exit(1)
  }
  const patched = `// Patched by Capri Mobile (scripts/patch-llama-rn.js): React Native 0.88 has no RCTCxxBridge, so
// the bindings are installed here when the module is created.
- (void)installJSIBindingsWithRuntime:(facebook::jsi::Runtime &)runtime
                          callInvoker:(const std::shared_ptr<facebook::react::CallInvoker> &)callInvoker
{
    rnllama_jsi::installJSIBindings(runtime, callInvoker);
}

RCT_EXPORT_METHOD(install:(RCTPromiseResolveBlock)resolve
                  reject:(RCTPromiseRejectBlock)reject)
{
    resolve(@false);
}

`
  fs.writeFileSync(impl, text.slice(0, start) + patched + text.slice(end))
}
console.log('[patch-llama-rn] llama.rn patched for React Native 0.88 (iOS)')
