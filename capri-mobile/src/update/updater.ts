/**
 * Updates like on the desktop: the latest release on GitHub, its APK downloaded and handed to
 * Android's installer (the user confirms there).
 *
 * iPhone: an app can't install another build of itself, and these builds are sideloaded (not from
 * the App Store). So she looks for the newest release with an .ipa in IOS_UPDATE_REPO and opens its
 * download; the user installs it again with Sideloadly or AltStore.
 */
import { Linking, Platform } from 'react-native'
import { File, Paths } from 'expo-file-system'
import { startActivityAsync } from 'expo-intent-launcher'

const appJson = require('../../app.json') as { expo: { version: string } }

/** Where Capri Mobile's releases are published */
export const UPDATE_REPO = 'nunezValen/CapriMobile'

/** Where the iPhone builds (.ipa, unsigned) are published: the fork that builds them */
export const IOS_UPDATE_REPO = '3looolyyy/CapriDesktop'

export const currentVersion = (): string => appJson.expo.version

export interface Release {
  version: string
  /** The .apk (Android) or .ipa (iPhone) to download */
  url: string
  sizeMb: number
  notes: string
}

function newer(a: string, b: string): boolean {
  const pa = a.replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0)
  const pb = b.replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0)
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0)
  }
  return false
}

/** The newer release, or null when this one is the latest (or the check failed: `error` says why) */
export async function checkForUpdate(): Promise<{ release: Release | null; error?: string }> {
  if (Platform.OS === 'ios') return checkForIosUpdate()
  if (Platform.OS !== 'android') return { release: null, error: 'platform' }
  try {
    const res = await fetch(`https://api.github.com/repos/${UPDATE_REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' } })
    if (res.status === 404) return { release: null, error: 'no-releases' }
    if (!res.ok) return { release: null, error: `HTTP ${res.status}` }
    const data = (await res.json()) as { tag_name?: string; body?: string; assets?: { name: string; browser_download_url: string; size: number }[] }
    const version = String(data.tag_name || '').replace(/^v/, '')
    const apk = (data.assets || []).find((a) => a.name.toLowerCase().endsWith('.apk'))
    console.log(`[update] latest ${version || '?'}${apk ? '' : ' (no apk)'}, mine ${currentVersion()}`)
    if (!version || !apk || !newer(version, currentVersion())) return { release: null }
    return { release: { version, url: apk.browser_download_url, sizeMb: Math.round(apk.size / 1e6), notes: String(data.body || '').slice(0, 600) } }
  } catch (err) {
    console.warn('[update] check failed', err)
    return { release: null, error: err instanceof Error ? err.message : String(err) }
  }
}

interface GithubRelease {
  tag_name?: string
  body?: string
  draft?: boolean
  assets?: { name: string; browser_download_url: string; size: number }[]
}

/** iPhone: the newest release of IOS_UPDATE_REPO that has an .ipa (pre-releases included) */
async function checkForIosUpdate(): Promise<{ release: Release | null; error?: string }> {
  try {
    const res = await fetch(`https://api.github.com/repos/${IOS_UPDATE_REPO}/releases?per_page=30`, { headers: { Accept: 'application/vnd.github+json' } })
    if (res.status === 404) return { release: null, error: 'no-releases' }
    if (!res.ok) return { release: null, error: `HTTP ${res.status}` }
    const all = (await res.json()) as GithubRelease[]
    let best: Release | null = null
    for (const r of all) {
      const ipa = (r.assets || []).find((a) => a.name.toLowerCase().endsWith('.ipa'))
      // Tags like ios-v1.1.2 or v1.1.2
      const version = String(r.tag_name || '').replace(/^ios-/, '').replace(/^v/, '')
      if (r.draft || !ipa || !/^\d+\.\d+/.test(version)) continue
      if (!best || newer(version, best.version)) {
        best = { version, url: ipa.browser_download_url, sizeMb: Math.round(ipa.size / 1e6), notes: String(r.body || '').slice(0, 600) }
      }
    }
    console.log(`[update] latest iPhone build ${best?.version || 'none'}, mine ${currentVersion()}`)
    if (!best) return { release: null, error: 'no-releases' }
    return { release: newer(best.version, currentVersion()) ? best : null }
  } catch (err) {
    console.warn('[update] check failed', err)
    return { release: null, error: err instanceof Error ? err.message : String(err) }
  }
}

/** Android: downloads the APK and opens the installer. iPhone: opens the .ipa's download */
export async function installUpdate(release: Release, onProgress?: (p: number) => void): Promise<void> {
  if (Platform.OS === 'ios') {
    await Linking.openURL(release.url)
    return
  }
  const target = new File(Paths.cache, `capri-mobile-${release.version}.apk`)
  if (target.exists) target.delete()
  await File.downloadFileAsync(release.url, target, {
    onProgress: ({ bytesWritten, totalBytes }) => onProgress?.(totalBytes > 0 ? bytesWritten / totalBytes : 0)
  })
  await startActivityAsync('android.intent.action.VIEW', {
    data: target.contentUri,
    type: 'application/vnd.android.package-archive',
    // FLAG_GRANT_READ_URI_PERMISSION: the installer may read the file
    flags: 1
  })
}
