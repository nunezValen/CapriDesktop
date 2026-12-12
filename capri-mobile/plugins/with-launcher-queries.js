// Android 11+ hides other apps unless the manifest says which ones it needs to see. Capri opens any
// app the user names, so she asks to see every app with a launcher icon, plus the ones links go to.
const { withAndroidManifest } = require('expo/config-plugins')

const QUERIES = [
  { action: 'android.intent.action.MAIN', category: 'android.intent.category.LAUNCHER' },
  { action: 'android.intent.action.VIEW', data: { scheme: 'https' } },
  { action: 'android.intent.action.VIEW', data: { scheme: 'spotify' } },
  { action: 'android.intent.action.DIAL' },
  { action: 'android.intent.action.SENDTO', data: { scheme: 'smsto' } },
  { action: 'android.intent.action.SENDTO', data: { scheme: 'mailto' } },
  { action: 'android.intent.action.SET_TIMER' },
  { action: 'android.intent.action.SET_ALARM' },
  { action: 'android.speech.RecognitionService' },
  { action: 'android.media.action.MEDIA_PLAY_FROM_SEARCH' }
]

module.exports = function withLauncherQueries(config) {
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest
    const queries = (manifest.queries = manifest.queries || [{}])
    const block = queries[0]
    block.intent = block.intent || []
    for (const q of QUERIES) {
      const intent = { action: [{ $: { 'android:name': q.action } }] }
      if (q.category) intent.category = [{ $: { 'android:name': q.category } }]
      if (q.data) intent.data = [{ $: Object.fromEntries(Object.entries(q.data).map(([k, v]) => [`android:${k}`, v])) }]
      block.intent.push(intent)
    }
    return cfg
  })
}
