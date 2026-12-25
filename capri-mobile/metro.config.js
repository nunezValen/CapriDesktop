// Metro, Expo's defaults plus: never look inside native build folders. Each Android build leaves tens
// of thousands of intermediate files in node_modules/*/android/build, and watching them all made the
// dev server time out ("Failed to start watch mode").
const { getDefaultConfig } = require('expo/metro-config')

const config = getDefaultConfig(__dirname)

const nativeBuildDirs = [
  /[\/]android[\/](?:build|\.cxx|\.gradle|app[\/]build|app[\/]\.cxx)[\/].*/,
  /[\/]ios[\/](?:build|Pods)[\/].*/,
  /[\/]node_modules[\/]llama\.rn[\/](?:ios|cpp)[\/].*/
]
const existing = config.resolver.blockList
config.resolver.blockList = [...(Array.isArray(existing) ? existing : existing ? [existing] : []), ...nativeBuildDirs]

module.exports = config
