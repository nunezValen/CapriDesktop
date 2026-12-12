import { Platform } from 'react-native'
import * as SecureStore from 'expo-secure-store'

/**
 * The phone keeps keys in the OS keychain. The browser preview has none: there it falls back to
 * localStorage (only for trying the app on a PC, never for real keys)
 */
const web = Platform.OS === 'web'

export function getItemAsync(key: string): Promise<string | null> {
  if (web) return Promise.resolve(globalThis.localStorage?.getItem(key) ?? null)
  return SecureStore.getItemAsync(key)
}

export function setItemAsync(key: string, value: string): Promise<void> {
  if (web) {
    globalThis.localStorage?.setItem(key, value)
    return Promise.resolve()
  }
  return SecureStore.setItemAsync(key, value)
}

export function deleteItemAsync(key: string): Promise<void> {
  if (web) {
    globalThis.localStorage?.removeItem(key)
    return Promise.resolve()
  }
  return SecureStore.deleteItemAsync(key)
}
