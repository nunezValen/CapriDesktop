/**
 * Character Mods service: manages custom character packs (.caprimod) containing sprites,
 * character name & wake words, personality prompt, shareable voice preset (never API keys),
 * and UI theme colors.
 */

import { app, dialog } from 'electron'
import * as fs from 'fs'
import * as path from 'path'
import {
  MOD_FORMAT_VERSION,
  SPRITE_SLOTS,
  defaultPreview,
  isSafeAudioDataUrl,
  isSafeMediaDataUrl,
  sanitizeModId,
  validateModPackage,
  type CharacterModManifest,
  type CharacterModSummary,
  type ModThemeColors,
  type ModVoicePreset,
  type ModsStatePayload,
  type ResolvedCharacterMod,
  type SpriteSlot
} from '../../shared/character-mod'
import { getSystemPromptInfo, resetSystemPrompt, setPersonaStyle, setSystemPrompt } from './system-prompt-store'
import type { QwenTtsConfig } from '../../shared/qwen-tts'
import { voiceService } from './voice-service'
import { voiceDataDir } from './app-paths'
import { windowManager } from '../windows/window-manager'
import { IPC_CHANNELS } from '../ipc/channels'

const MAX_MOD_FILE_BYTES = 45 * 1024 * 1024 // 45 MB cap for .caprimod bundles
const MAX_SPRITE_BYTES = 12 * 1024 * 1024 // 12 MB per sprite file

interface ModsIndex {
  activeModId: string | null
  /** Saved default Capri prompt & voice snapshot before a mod was first activated */
  defaultBackup?: {
    hadCustomPrompt: boolean
    prompt?: string
    tone?: string
    teasing?: string
    voice?: ModVoicePreset
    /** The user's own cloned voice stays a path here instead of audio inside the index */
    voiceClone?: VoiceClone
  }
}

type VoiceClone = Pick<QwenTtsConfig, 'clone_ref_audio' | 'clone_ref_text' | 'clone_xvector_only'>

export interface SaveModInput {
  id?: string
  name: string
  characterName: string
  wakeWords?: string[]
  author?: string
  version?: string
  description?: string
  tags?: string[]
  preview?: string
  systemPrompt?: string
  tone?: 'default' | 'warm' | 'calm' | 'chaotic'
  teasing?: 'default' | 'none' | 'light' | 'heavy'
  theme?: Partial<ModThemeColors>
  includeCurrentVoice?: boolean
  voice?: ModVoicePreset
  sprites?: Partial<Record<SpriteSlot, string>>
  activate?: boolean
}

const MIME_TO_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/ogg': 'ogg',
  'audio/flac': 'flac'
}

const EXT_TO_MIME: Record<string, string> = {
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.flac': 'audio/flac'
}

function parseDataUrl(url: string): { mime: string; buffer: Buffer } | null {
  const m = /^data:([^;,]+);base64,([A-Za-z0-9+/=]+)$/i.exec(url)
  if (!m) return null
  return { mime: m[1].toLowerCase(), buffer: Buffer.from(m[2], 'base64') }
}

function fileToDataUrl(filePath: string): string | undefined {
  try {
    if (!fs.existsSync(filePath)) return undefined
    const ext = path.extname(filePath).toLowerCase()
    const mime = EXT_TO_MIME[ext]
    if (!mime) return undefined
    const buf = fs.readFileSync(filePath)
    return `data:${mime};base64,${buf.toString('base64')}`
  } catch {
    return undefined
  }
}

class ModService {
  private indexCache: ModsIndex | null = null
  private resolvedActiveCache: ResolvedCharacterMod | null | undefined

  private modsRoot(): string {
    const dir = path.join(app.getPath('userData'), 'mods')
    fs.mkdirSync(dir, { recursive: true })
    return dir
  }

  private indexFile(): string {
    return path.join(app.getPath('userData'), 'capri_mods.json')
  }

  private modDir(id: string): string {
    const safe = sanitizeModId(id)
    return path.join(this.modsRoot(), safe)
  }

  private loadIndex(): ModsIndex {
    if (this.indexCache) return this.indexCache
    try {
      const raw = JSON.parse(fs.readFileSync(this.indexFile(), 'utf-8')) as Partial<ModsIndex>
      this.indexCache = {
        activeModId: typeof raw.activeModId === 'string' && raw.activeModId.trim() ? raw.activeModId : null,
        defaultBackup: raw.defaultBackup
      }
    } catch {
      this.indexCache = { activeModId: null }
    }
    return this.indexCache
  }

  private saveIndex(index: ModsIndex): void {
    this.indexCache = index
    try {
      fs.writeFileSync(this.indexFile(), JSON.stringify(index, null, 2), 'utf-8')
    } catch (err) {
      console.warn('[ModService] Failed to save mods index:', err)
    }
  }

  /** Reads the user's current voice config as a shareable preset (strictly strips API keys) */
  public captureCurrentVoicePreset(): ModVoicePreset {
    const cfg = voiceService.getConfig() || {}
    const providerRaw = String(cfg.provider || 'edge-tts').toLowerCase().replace(/_/g, '-')
    const provider = (['edge-tts', 'fish-audio', 'elevenlabs', 'qwen3-tts'].includes(providerRaw) ? providerRaw : 'edge-tts') as ModVoicePreset['provider']
    const preset: ModVoicePreset = {
      provider,
      active_voice: cfg.active_voice,
      voice_es: cfg.voice_es,
      pitch: cfg.pitch,
      rate: cfg.rate,
      synth_preset: cfg.synth_preset
    }
    if (cfg.fish_audio?.reference_id) preset.fish_reference_id = String(cfg.fish_audio.reference_id)
    if (cfg.elevenlabs?.voice_id) preset.elevenlabs_voice_id = String(cfg.elevenlabs.voice_id)
    if (cfg.qwen3_tts && typeof cfg.qwen3_tts === 'object') {
      const q = cfg.qwen3_tts
      const cq: NonNullable<ModVoicePreset['qwen3_tts']> = {
        mode: q.mode,
        speaker: q.speaker,
        instruct: q.instruct,
        design_description: q.design_description,
        model_size: q.model_size,
        clone_xvector_only: q.clone_xvector_only
      }
      if (q.mode === 'clone' && q.clone_ref_audio && typeof q.clone_ref_audio === 'string' && fs.existsSync(q.clone_ref_audio)) {
        const stat = fs.statSync(q.clone_ref_audio)
        if (stat.size <= 8 * 1024 * 1024) {
          const dataUrl = fileToDataUrl(q.clone_ref_audio)
          if (dataUrl) {
            cq.clone_reference_audio_data = dataUrl
            cq.clone_reference_text = q.clone_ref_text
          }
        }
      }
      preset.qwen3_tts = cq
    }
    return preset
  }

  private currentVoiceClone(): VoiceClone {
    const q = voiceService.getConfig()?.qwen3_tts || {}
    return { clone_ref_audio: q.clone_ref_audio || '', clone_ref_text: q.clone_ref_text || '', clone_xvector_only: !!q.clone_xvector_only }
  }

  private captureDefaultVoice(): ModVoicePreset {
    const preset = this.captureCurrentVoicePreset()
    delete preset.qwen3_tts?.clone_reference_audio_data
    return preset
  }

  /** Applies a mod's shareable voice preset without touching saved API keys */
  private applyVoicePreset(preset: ModVoicePreset, modFolder?: string): void {
    const current = voiceService.getConfig() || {}
    const next = JSON.parse(JSON.stringify(current))
    if (preset.provider) next.provider = preset.provider
    if (preset.active_voice) next.active_voice = preset.active_voice
    if (preset.voice_es) next.voice_es = preset.voice_es
    if (preset.pitch !== undefined) next.pitch = preset.pitch
    if (preset.rate !== undefined) next.rate = preset.rate
    if (preset.synth_preset !== undefined) next.synth_preset = preset.synth_preset
    if (preset.fish_reference_id) {
      next.fish_audio = { ...(next.fish_audio || {}), reference_id: preset.fish_reference_id }
    }
    if (preset.elevenlabs_voice_id) {
      next.elevenlabs = { ...(next.elevenlabs || {}), voice_id: preset.elevenlabs_voice_id }
    }
    if (preset.qwen3_tts) {
      const { clone_reference_audio_data: cloneAudio, clone_reference_text: cloneText, clone_xvector_only: xvectorOnly, ...shared } = preset.qwen3_tts
      const q = { ...(next.qwen3_tts || {}), ...shared }
      if (cloneAudio && isSafeAudioDataUrl(cloneAudio)) {
        const parsed = parseDataUrl(cloneAudio)
        if (parsed) {
          const ext = MIME_TO_EXT[parsed.mime] || 'wav'
          const cloneDir = path.join(voiceDataDir(), 'clone')
          fs.mkdirSync(cloneDir, { recursive: true })
          const refPath = path.join(cloneDir, `mod_ref_${modFolder ? path.basename(modFolder) : 'custom'}.${ext}`)
          fs.writeFileSync(refPath, parsed.buffer)
          q.clone_ref_audio = refPath
          q.clone_ref_text = cloneText || ''
          q.clone_xvector_only = !!xvectorOnly
        }
      }
      next.qwen3_tts = q
    }
    voiceService.setConfig(next)
  }

  private readManifest(id: string): CharacterModManifest | null {
    const dir = this.modDir(id)
    const file = path.join(dir, 'manifest.json')
    if (!fs.existsSync(file)) return null
    try {
      return JSON.parse(fs.readFileSync(file, 'utf-8')) as CharacterModManifest
    } catch {
      return null
    }
  }

  private resolveMod(manifest: CharacterModManifest): ResolvedCharacterMod {
    const dir = this.modDir(manifest.id)
    const sprites: Partial<Record<SpriteSlot, string>> = {}
    for (const slot of SPRITE_SLOTS) {
      const entry = manifest.sprites?.[slot]
      if (!entry) continue
      if (isSafeMediaDataUrl(entry)) {
        sprites[slot] = entry
      } else {
        const resolved = fileToDataUrl(path.join(dir, entry))
        if (resolved) sprites[slot] = resolved
      }
    }
    let preview: string | undefined
    if (manifest.preview) {
      preview = isSafeMediaDataUrl(manifest.preview) ? manifest.preview : fileToDataUrl(path.join(dir, manifest.preview))
    }
    if (!preview) preview = defaultPreview(sprites)
    return { ...manifest, preview, sprites }
  }

  public getActiveMod(): ResolvedCharacterMod | null {
    if (this.resolvedActiveCache !== undefined) return this.resolvedActiveCache
    const { activeModId } = this.loadIndex()
    if (!activeModId) {
      this.resolvedActiveCache = null
      return null
    }
    const manifest = this.readManifest(activeModId)
    if (!manifest) {
      this.resolvedActiveCache = null
      return null
    }
    this.resolvedActiveCache = this.resolveMod(manifest)
    return this.resolvedActiveCache
  }

  public getActiveCharacterName(): string {
    return this.getActiveMod()?.characterName || 'Capri'
  }

  public getActiveWakeWords(): string[] {
    const mod = this.getActiveMod()
    if (!mod) return []
    const names = [mod.characterName, ...(mod.wakeWords || [])]
      .map((s) => s.trim())
      .filter((s) => s.length >= 2)
    return Array.from(new Set(names))
  }

  public listMods(): ModsStatePayload {
    const index = this.loadIndex()
    const root = this.modsRoot()
    const mods: CharacterModSummary[] = []
    try {
      for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue
        const manifest = this.readManifest(entry.name)
        if (!manifest) continue
        const dir = this.modDir(manifest.id)
        let preview: string | undefined
        if (manifest.preview) {
          preview = isSafeMediaDataUrl(manifest.preview) ? manifest.preview : fileToDataUrl(path.join(dir, manifest.preview))
        }
        if (!preview) {
          const firstRel = defaultPreview(manifest.sprites || {})
          if (firstRel) preview = isSafeMediaDataUrl(firstRel) ? firstRel : fileToDataUrl(path.join(dir, firstRel))
        }
        mods.push({
          id: manifest.id,
          name: manifest.name,
          characterName: manifest.characterName,
          wakeWords: manifest.wakeWords || [],
          author: manifest.author || 'Community',
          version: manifest.version || '1.0.0',
          description: manifest.description || '',
          tags: manifest.tags || [],
          preview,
          spriteCount: Object.keys(manifest.sprites || {}).length,
          hasPrompt: !!manifest.systemPrompt?.trim(),
          hasVoice: !!manifest.voice && Object.keys(manifest.voice).length > 0,
          hasTheme: !!manifest.theme && Object.keys(manifest.theme).length > 0,
          theme: manifest.theme,
          updatedAt: manifest.updatedAt || manifest.createdAt || 0
        })
      }
    } catch {}
    mods.sort((a, b) => b.updatedAt - a.updatedAt)
    return {
      activeModId: index.activeModId,
      activeMod: this.getActiveMod(),
      mods
    }
  }

  public getModDetails(id: string): ResolvedCharacterMod | null {
    const manifest = this.readManifest(id)
    return manifest ? this.resolveMod(manifest) : null
  }

  /** Names that make the same folder name get a number, so a new mod never replaces another one */
  private freeModId(wanted: string): string {
    let id = wanted
    for (let n = 2; fs.existsSync(this.modDir(id)); n++) id = `${wanted.slice(0, 40)}-${n}`
    return id
  }

  private writeModToDisk(mod: CharacterModManifest): CharacterModManifest {
    const dir = this.modDir(mod.id)
    const spritesDir = path.join(dir, 'sprites')
    fs.mkdirSync(spritesDir, { recursive: true })

    const diskSprites: Partial<Record<SpriteSlot, string>> = {}
    for (const slot of SPRITE_SLOTS) {
      const val = mod.sprites?.[slot]
      if (!val) continue
      if (isSafeMediaDataUrl(val)) {
        const parsed = parseDataUrl(val)
        if (!parsed || parsed.buffer.length > MAX_SPRITE_BYTES) continue
        const ext = MIME_TO_EXT[parsed.mime] || 'png'
        const rel = path.join('sprites', `${slot}.${ext}`).replace(/\\/g, '/')
        fs.writeFileSync(path.join(dir, rel), parsed.buffer)
        diskSprites[slot] = rel
      } else if (fs.existsSync(path.join(dir, val))) {
        diskSprites[slot] = val
      }
    }

    let diskPreview: string | undefined
    if (mod.preview && isSafeMediaDataUrl(mod.preview)) {
      const parsed = parseDataUrl(mod.preview)
      if (parsed && parsed.buffer.length <= MAX_SPRITE_BYTES) {
        const ext = MIME_TO_EXT[parsed.mime] || 'png'
        diskPreview = `preview.${ext}`
        fs.writeFileSync(path.join(dir, diskPreview), parsed.buffer)
      }
    } else if (mod.preview && fs.existsSync(path.join(dir, mod.preview))) {
      diskPreview = mod.preview
    }

    const stored: CharacterModManifest = {
      ...mod,
      formatVersion: MOD_FORMAT_VERSION,
      sprites: diskSprites,
      ...(diskPreview ? { preview: diskPreview } : {})
    }
    fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(stored, null, 2), 'utf-8')
    return stored
  }

  public saveCustomMod(input: SaveModInput): { ok: boolean; mod?: ResolvedCharacterMod; state?: ModsStatePayload; error?: string } {
    const name = String(input.name || input.characterName || '').trim().slice(0, 80)
    const characterName = String(input.characterName || name || '').trim().slice(0, 40)
    if (!name || !characterName) return { ok: false, error: 'Character name is required.' }

    const id = input.id ? sanitizeModId(input.id) : this.freeModId(sanitizeModId(name))
    const existing = this.readManifest(id)
    const keptVoice = input.includeCurrentVoice === false ? undefined : existing?.voice
    const voice = input.voice ?? (input.includeCurrentVoice ? this.captureCurrentVoicePreset() : keptVoice)

    const merged: CharacterModManifest = {
      formatVersion: MOD_FORMAT_VERSION,
      id,
      name,
      characterName,
      wakeWords: (input.wakeWords || []).map((w) => w.trim()).filter(Boolean).slice(0, 12),
      author: String(input.author || 'You').trim().slice(0, 60) || 'You',
      version: String(input.version || existing?.version || '1.0.0').trim().slice(0, 24),
      description: String(input.description || '').trim().slice(0, 1000),
      tags: (input.tags || []).map((t) => t.trim().toLowerCase()).filter(Boolean).slice(0, 8),
      preview: input.preview ?? existing?.preview,
      systemPrompt: input.systemPrompt?.trim() ? input.systemPrompt.trim().slice(0, 20000) : undefined,
      tone: input.tone || 'default',
      teasing: input.teasing || 'default',
      theme: input.theme,
      voice,
      sprites: input.sprites ?? existing?.sprites ?? {},
      createdAt: existing?.createdAt || Date.now(),
      updatedAt: Date.now()
    }

    const stored = this.writeModToDisk(merged)
    if (this.loadIndex().activeModId === id || input.activate) {
      this.activateMod(id, existing)
    } else {
      this.resolvedActiveCache = undefined
    }
    return { ok: true, mod: this.resolveMod(stored), state: this.listMods() }
  }

  /** Puts back what a mod changed (everything without one) from the settings saved before the first mod */
  private restoreDefaults(backup: NonNullable<ModsIndex['defaultBackup']>, changedBy?: CharacterModManifest | null): void {
    if (!changedBy || changedBy.systemPrompt?.trim()) {
      if (backup.hadCustomPrompt && backup.prompt) setSystemPrompt(backup.prompt)
      else resetSystemPrompt()
    }
    if (!changedBy || changedBy.tone || changedBy.teasing) {
      setPersonaStyle({ tone: backup.tone || 'default', teasing: backup.teasing || 'default' })
    }
    if (backup.voice && (!changedBy || changedBy.voice)) {
      this.applyVoicePreset(backup.voice)
      if (backup.voiceClone) {
        const cfg = voiceService.getConfig() || {}
        voiceService.setConfig({ ...cfg, qwen3_tts: { ...(cfg.qwen3_tts || {}), ...backup.voiceClone } })
      }
    }
  }

  /** `replaced` is the active mod as it was before an edit overwrote it on disk */
  public activateMod(id: string | null, replaced?: CharacterModManifest | null): ModsStatePayload {
    const index = this.loadIndex()
    if (!id) {
      // Restore default Capri
      if (index.activeModId && index.defaultBackup) this.restoreDefaults(index.defaultBackup)
      this.saveIndex({ activeModId: null })
      this.resolvedActiveCache = null
      const state = this.listMods()
      this.broadcastChange(state)
      return state
    }

    const manifest = this.readManifest(id)
    if (!manifest) return this.listMods()

    // Snapshot default Capri settings once before applying the first mod
    let defaultBackup = index.defaultBackup
    if (!index.activeModId && !defaultBackup) {
      const promptInfo = getSystemPromptInfo()
      defaultBackup = {
        hadCustomPrompt: promptInfo.isCustom,
        prompt: promptInfo.isCustom ? promptInfo.prompt : undefined,
        tone: promptInfo.tone,
        teasing: promptInfo.teasing,
        voice: this.captureDefaultVoice()
      }
    }
    // Backups made by 2.0.0 have no clone, and its mods never changed it
    if (defaultBackup) defaultBackup.voiceClone ??= this.currentVoiceClone()

    if (index.activeModId && defaultBackup) {
      const previous = index.activeModId === id && replaced ? replaced : this.readManifest(index.activeModId)
      this.restoreDefaults(defaultBackup, previous)
    }
    if (manifest.systemPrompt?.trim()) {
      setSystemPrompt(manifest.systemPrompt)
    }
    if (manifest.tone || manifest.teasing) {
      setPersonaStyle({ tone: manifest.tone || 'default', teasing: manifest.teasing || 'default' })
    }
    if (manifest.voice) {
      this.applyVoicePreset(manifest.voice, this.modDir(manifest.id))
    }

    this.saveIndex({ activeModId: manifest.id, defaultBackup })
    this.resolvedActiveCache = this.resolveMod(manifest)
    const state = this.listMods()
    this.broadcastChange(state)
    console.log(`[ModService] Activated character mod: ${manifest.name} (${manifest.characterName})`)
    return state
  }

  public deleteMod(id: string): ModsStatePayload {
    const safe = sanitizeModId(id)
    if (this.loadIndex().activeModId === safe) {
      this.activateMod(null)
    }
    try {
      fs.rmSync(this.modDir(safe), { recursive: true, force: true })
    } catch (err) {
      console.warn('[ModService] Failed to delete mod:', err)
    }
    const state = this.listMods()
    this.broadcastChange(state)
    return state
  }

  public async pickSpriteFile(): Promise<{ canceled: boolean; dataUrl?: string; name?: string; error?: string }> {
    const res = await dialog.showOpenDialog({
      properties: ['openFile'],
      filters: [{ name: 'Sprites & Videos', extensions: ['png', 'gif', 'webp', 'jpg', 'jpeg', 'mp4', 'webm'] }]
    })
    if (res.canceled || !res.filePaths[0]) return { canceled: true }
    const file = res.filePaths[0]
    const stat = fs.statSync(file)
    if (stat.size > MAX_SPRITE_BYTES) {
      return { canceled: false, error: 'File is larger than 12 MB.' }
    }
    const dataUrl = fileToDataUrl(file)
    if (!dataUrl) return { canceled: false, error: 'Unsupported file format.' }
    return { canceled: false, dataUrl, name: path.basename(file) }
  }

  public async exportMod(id: string): Promise<{ ok: boolean; path?: string; canceled?: boolean; error?: string }> {
    const manifest = this.readManifest(id)
    if (!manifest) return { ok: false, error: 'Mod not found.' }
    const resolved = this.resolveMod(manifest)
    const pack: CharacterModManifest = {
      ...resolved,
      formatVersion: MOD_FORMAT_VERSION
    }
    if (pack.preview === defaultPreview(pack.sprites)) delete pack.preview
    const packed = JSON.stringify(pack, null, 2)
    const packedBytes = Buffer.byteLength(packed)
    if (packedBytes > MAX_MOD_FILE_BYTES) {
      const size = (packedBytes / 1024 / 1024).toFixed(1)
      return { ok: false, error: `This mod takes ${size} MB once packed and the limit is 45 MB. Use smaller sprites and export it again.` }
    }
    const save = await dialog.showSaveDialog({
      defaultPath: `${manifest.id}.caprimod`,
      filters: [{ name: 'Capri Character Mod', extensions: ['caprimod', 'json'] }]
    })
    if (save.canceled || !save.filePath) return { ok: false, canceled: true }
    try {
      fs.writeFileSync(save.filePath, packed, 'utf-8')
      return { ok: true, path: save.filePath }
    } catch (err: any) {
      return { ok: false, error: err?.message || String(err) }
    }
  }

  public async importModFile(explicitPath?: string, activate = true): Promise<{ ok: boolean; mod?: ResolvedCharacterMod; state?: ModsStatePayload; canceled?: boolean; error?: string }> {
    let filePath = explicitPath
    if (!filePath) {
      const picked = await dialog.showOpenDialog({
        properties: ['openFile'],
        filters: [{ name: 'Capri Character Mod', extensions: ['caprimod', 'json'] }]
      })
      if (picked.canceled || !picked.filePaths[0]) return { ok: false, canceled: true }
      filePath = picked.filePaths[0]
    }
    try {
      const stat = fs.statSync(filePath)
      if (stat.size > MAX_MOD_FILE_BYTES) return { ok: false, error: 'Mod package exceeds 45 MB limit.' }
      const raw = JSON.parse(fs.readFileSync(filePath, 'utf-8'))
      const validated = validateModPackage(raw)
      if (!validated.ok) return { ok: false, error: validated.error }
      const stored = this.writeModToDisk({ ...validated.mod, id: this.freeModId(validated.mod.id) })
      const state = activate ? this.activateMod(stored.id) : this.listMods()
      return { ok: true, mod: this.resolveMod(stored), state }
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Could not read .caprimod file.' }
    }
  }

  private broadcastChange(state: ModsStatePayload): void {
    try {
      windowManager.broadcast(IPC_CHANNELS.MODS_CHANGED, state)
    } catch {}
  }
}

export const modService = new ModService()
