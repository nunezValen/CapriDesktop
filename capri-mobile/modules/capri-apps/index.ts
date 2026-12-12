import { Platform } from 'react-native'
import { requireOptionalNativeModule } from 'expo-modules-core'

export interface LaunchableApp {
  label: string
  packageName: string
}

interface CapriAppsNative {
  listLaunchableApps(): Promise<LaunchableApp[]>
  openApp(packageName: string): boolean
  isInstalled(packageName: string): boolean
  setTimer(seconds: number, label: string | null): boolean
  setAlarm(hour: number, minutes: number, label: string | null): boolean
  playFromSearch(query: string, packageName: string): boolean
  canDrawOverlays(): boolean
  hasUsageAccess(): boolean
  openOverlaySettings(): boolean
  openUsageSettings(): boolean
  startOverlay(lang: string, name: string, voice: boolean, visible: boolean, lines: string): boolean
  stopOverlay(): void
  setOverlayVisible(visible: boolean): boolean
  overlaySay(line: string): void
  addListener?(event: 'onOverlayLine', cb: (e: { text: string }) => void): { remove(): void }
}

/** Android only. Missing on iOS, on the web and in Expo Go: every call then answers "can't" */
const native = Platform.OS === 'android' ? requireOptionalNativeModule<CapriAppsNative>('CapriApps') : null

export const hasNativeApps = !!native

export async function listLaunchableApps(): Promise<LaunchableApp[]> {
  if (!native) return []
  try {
    return await native.listLaunchableApps()
  } catch {
    return []
  }
}

export function openAndroidApp(packageName: string): boolean {
  try {
    return native?.openApp(packageName) ?? false
  } catch {
    return false
  }
}

export function isAndroidAppInstalled(packageName: string): boolean {
  try {
    return native?.isInstalled(packageName) ?? false
  } catch {
    return false
  }
}

export function setAndroidTimer(seconds: number, label?: string): boolean {
  try {
    return native?.setTimer(Math.round(seconds), label ?? null) ?? false
  } catch {
    return false
  }
}

export function setAndroidAlarm(hour: number, minutes: number, label?: string): boolean {
  try {
    return native?.setAlarm(hour, minutes, label ?? null) ?? false
  } catch {
    return false
  }
}

/** Asks a music app (by package) to play the best match for the query: false if it can't */
export function playFromSearch(query: string, packageName: string): boolean {
  try {
    return native?.playFromSearch(query, packageName) ?? false
  } catch {
    return false
  }
}

// ---------- Capri floating over other apps ----------

const safe = <T>(fn: () => T, fallback: T): T => {
  try {
    return fn()
  } catch {
    return fallback
  }
}

/** Only Android can draw her over other apps */
export const overlaySupported = !!native

export const canDrawOverlays = (): boolean => safe(() => native?.canDrawOverlays() ?? false, false)
export const hasUsageAccess = (): boolean => safe(() => native?.hasUsageAccess() ?? false, false)
export const openOverlaySettings = (): boolean => safe(() => native?.openOverlaySettings() ?? false, false)
export const openUsageSettings = (): boolean => safe(() => native?.openUsageSettings() ?? false, false)
/** Lines she says while floating, in the user's language (see CapriReactions.kt for the shape) */
export interface OverlayLines {
  open: Record<'scroll' | 'video' | 'chat' | 'music' | 'game' | 'other', string[]>
  long: string[]
  idle: string[]
  hello: string[]
  channel: string
  notifTitle: string
  notifText: string
  hide: string
}

export const startOverlay = (lang: string, name: string, voice: boolean, visible: boolean, lines: OverlayLines): boolean =>
  safe(() => native?.startOverlay(lang, name, voice, visible, JSON.stringify(lines)) ?? false, false)

/** The floating Capri said something: speak it with her voice */
export function onOverlayLine(cb: (text: string) => void): () => void {
  const sub = safe(() => native?.addListener?.('onOverlayLine', (e) => cb(e.text)), undefined)
  return () => sub?.remove()
}
export const stopOverlay = (): void => safe(() => native?.stopOverlay(), undefined)
export const setOverlayVisible = (visible: boolean): boolean => safe(() => native?.setOverlayVisible(visible) ?? false, false)
export const overlaySay = (line: string): void => safe(() => native?.overlaySay(line), undefined)
