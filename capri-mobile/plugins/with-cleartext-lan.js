// Capri Desktop listens on ws:// on the local network. Release builds of Android refuse clear-text
// sockets unless the app allows them; the frames themselves are sealed (tweetnacl box), so nothing
// readable crosses the Wi-Fi either way.
const { withAndroidManifest } = require('expo/config-plugins')

module.exports = function withCleartextLan(config) {
  return withAndroidManifest(config, (cfg) => {
    const app = cfg.modResults.manifest.application?.[0]
    if (app) app.$['android:usesCleartextTraffic'] = 'true'
    return cfg
  })
}
