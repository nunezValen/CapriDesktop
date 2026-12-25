/**
 * Release builds signed with Capri Mobile's own key instead of the shared debug one. The key is never
 * in the repository: its properties file (storeFile, storePassword, keyAlias, keyPassword) is given
 * with the CAPRI_KEYSTORE_PROPERTIES environment variable or the capriKeystoreProperties Gradle
 * property. Without it, release builds fall back to the debug key (for local testing only).
 */
const { withAppBuildGradle } = require('expo/config-plugins')

const RELEASE_CONFIG = `
        release {
            def capriProps = System.getenv('CAPRI_KEYSTORE_PROPERTIES') ?: findProperty('capriKeystoreProperties')
            if (capriProps && file(capriProps).exists()) {
                def p = new Properties()
                file(capriProps).withInputStream { p.load(it) }
                storeFile file(p['storeFile'])
                storePassword p['storePassword']
                keyAlias p['keyAlias']
                keyPassword p['keyPassword']
            }
        }`

const USE_RELEASE = `signingConfig ((System.getenv('CAPRI_KEYSTORE_PROPERTIES') ?: findProperty('capriKeystoreProperties')) ? signingConfigs.release : signingConfigs.debug)`

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (cfg) => {
    let gradle = cfg.modResults.contents
    if (!gradle.includes('CAPRI_KEYSTORE_PROPERTIES')) {
      gradle = gradle.replace(/signingConfigs\s*\{/, (m) => `${m}${RELEASE_CONFIG}`)
      // The release build type: the signingConfig after "release {" inside buildTypes
      gradle = gradle.replace(/(buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?)signingConfig signingConfigs\.debug/, `$1${USE_RELEASE}`)
    }
    cfg.modResults.contents = gradle
    return cfg
  })
}
