/**
 * Files Capri brings from the PC: saved in the app's own folder (Capri/) and opened with whatever app
 * the phone has for them (a PDF viewer, the gallery...)
 */
import { Platform, Linking } from 'react-native'
import { Directory, File, Paths } from 'expo-file-system'
import { startActivityAsync } from 'expo-intent-launcher'
import { fromBase64 } from '../link/crypto'

export interface SavedFile {
  name: string
  uri: string
  mime: string
  size: number
}

export async function saveFile(name: string, base64: string, mime: string): Promise<SavedFile> {
  const dir = new Directory(Paths.document, 'Capri')
  if (!dir.exists) dir.create({ intermediates: true })
  const safe = name.replace(/[\/:*?"<>|]+/g, '_').slice(0, 120) || 'file'
  const file = new File(dir, safe)
  if (file.exists) file.delete()
  const bytes = fromBase64(base64)
  await file.write(bytes)
  return { name: safe, uri: file.uri, mime, size: bytes.length }
}

export async function openFile(f: SavedFile): Promise<boolean> {
  try {
    if (Platform.OS === 'android') {
      const contentUri = new File(f.uri).contentUri
      // FLAG_GRANT_READ_URI_PERMISSION: the viewer may read it
      await startActivityAsync('android.intent.action.VIEW', { data: contentUri, type: f.mime, flags: 1 })
      return true
    }
    if (Platform.OS === 'ios') {
      // iOS apps can't hand a file:// link to another app: the share sheet offers Save to Files,
      // AirDrop and the apps that open this kind of file. The name keeps its extension, which
      // tells iOS the type.
      const Sharing = await import('expo-sharing')
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(f.uri, { dialogTitle: f.name })
        return true
      }
    }
    await Linking.openURL(f.uri)
    return true
  } catch {
    return false
  }
}

export function sizeLabel(bytes: number): string {
  if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(1)} MB`
  if (bytes >= 1e3) return `${Math.round(bytes / 1e3)} KB`
  return `${bytes} B`
}
