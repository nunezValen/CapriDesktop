import AsyncStorage from '@react-native-async-storage/async-storage'
import type { Presence } from '../link/protocol'

/**
 * Where Capri lives right now: on the phone or on the paired PC, never both. With the app open she's
 * on the phone unless she was sent to the PC (and stays there across restarts until called back).
 * The phone tells the PC on every connection; the PC tells the phone when she's moved from there.
 */
const ITEM = 'capri.presence'
let current: Presence = 'phone'
const listeners = new Set<(p: Presence) => void>()

export const getPresence = (): Presence => current

export function setPresence(next: Presence): void {
  if (next === current) return
  console.log(`[presence] ${current} -> ${next}`)
  current = next
  void AsyncStorage.setItem(ITEM, next).catch(() => undefined)
  listeners.forEach((fn) => fn(next))
}

export async function loadPresence(): Promise<void> {
  try {
    const saved = await AsyncStorage.getItem(ITEM)
    if (saved === 'pc' || saved === 'phone') current = saved
  } catch {}
}

export function onPresenceChange(fn: (p: Presence) => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
