import { Linking, Platform } from 'react-native'
import { hasNativeApps, isAndroidAppInstalled, listLaunchableApps, openAndroidApp, playFromSearch, type LaunchableApp } from '../../modules/capri-apps'

/**
 * Apps people ask for by name. On Android any installed app can be opened (the native module lists
 * them); this table adds nicknames and the iPhone side, where an app can only be opened through a
 * URL scheme it declares.
 */
interface KnownApp {
  name: string
  aliases: string[]
  android?: string
  ios?: string
  /** Fallback when the app isn't installed */
  web?: string
}

export const KNOWN_APPS: KnownApp[] = [
  { name: 'Spotify', aliases: ['spotify', 'spoti'], android: 'com.spotify.music', ios: 'spotify://', web: 'https://open.spotify.com' },
  { name: 'YouTube', aliases: ['youtube', 'yt', 'yutub', 'iutub'], android: 'com.google.android.youtube', ios: 'youtube://', web: 'https://www.youtube.com' },
  { name: 'YouTube Music', aliases: ['youtube music', 'yt music'], android: 'com.google.android.apps.youtube.music', ios: 'youtubemusic://', web: 'https://music.youtube.com' },
  { name: 'WhatsApp', aliases: ['whatsapp', 'wpp', 'wasap', 'guasap', 'whats', 'wsp'], android: 'com.whatsapp', ios: 'whatsapp://', web: 'https://web.whatsapp.com' },
  { name: 'Instagram', aliases: ['instagram', 'insta', 'ig'], android: 'com.instagram.android', ios: 'instagram://', web: 'https://www.instagram.com' },
  { name: 'TikTok', aliases: ['tiktok', 'tik tok'], android: 'com.zhiliaoapp.musically', ios: 'tiktok://', web: 'https://www.tiktok.com' },
  { name: 'X', aliases: ['twitter', 'x'], android: 'com.twitter.android', ios: 'twitter://', web: 'https://x.com' },
  { name: 'Facebook', aliases: ['facebook', 'face', 'fb'], android: 'com.facebook.katana', ios: 'fb://', web: 'https://www.facebook.com' },
  { name: 'Telegram', aliases: ['telegram'], android: 'org.telegram.messenger', ios: 'telegram://', web: 'https://web.telegram.org' },
  { name: 'Discord', aliases: ['discord', 'disc'], android: 'com.discord', ios: 'discord://', web: 'https://discord.com/app' },
  { name: 'Twitch', aliases: ['twitch'], android: 'tv.twitch.android.app', ios: 'twitch://', web: 'https://www.twitch.tv' },
  { name: 'Netflix', aliases: ['netflix'], android: 'com.netflix.mediaclient', ios: 'nflx://', web: 'https://www.netflix.com' },
  { name: 'Google Maps', aliases: ['maps', 'google maps', 'mapas', 'mapa'], android: 'com.google.android.apps.maps', ios: 'comgooglemaps://', web: 'https://maps.google.com' },
  { name: 'Gmail', aliases: ['gmail', 'mail', 'correo', 'email'], android: 'com.google.android.gm', ios: 'googlegmail://', web: 'https://mail.google.com' },
  { name: 'Uber', aliases: ['uber'], android: 'com.ubercab', ios: 'uber://', web: 'https://m.uber.com' },
  { name: 'Waze', aliases: ['waze'], android: 'com.waze', ios: 'waze://', web: 'https://www.waze.com' },
  { name: 'Reddit', aliases: ['reddit'], android: 'com.reddit.frontpage', ios: 'reddit://', web: 'https://www.reddit.com' },
  { name: 'Steam', aliases: ['steam'], android: 'com.valvesoftware.android.steam.community', ios: 'steam://', web: 'https://store.steampowered.com' },
  { name: 'Mercado Pago', aliases: ['mercado pago', 'mercadopago'], android: 'com.mercadopago.wallet', ios: 'mercadopago://', web: 'https://www.mercadopago.com' },
  { name: 'Mercado Libre', aliases: ['mercado libre', 'mercadolibre', 'meli'], android: 'com.mercadolibre', ios: 'meli://', web: 'https://www.mercadolibre.com' },
  { name: 'Chrome', aliases: ['chrome', 'navegador', 'browser'], android: 'com.android.chrome', ios: 'googlechrome://', web: 'https://www.google.com' },
  // iPhone apps and more popular ones, opened through their URL schemes on iOS (each scheme must be
  // in app.json's LSApplicationQueriesSchemes, which iOS caps at 50). On Android they're found among
  // the installed apps by name.
  { name: 'Apple Music', aliases: ['apple music', 'musica de apple', 'itunes'], ios: 'music://', web: 'https://music.apple.com' },
  { name: 'Photos', aliases: ['fotos', 'photos', 'galeria', 'gallery', 'mis fotos'], ios: 'photos-redirect://' },
  { name: 'Calendar', aliases: ['calendario', 'calendar', 'agenda'], ios: 'calshow://' },
  { name: 'Notes', aliases: ['notas', 'notes', 'apple notes'], ios: 'mobilenotes://' },
  { name: 'Reminders', aliases: ['recordatorios', 'reminders'], ios: 'x-apple-reminderkit://' },
  { name: 'Shortcuts', aliases: ['atajos', 'shortcuts'], ios: 'shortcuts://' },
  { name: 'Apple Maps', aliases: ['apple maps', 'mapas de apple'], ios: 'maps://' },
  { name: 'Files', aliases: ['archivos', 'files', 'mis archivos'], ios: 'shareddocuments://' },
  { name: 'Snapchat', aliases: ['snapchat', 'snap'], android: 'com.snapchat.android', ios: 'snapchat://', web: 'https://www.snapchat.com' },
  { name: 'Pinterest', aliases: ['pinterest'], android: 'com.pinterest', ios: 'pinterest://', web: 'https://www.pinterest.com' },
  { name: 'LinkedIn', aliases: ['linkedin', 'linked in'], android: 'com.linkedin.android', ios: 'linkedin://', web: 'https://www.linkedin.com' },
  { name: 'Messenger', aliases: ['messenger', 'facebook messenger'], android: 'com.facebook.orca', ios: 'fb-messenger://', web: 'https://www.messenger.com' },
  { name: 'Disney+', aliases: ['disney', 'disney plus', 'disney+'], android: 'com.disney.disneyplus', ios: 'disneyplus://', web: 'https://www.disneyplus.com' },
  { name: 'Duolingo', aliases: ['duolingo', 'duo'], android: 'com.duolingo', ios: 'duolingo://', web: 'https://www.duolingo.com' },
  { name: 'Zoom', aliases: ['zoom'], android: 'us.zoom.videomeetings', ios: 'zoomus://', web: 'https://zoom.us' },
  { name: 'Teams', aliases: ['teams', 'microsoft teams'], android: 'com.microsoft.teams', ios: 'msteams://', web: 'https://teams.microsoft.com' },
  { name: 'Outlook', aliases: ['outlook', 'hotmail'], android: 'com.microsoft.office.outlook', ios: 'ms-outlook://', web: 'https://outlook.live.com' },
  { name: 'Google', aliases: ['google', 'app de google'], android: 'com.google.android.googlequicksearchbox', ios: 'google://', web: 'https://www.google.com' },
  { name: 'Google Drive', aliases: ['drive', 'google drive'], android: 'com.google.android.apps.docs', ios: 'googledrive://', web: 'https://drive.google.com' },
  { name: 'Google Photos', aliases: ['google photos', 'google fotos', 'fotos de google'], android: 'com.google.android.apps.photos', ios: 'googlephotos://', web: 'https://photos.google.com' },
  { name: 'Shazam', aliases: ['shazam'], android: 'com.shazam.android', ios: 'shazam://', web: 'https://www.shazam.com' },
  { name: 'SoundCloud', aliases: ['soundcloud', 'sound cloud'], android: 'com.soundcloud.android', ios: 'soundcloud://', web: 'https://soundcloud.com' },
  { name: 'Deezer', aliases: ['deezer'], android: 'deezer.android.app', ios: 'deezer://', web: 'https://www.deezer.com' },
  { name: 'PayPal', aliases: ['paypal'], android: 'com.paypal.android.p2pmobile', ios: 'paypal://', web: 'https://www.paypal.com' },
  { name: 'Signal', aliases: ['signal'], android: 'org.thoughtcrime.securesms', ios: 'sgnl://', web: 'https://signal.org' },
  { name: 'Slack', aliases: ['slack'], android: 'com.Slack', ios: 'slack://', web: 'https://app.slack.com' },
  { name: 'Notion', aliases: ['notion'], android: 'notion.id', ios: 'notion://', web: 'https://www.notion.so' },
  { name: 'Prime Video', aliases: ['prime video', 'amazon prime', 'prime'], android: 'com.amazon.avod.thirdpartyclient', ios: 'aiv://', web: 'https://www.primevideo.com' },
  { name: 'Camera', aliases: ['camara', 'camera', 'la camara'], ios: undefined },
  { name: 'Settings', aliases: ['ajustes', 'configuracion', 'settings', 'config'], android: 'com.android.settings', ios: 'app-settings:' }
]

export const normalize = (s: string): string =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

function editDistance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 3) return 99
  const dp = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0]
    dp[0] = i
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j]
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1))
      prev = tmp
    }
  }
  return dp[b.length]
}

let installed: LaunchableApp[] | null = null
let installedAt = 0

async function installedApps(): Promise<LaunchableApp[]> {
  // The list changes when the user installs something: refreshed every few minutes
  if (!installed || Date.now() - installedAt > 5 * 60 * 1000) {
    installed = await listLaunchableApps()
    installedAt = Date.now()
  }
  return installed
}

export function findKnownApp(query: string): KnownApp | null {
  const q = normalize(query)
  if (!q) return null
  return (
    KNOWN_APPS.find((a) => a.aliases.includes(q) || normalize(a.name) === q) ||
    KNOWN_APPS.find((a) => a.aliases.some((al) => al.length > 3 && (q.startsWith(al) || al.startsWith(q)))) ||
    null
  )
}

/** The installed Android app whose name is closest to what the user said */
async function findInstalled(query: string): Promise<LaunchableApp | null> {
  const q = normalize(query)
  const apps = await installedApps()
  if (!q || !apps.length) return null
  const scored = apps.map((a) => {
    const label = normalize(a.label)
    let score = 99
    if (label === q) score = 0
    else if (label.startsWith(q) || q.startsWith(label)) score = 1
    else if (label.split(' ').includes(q)) score = 2
    else if (label.includes(q)) score = 3
    else score = 4 + editDistance(label, q)
    return { a, score }
  })
  scored.sort((x, y) => x.score - y.score)
  const best = scored[0]
  return best && best.score <= 6 ? best.a : null
}

export interface OpenResult {
  ok: boolean
  /** The app's name as it was opened */
  name: string
  /** It wasn't installed: its web page opened instead */
  web?: boolean
}

/** `phoneOnly`: no web page as a fallback (the PC can open it instead) */
export async function openApp(query: string, opts: { phoneOnly?: boolean } = {}): Promise<OpenResult> {
  const known = findKnownApp(query)
  if (Platform.OS === 'android') {
    if (known?.android && openAndroidApp(known.android)) return { ok: true, name: known.name }
    if (hasNativeApps) {
      const found = await findInstalled(query)
      if (found && openAndroidApp(found.packageName)) return { ok: true, name: found.label }
    }
  } else if (known?.ios) {
    try {
      if (await Linking.canOpenURL(known.ios)) {
        await Linking.openURL(known.ios)
        return { ok: true, name: known.name }
      }
    } catch {}
  }
  if (known?.web && !opts.phoneOnly) {
    await Linking.openURL(known.web)
    return { ok: true, name: known.name, web: true }
  }
  return { ok: false, name: known?.name || query }
}

export type MusicPlatform = 'spotify' | 'youtube' | 'youtube-music'

async function canOpen(url: string): Promise<boolean> {
  try {
    return await Linking.canOpenURL(url)
  } catch {
    return false
  }
}

/** Plays the song in the music app (Spotify when there, else YouTube Music, else YouTube) */
export async function playMusic(query: string, platform?: MusicPlatform): Promise<{ ok: boolean; platform: string }> {
  const raw = query.trim()
  const q = encodeURIComponent(raw)
  const order: MusicPlatform[] = platform ? [platform] : ['spotify', 'youtube-music', 'youtube']
  for (const p of order) {
    if (p === 'spotify') {
      // Android can ask Spotify to play the best match right away; anywhere else it opens the search
      if (Platform.OS === 'android' && raw && playFromSearch(raw, 'com.spotify.music')) return { ok: true, platform: 'Spotify' }
      const url = q ? `spotify:search:${q}` : 'spotify:'
      if (await canOpen(url)) {
        await Linking.openURL(url)
        return { ok: true, platform: 'Spotify' }
      }
    } else if (p === 'youtube-music') {
      if (Platform.OS === 'android') {
        if (raw && playFromSearch(raw, 'com.google.android.apps.youtube.music')) return { ok: true, platform: 'YouTube Music' }
        if (isAndroidAppInstalled('com.google.android.apps.youtube.music')) {
          await Linking.openURL(`https://music.youtube.com/search?q=${q}`)
          return { ok: true, platform: 'YouTube Music' }
        }
      } else if (await canOpen('youtubemusic://')) {
        await Linking.openURL(`youtubemusic://search?q=${q}`)
        return { ok: true, platform: 'YouTube Music' }
      }
    } else {
      await Linking.openURL(q ? `https://www.youtube.com/results?search_query=${q}` : 'https://www.youtube.com')
      return { ok: true, platform: 'YouTube' }
    }
  }
  // The one asked for isn't installed: its web player
  const web = platform === 'spotify' ? `https://open.spotify.com/search/${q}` : `https://music.youtube.com/search?q=${q}`
  await Linking.openURL(web)
  return { ok: true, platform: platform === 'spotify' ? 'Spotify' : 'YouTube Music' }
}
