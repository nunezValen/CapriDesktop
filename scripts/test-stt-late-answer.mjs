import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { after, mock, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-stt-test-'))
after(() => fs.rmSync(tmp, { recursive: true, force: true }))

const state = (globalThis.__capriSttTest = { worker: null })
const used = 'clearLanguageOf detectLanguage strayLanguageOf isCloudMode llmFetch huggingFaceEnv speechModelsDir localFfmpegPath stripLookTags app transcribeInCloud ollamaService IPC_CHANNELS'
const MOCKS = `
${used.split(' ').map((n) => `export const ${n} = () => ({})`).join('\n')}
export const envFilePath = () => ${JSON.stringify(path.join(tmp, 'none'))}
export const voiceDataDir = () => ${JSON.stringify(tmp)}
export const pythonPath = () => 'python'
export const scriptPath = (name) => name
export const isMac = false
export const consciousnessService = { getLanguageSettings: () => ({ sttEngine: 'whisper-small', micLang: 'auto' }), getPreferredLanguage: () => 'en' }
export const spawn = () => globalThis.__capriSttTest.worker
`
const bundle = path.join(tmp, 'voice.cjs')
await build({
  entryPoints: [fileURLToPath(new URL('../src/main/services/voice-service.ts', import.meta.url))],
  outfile: bundle,
  bundle: true,
  platform: 'node',
  format: 'cjs',
  plugins: [{
    name: 'mocks',
    setup(b) {
      b.onResolve({ filter: /^electron$|^child_process$|^\.\.?\// }, (a) => (a.path.endsWith('/qwen-tts') ? undefined : { path: 'mocks', namespace: 'mocks' }))
      b.onLoad({ filter: /.*/, namespace: 'mocks' }, () => ({ contents: MOCKS, loader: 'js' }))
    }
  }]
})

test('the late answer to a timed out partial is not taken as the final transcription', async () => {
  const requests = []
  const worker = Object.assign(new EventEmitter(), {
    stdout: new EventEmitter(),
    stderr: new EventEmitter(),
    stdin: Object.assign(new EventEmitter(), { write: (line) => requests.push(JSON.parse(line)) }),
    kill() {}
  })
  state.worker = worker
  const say = (msg) => worker.stdout.emit('data', JSON.stringify(msg) + '\n')

  mock.timers.enable({ apis: ['setTimeout'] })
  const { voiceService } = createRequire(import.meta.url)(bundle)
  voiceService.ensureWorker()
  say({ ready: true })

  const partial = voiceService.transcribe(Buffer.from('half'), true)
  mock.timers.tick(5000)
  const final = voiceService.transcribe(Buffer.from('whole'))
  mock.timers.tick(10000)
  assert.equal((await partial).success, false)

  say({ id: requests[0].id, success: true, text: 'half a' })
  say({ id: requests[1].id, success: true, text: 'half a sentence' })
  assert.equal((await final).text, 'half a sentence')
  mock.timers.reset()
})
