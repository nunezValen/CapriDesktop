import React, { useEffect, useRef, useState } from 'react'
import { AlertTriangle, Check, Download, ExternalLink, Eye, Image as ImageIcon, Lock, Palette, Pencil, Plus, RotateCcw, Shield, ShieldAlert, ShieldCheck, Sparkles, Trash2, Upload, Volume2, X } from 'lucide-react'
import {
  DEFAULT_THEME_COLORS,
  SPRITE_SLOTS,
  THEME_PRESETS,
  detectModPromptSecurityNotices,
  normalizeTheme,
  type ModImportPreview,
  type ModThemeColors,
  type ModVoicePreset,
  type ModsStatePayload,
  type ResolvedCharacterMod,
  type SpriteSlot
} from '../../../shared/character-mod'
import { applyModThemeColors } from '../utils/modTheme'
import { useUiLang } from '../utils/useUiLang'

// Original Capri sprites & videos shown as base previews when creating or editing a mod
import defStanding from '../assets/capri/standing/standing.webp'
import defWalking from '../assets/capri/walking/walking.webp'
import defTalking from '../assets/Capri2_Trim.mp4'
import defHappy from '../assets/capri/happy/happy.webp'
import defCurious from '../assets/capri/curious/curious.webp'
import defIdle from '../assets/capri/idle/idle.webp'
import defIdleFront from '../assets/capri/idle_front/idle_front.webp'
import defSleep from '../assets/capri/sleep/sleep.webp'
import defAsustada from '../assets/capri_asustada.mp4'
import defOjos from '../assets/capri/ojos/ojos.webp'
import defOjos2 from '../assets/ojos2.mp4'
import defClosed from '../assets/capri/closed/closed.webp'

const MODS_HUB_URL = 'https://capri-mods-hub.vercel.app'

const ORIGINAL_SPRITES: Record<SpriteSlot, { src: string; isVideo?: boolean }> = {
  standing: { src: defStanding },
  walking: { src: defWalking },
  talking: { src: defTalking, isVideo: true },
  happy: { src: defHappy },
  curious: { src: defCurious },
  idle: { src: defIdle },
  idle_front: { src: defIdleFront },
  sleep: { src: defSleep },
  asustada: { src: defAsustada, isVideo: true },
  ojos: { src: defOjos },
  ojos2: { src: defOjos2, isVideo: true },
  closed: { src: defClosed }
}

const SLOT_LABELS: Record<SpriteSlot, { en: string; es: string }> = {
  standing: { en: 'Standing', es: 'Parada' },
  walking: { en: 'Walking', es: 'Caminando' },
  talking: { en: 'Talking', es: 'Hablando' },
  happy: { en: 'Happy', es: 'Feliz' },
  curious: { en: 'Curious / Thinking', es: 'Curiosa / Pensando' },
  idle: { en: 'Idle / Sitting', es: 'Sentada / Idle' },
  idle_front: { en: 'Front Pose', es: 'Frente' },
  sleep: { en: 'Sleeping', es: 'Durmiendo' },
  asustada: { en: 'Scared / Shaken', es: 'Asustada' },
  ojos: { en: 'Eye Mode', es: 'Modo Ojo' },
  ojos2: { en: 'Gaming Eyes', es: 'Ojos Gaming' },
  closed: { en: 'Closing / Alert', es: 'Cerrando / Alerta' }
}

const COLOR_LABELS: { key: keyof ModThemeColors; en: string; es: string }[] = [
  { key: 'primary', en: 'Primary Accent', es: 'Color principal' },
  { key: 'primaryHi', en: 'Highlight', es: 'Resaltado' },
  { key: 'primaryDim', en: 'Muted Accent', es: 'Principal suave' },
  { key: 'accent', en: 'Secondary / Online', es: 'Secundario / Online' },
  { key: 'yellow', en: 'Warning / Tag', es: 'Amarillo / Aviso' },
  { key: 'bg', en: 'Background', es: 'Fondo' },
  { key: 'panel', en: 'Panel Surface', es: 'Paneles' },
  { key: 'text', en: 'Text', es: 'Texto' },
  { key: 'muted', en: 'Muted Text', es: 'Texto secundario' }
]

export const ModsPanel: React.FC = () => {
  const isEs = useUiLang() === 'es'
  const [state, setState] = useState<ModsStatePayload>({ activeModId: null, activeMod: null, mods: [] })
  const activeModRef = useRef(state.activeMod)
  activeModRef.current = state.activeMod

  const [editingId, setEditingId] = useState<string | null>(null)
  const [showStudio, setShowStudio] = useState(false)
  const [status, setStatus] = useState<string>('')
  const [busy, setBusy] = useState(false)
  /** Pending external .caprimod import preview awaiting explicit user review & confirmation */
  const [importPreview, setImportPreview] = useState<ModImportPreview | null>(null)
  /** Pending activation preview for an already-installed mod */
  const [activatePreview, setActivatePreview] = useState<ResolvedCharacterMod | null>(null)

  // Studio fields
  const [name, setName] = useState('')
  const [characterName, setCharacterName] = useState('')
  const [wakeWords, setWakeWords] = useState('')
  const [author, setAuthor] = useState('')
  const [description, setDescription] = useState('')
  const [tags, setTags] = useState('character, custom')
  const [systemPrompt, setSystemPrompt] = useState('')
  const [tone, setTone] = useState<'default' | 'warm' | 'calm' | 'chaotic'>('default')
  const [teasing, setTeasing] = useState<'default' | 'none' | 'light' | 'heavy'>('default')
  const [theme, setTheme] = useState<ModThemeColors>({ ...DEFAULT_THEME_COLORS })
  const [sprites, setSprites] = useState<Partial<Record<SpriteSlot, string>>>({})
  const [includeVoice, setIncludeVoice] = useState(true)
  const [capturedVoice, setCapturedVoice] = useState<ModVoicePreset | undefined>(undefined)

  const refresh = async () => {
    const res = await window.api.mods.list()
    setState(res)
  }

  useEffect(() => {
    void refresh()
    const unsub = window.api.mods.onChanged((next) => setState(next))
    return () => {
      unsub()
      // If the user was previewing unsaved theme colors in the studio and switched tabs or closed
      // Settings, always revert to the actually active mod's theme (or original Capri colors)
      applyModThemeColors(activeModRef.current?.theme ?? null)
    }
  }, [])

  const closeStudioAndRevertPreview = () => {
    setShowStudio(false)
    applyModThemeColors(activeModRef.current?.theme ?? null)
  }

  const openNewStudio = async (fromOriginal = false) => {
    setEditingId(null)
    setName(fromOriginal ? 'Capri Custom' : '')
    setCharacterName(fromOriginal ? 'Capri' : '')
    setWakeWords(fromOriginal ? 'capri' : '')
    setAuthor('')
    setDescription(fromOriginal ? (isEs ? 'Versión personalizada basada en Capri original.' : 'Customized version based on original Capri.') : '')
    setTags('character, custom')
    setTheme({ ...DEFAULT_THEME_COLORS })
    setSprites({})
    setIncludeVoice(true)
    try {
      const [promptInfo, voice] = await Promise.all([
        window.api.agent.getSystemPrompt(),
        window.api.mods.captureVoice()
      ])
      setSystemPrompt(fromOriginal ? promptInfo?.defaultPrompt || promptInfo?.prompt || '' : promptInfo?.prompt || '')
      setTone((promptInfo?.tone as any) || 'default')
      setTeasing((promptInfo?.teasing as any) || 'default')
      setCapturedVoice(voice)
    } catch {}
    setShowStudio(true)
    setStatus('')
  }

  const openEditStudio = async (id: string) => {
    const mod = await window.api.mods.get(id)
    if (!mod) return
    setEditingId(mod.id)
    setName(mod.name)
    setCharacterName(mod.characterName)
    setWakeWords((mod.wakeWords || []).join(', '))
    setAuthor(mod.author || '')
    setDescription(mod.description || '')
    setTags((mod.tags || []).join(', '))
    setSystemPrompt(mod.systemPrompt || '')
    setTone(mod.tone || 'default')
    setTeasing(mod.teasing || 'default')
    setTheme(normalizeTheme(mod.theme))
    setSprites(mod.sprites || {})
    setCapturedVoice(mod.voice)
    setIncludeVoice(!!mod.voice)
    setShowStudio(true)
    setStatus('')
  }

  const handlePickSprite = async (slot: SpriteSlot) => {
    const res = await window.api.mods.pickSprite()
    if (res.canceled) return
    if (res.error || !res.dataUrl) {
      setStatus(res.error || (isEs ? 'No se pudo cargar el archivo.' : 'Could not load sprite file.'))
      return
    }
    setSprites((prev) => ({ ...prev, [slot]: res.dataUrl }))
  }

  const handleSave = async (andExport = false) => {
    const cleanChar = characterName.trim() || name.trim()
    const cleanName = name.trim() || cleanChar
    if (!cleanChar) {
      setStatus(isEs ? 'Poné un nombre para el personaje.' : 'Enter a character name first.')
      return
    }
    setBusy(true)
    setStatus('')
    try {
      const res = await window.api.mods.save({
        id: editingId || undefined,
        name: cleanName,
        characterName: cleanChar,
        wakeWords: wakeWords.split(',').map((s) => s.trim()).filter(Boolean),
        author: author.trim() || 'Community',
        description: description.trim(),
        tags: tags.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean),
        systemPrompt: systemPrompt.trim() || undefined,
        tone,
        teasing,
        theme,
        sprites,
        includeCurrentVoice: includeVoice && !capturedVoice,
        voice: includeVoice ? capturedVoice : undefined,
        activate: true
      })
      if (!res.ok || !res.mod) {
        setStatus(res.error || (isEs ? 'No se pudo guardar el mod.' : 'Failed to save mod.'))
        return
      }
      if (res.state) {
        setState(res.state)
        activeModRef.current = res.state.activeMod
        applyModThemeColors(res.state.activeMod?.theme ?? null)
      }
      if (andExport) {
        const exp = await window.api.mods.export(res.mod.id)
        if (exp.ok) {
          setStatus(isEs ? `Mod guardado, activado y exportado en: ${exp.path}` : `Mod saved, activated and exported to: ${exp.path}`)
        } else if (!exp.canceled) {
          setStatus(exp.error || 'Export failed.')
        }
      } else {
        setStatus(isEs ? `Mod "${res.mod.name}" guardado y activado.` : `Mod "${res.mod.name}" saved and activated.`)
      }
      setShowStudio(false)
    } finally {
      setBusy(false)
    }
  }

  const handleImport = async () => {
    setBusy(true)
    setStatus('')
    try {
      const res = await window.api.mods.inspectImport()
      if (res.canceled) return
      if (!res.ok || !res.preview) {
        setStatus(res.error || (isEs ? 'No se pudo leer el .caprimod.' : 'Could not inspect .caprimod file.'))
        return
      }
      setImportPreview(res.preview)
    } finally {
      setBusy(false)
    }
  }

  const handleConfirmImport = async (activate: boolean) => {
    if (!importPreview) return
    setBusy(true)
    setStatus('')
    const token = importPreview.stagingToken
    try {
      const res = await window.api.mods.confirmImport(token, activate)
      setImportPreview(null)
      if (!res.ok || !res.mod) {
        setStatus(res.error || (isEs ? 'No se pudo importar el .caprimod.' : 'Could not import .caprimod file.'))
        return
      }
      if (res.state) {
        setState(res.state)
        activeModRef.current = res.state.activeMod
        applyModThemeColors(res.state.activeMod?.theme ?? null)
      }
      setStatus(
        activate
          ? isEs
            ? `Mod "${res.mod.name}" importado y activado (tools del sistema deshabilitadas por defecto).`
            : `Imported and activated "${res.mod.name}" (system tools disabled by default).`
          : isEs
            ? `Mod "${res.mod.name}" importado sin activar.`
            : `Imported "${res.mod.name}" without activating.`
      )
    } finally {
      setBusy(false)
    }
  }

  const handleCancelImport = async () => {
    if (importPreview) {
      await window.api.mods.cancelImport(importPreview.stagingToken).catch(() => {})
      setImportPreview(null)
    }
  }

  const requestActivatePreview = async (id: string) => {
    const details = await window.api.mods.get(id)
    if (!details) return
    setActivatePreview(details)
  }

  const handleToggleModSystemTools = async (id: string, nextAllow: boolean) => {
    const next = await window.api.mods.setPermissions(id, nextAllow)
    setState(next)
    activeModRef.current = next.activeMod
    setStatus(
      nextAllow
        ? isEs
          ? 'Permiso de herramientas del sistema habilitado para este mod. Igual se pedirá confirmación humana antes de cada comando o edición.'
          : 'System tools enabled for this mod. Human confirmation is still required before every command or file change.'
        : isEs
          ? 'Herramientas del sistema bloqueadas para este mod (modo seguro).'
          : 'System tools disabled for this mod (safe mode).'
    )
  }

  const handleToggleAutoApproveWithoutMod = async (enabled: boolean) => {
    const next = await window.api.security.setAutoApproveWithoutMod(enabled)
    setState(next)
  }

  const handleExport = async (id: string) => {
    const res = await window.api.mods.export(id)
    if (res.ok) {
      setStatus(isEs ? `Paquete .caprimod exportado en: ${res.path}` : `Exported .caprimod bundle to: ${res.path}`)
    } else if (!res.canceled) {
      setStatus(res.error || 'Export failed.')
    }
  }

  const handleActivate = async (id: string | null) => {
    const next = await window.api.mods.activate(id)
    setState(next)
    activeModRef.current = next.activeMod
    applyModThemeColors(next.activeMod?.theme ?? null)
    setStatus(
      id
        ? isEs
          ? `Mod activado (${next.activeMod?.characterName || id}).`
          : `Activated mod (${next.activeMod?.characterName || id}).`
        : isEs
          ? 'Volviste a Capri original (sprites, voz, prompt y colores originales restaurados).'
          : 'Restored default Capri (original sprites, voice, prompt and colors).'
    )
  }

  const handleDelete = async (id: string) => {
    const next = await window.api.mods.delete(id)
    setState(next)
    activeModRef.current = next.activeMod
    applyModThemeColors(next.activeMod?.theme ?? null)
    setStatus(isEs ? 'Mod eliminado.' : 'Mod deleted.')
  }

  const updateThemeColor = (key: keyof ModThemeColors, val: string) => {
    const next = { ...theme, [key]: val }
    setTheme(next)
    applyModThemeColors(next)
  }

  const refreshCapturedVoice = async () => {
    const v = await window.api.mods.captureVoice()
    setCapturedVoice(v)
    setIncludeVoice(true)
    setStatus(isEs ? `Voz actual capturada (${v.provider || 'edge-tts'}, sin API keys).` : `Captured current voice (${v.provider || 'edge-tts'}, API keys stripped).`)
  }

  const customSpriteCount = Object.keys(sprites).length

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--cp-red-line)] shrink-0">
        <span className="cp-title text-[18px] text-[var(--cp-red)] flex items-center gap-2">
          <Sparkles size={16} /> {isEs ? 'Mods y Personajes' : 'Character Mods'}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void window.api.game.openExternal(MODS_HUB_URL)}
            title={MODS_HUB_URL}
            className="cp-cut flex items-center gap-1.5 px-3 py-1 bg-[var(--cp-surface)] border border-[var(--cp-cyan)] text-[13px] text-[var(--cp-cyan)] hover:bg-[var(--cp-active-bg)] hover:text-white cursor-pointer transition-colors"
          >
            <ExternalLink size={13} />
            {isEs ? 'Descargar Mods' : 'Download Mods'}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleImport()}
            className="cp-cut flex items-center gap-1.5 px-3 py-1 bg-[var(--cp-surface)] border border-[var(--cp-red-line)] text-[13px] text-[var(--cp-text)] hover:border-[var(--cp-red)] cursor-pointer"
          >
            <Upload size={13} className="text-[var(--cp-cyan)]" />
            {isEs ? 'Importar .caprimod' : 'Import .caprimod'}
          </button>
          <button
            type="button"
            onClick={() => (showStudio ? closeStudioAndRevertPreview() : void openNewStudio(false))}
            className="cp-btn flex items-center gap-1.5 px-3 py-1 text-[12px]"
          >
            <Plus size={13} />
            {showStudio ? (isEs ? 'Ver lista' : 'Back to list') : isEs ? 'Crear Mod' : 'Create Mod'}
          </button>
        </div>
      </div>

      <div className="cp-scroll flex-1 min-h-0 overflow-y-auto p-5 space-y-4 text-[13px] text-[var(--cp-text)]">
        {status && (
          <div className="p-2.5 bg-black/70 border border-[var(--cp-cyan)] text-[var(--cp-cyan)] text-[12px]">
            {status}
          </div>
        )}

        {!showStudio ? (
          <>
            <p className="text-[var(--cp-muted)]">
              {isEs
                ? 'Cambiá los sprites, el nombre, la voz, la personalidad y los colores de la interfaz para transformar a Capri en cualquier personaje. Podés editar desde Capri Original o importar un .caprimod.'
                : 'Swap sprites, character name, wake words, voice preset, personality prompt, and UI colors to turn Capri into any character. Edit from Original Capri or import a .caprimod pack.'}
            </p>

            {/* Default Capri Original — displayed as a full base mod card with Edit & Restore */}
            <div
              className={`p-3 border flex items-center gap-3 ${
                state.activeModId === null
                  ? 'bg-[var(--cp-red-fill)] border-[var(--cp-red)]'
                  : 'bg-black/50 border-stone-800'
              }`}
            >
              <div className="w-14 h-14 bg-black/80 border border-stone-800 shrink-0 flex items-center justify-center overflow-hidden">
                <img src={defStanding} alt="Capri Original" className="w-full h-full object-contain" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-bold text-[15px] text-white">Capri (Original)</span>
                  <span className="text-[11px] text-[var(--cp-cyan)] font-mono">@Capri</span>
                  {state.activeModId === null && (
                    <span className="text-[10px] px-1.5 py-0.5 bg-[var(--cp-red)] text-black font-bold uppercase">
                      {isEs ? 'Activo' : 'Active'}
                    </span>
                  )}
                </div>
                <p className="text-[12px] text-[var(--cp-muted)] truncate">
                  {isEs ? 'Base oficial: sprites originales, tema Night City Red y personalidad de Proyecto Capricornio.' : 'Official base: original sprites, Night City Red theme and Project Capricorn persona.'}
                </p>
                <div className="flex items-center gap-2 mt-1 text-[11px] text-stone-400 flex-wrap">
                  <span>12 sprites</span>
                  <span>• Prompt</span>
                  <span>• {isEs ? 'Voz' : 'Voice'}</span>
                  <span>• {isEs ? 'Tema' : 'Theme'}</span>
                  <span className="inline-block w-3 h-3 rounded-full border border-white/30" style={{ background: DEFAULT_THEME_COLORS.primary }} />
                  <span className="inline-block w-3 h-3 rounded-full border border-white/30" style={{ background: DEFAULT_THEME_COLORS.accent }} />
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {state.activeModId !== null && (
                  <button
                    type="button"
                    onClick={() => void handleActivate(null)}
                    className="cp-btn px-2.5 py-1 text-[11px] flex items-center gap-1"
                  >
                    <RotateCcw size={12} /> {isEs ? 'Usar original' : 'Use original'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void openNewStudio(true)}
                  className="px-2.5 py-1 bg-black border border-stone-700 hover:border-[var(--cp-cyan)] text-[var(--cp-text)] text-[11px] flex items-center gap-1 cursor-pointer"
                  title={isEs ? 'Crear un mod personalizado a partir de Capri original' : 'Create a customized mod starting from original Capri'}
                >
                  <Pencil size={11} /> {isEs ? 'Editar' : 'Edit'}
                </button>
              </div>
            </div>

            {/* Security protection summary & HITL status */}
            <div className="p-3 bg-black/70 border border-[var(--cp-cyan-border)] space-y-2 text-[12px]">
              <div className="flex items-center gap-2 font-bold text-[var(--cp-cyan)]">
                <ShieldCheck size={15} />
                <span>
                  {isEs
                    ? 'Protección activa de mods y herramientas del sistema'
                    : 'Active Mod & System Tool Security'}
                </span>
              </div>
              <p className="text-[var(--cp-muted)] leading-relaxed">
                {isEs
                  ? 'Con un .caprimod activo, las herramientas peligrosas (run_command, escritura/edición/borrado de archivos) están bloqueadas por defecto. Además, toda ejecución peligrosa requiere confirmación humana explícita.'
                  : 'While a .caprimod is active, dangerous tools (run_command, file write/edit/delete) are disabled by default. Every dangerous action also requires explicit human confirmation.'}
              </p>
              <label className="flex items-start gap-2 pt-1 text-[11px] text-stone-300 cursor-pointer">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={!!state.autoApproveWithoutMod}
                  onChange={(e) => void handleToggleAutoApproveWithoutMod(e.target.checked)}
                />
                <span>
                  {isEs
                    ? 'Avanzado: auto-aprobar comandos y ediciones de archivos solo cuando NO haya ningún .caprimod activo (apagado por defecto; con cualquier mod activo siempre se exige confirmación).'
                    : 'Advanced: auto-approve commands and file edits only when NO .caprimod is active (off by default; confirmation is ALWAYS forced when any mod is active).'}
                </span>
              </label>
            </div>

            {/* Installed Custom Mods */}
            {state.mods.length === 0 ? (
              <div className="p-6 border border-dashed border-stone-800 text-center text-[var(--cp-muted)] space-y-3">
                <p>{isEs ? 'Todavía no creaste ni importaste mods personalizados.' : 'No custom character mods installed yet.'}</p>
                <p className="text-[12px]">
                  {isEs ? 'Hacé clic en "Editar" en Capri (Original), "Crear Mod" o descargá un .caprimod desde la página de mods.' : 'Click "Edit" on Capri (Original), "Create Mod", or download a .caprimod from the Mods Hub.'}
                </p>
                <div className="pt-1 flex justify-center">
                  <button
                    type="button"
                    onClick={() => void window.api.game.openExternal(MODS_HUB_URL)}
                    className="cp-cut inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[var(--cp-surface)] border border-[var(--cp-cyan)] text-[12px] text-[var(--cp-cyan)] hover:bg-[var(--cp-active-bg)] hover:text-white cursor-pointer transition-colors"
                  >
                    <ExternalLink size={13} />
                    {isEs ? 'Ir a la página de descarga de mods' : 'Open Mods Download Page'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3">
                {state.mods.map((m) => {
                  const active = state.activeModId === m.id
                  return (
                    <div
                      key={m.id}
                      className={`p-3 border space-y-2.5 ${
                        active ? 'bg-[var(--cp-red-fill)] border-[var(--cp-red)]' : 'bg-black/50 border-stone-800'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-14 h-14 bg-black/80 border border-stone-800 shrink-0 flex items-center justify-center overflow-hidden">
                          {m.preview ? (
                            m.preview.startsWith('data:video/') ? (
                              <video src={m.preview} muted autoPlay loop playsInline className="w-full h-full object-contain" />
                            ) : (
                              <img src={m.preview} alt={m.name} className="w-full h-full object-contain" />
                            )
                          ) : (
                            <img src={defStanding} alt={m.name} className="w-full h-full object-contain opacity-75" />
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-[15px] text-white truncate">{m.name}</span>
                            <span className="text-[11px] text-[var(--cp-cyan)] font-mono">@{m.characterName}</span>
                            {active && (
                              <span className="text-[10px] px-1.5 py-0.5 bg-[var(--cp-red)] text-black font-bold uppercase">
                                {isEs ? 'Activo' : 'Active'}
                              </span>
                            )}
                            {m.source !== 'local' && (
                              <span className="text-[10px] px-1.5 py-0.5 bg-yellow-950/70 border border-yellow-600/60 text-yellow-300 uppercase">
                                {isEs ? 'Externo / No verificado' : 'External / Unverified'}
                              </span>
                            )}
                            {m.promptTampered ? (
                              <span className="text-[10px] px-1.5 py-0.5 bg-red-950 border border-red-500 text-red-300 flex items-center gap-1">
                                <ShieldAlert size={10} />
                                {isEs ? 'Prompt modificado — permisos revocados' : 'Prompt modified — permissions revoked'}
                              </span>
                            ) : m.allowSystemTools ? (
                              <span className="text-[10px] px-1.5 py-0.5 bg-amber-950/70 border border-amber-500/70 text-amber-300 flex items-center gap-1">
                                <AlertTriangle size={10} />
                                {isEs ? 'Tools habilitadas (con confirmación)' : 'System tools enabled (confirmed)'}
                              </span>
                            ) : (
                              <span className="text-[10px] px-1.5 py-0.5 bg-emerald-950/70 border border-emerald-600/50 text-emerald-300 flex items-center gap-1">
                                <Lock size={10} />
                                {isEs ? 'Tools bloqueadas' : 'System tools blocked'}
                              </span>
                            )}
                          </div>
                          <p className="text-[12px] text-[var(--cp-muted)] truncate">
                            {m.description || (isEs ? `Por ${m.author}` : `By ${m.author}`)}
                          </p>
                          <div className="flex items-center gap-2 mt-1 text-[11px] text-stone-400 flex-wrap">
                            <span>{m.spriteCount > 0 ? `${m.spriteCount} custom sprites` : isEs ? 'Sprites originales' : 'Original sprites'}</span>
                            {m.hasPrompt && <span>• Prompt</span>}
                            {m.hasVoice && <span>• {isEs ? 'Voz' : 'Voice'}</span>}
                            {m.hasTheme && <span>• {isEs ? 'Tema' : 'Theme'}</span>}
                            {m.theme?.primary && (
                              <span
                                className="inline-block w-3 h-3 rounded-full border border-white/30"
                                style={{ background: m.theme.primary }}
                              />
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {!active && (
                            <button
                              type="button"
                              onClick={() => void requestActivatePreview(m.id)}
                              className="cp-btn px-2.5 py-1 text-[11px] flex items-center gap-1"
                            >
                              <Check size={12} /> {isEs ? 'Usar' : 'Use'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void openEditStudio(m.id)}
                            className="px-2 py-1 bg-black border border-stone-700 hover:border-stone-500 text-[11px] cursor-pointer"
                          >
                            {isEs ? 'Editar' : 'Edit'}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleExport(m.id)}
                            title={isEs ? 'Exportar .caprimod' : 'Export .caprimod'}
                            className="p-1.5 bg-black border border-stone-700 hover:border-[var(--cp-cyan)] text-[var(--cp-cyan)] cursor-pointer"
                          >
                            <Download size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDelete(m.id)}
                            title={isEs ? 'Eliminar mod' : 'Delete mod'}
                            className="p-1.5 bg-black border border-stone-700 hover:border-red-500 text-red-400 cursor-pointer"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>

                      {/* Per-mod least-privilege permission control (OFF by default) */}
                      <div className="pt-2 border-t border-stone-800/80 flex items-start justify-between gap-3 text-[11px]">
                        <label className="flex items-start gap-2 cursor-pointer text-stone-300">
                          <input
                            type="checkbox"
                            className="mt-0.5"
                            checked={!!m.allowSystemTools}
                            onChange={(e) => void handleToggleModSystemTools(m.id, e.target.checked)}
                          />
                          <span>
                            <span className="font-semibold text-stone-200">
                              {isEs
                                ? 'Permitir herramientas del sistema (run_command y escritura/borrado de archivos)'
                                : 'Allow system tools (run_command & file write/edit/delete)'}
                            </span>
                            <span className="block text-[10px] text-stone-400">
                              {isEs
                                ? 'Desactivado por defecto por seguridad. Riesgo: un mod malicioso podría intentar proponer comandos o cambios de archivos (siempre requerirá tu aprobación explícita).'
                                : 'Disabled by default for safety. Risk: a malicious mod could try to propose commands or file changes (explicit approval is still required every time).'}
                            </span>
                          </span>
                        </label>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </>
        ) : (
          /* Mod Creator / Editor Studio */
          <div className="space-y-4">
            <div className="p-2.5 bg-[var(--cp-surface)] border border-[var(--cp-red-line)] flex items-center justify-between gap-2 text-[12px]">
              <span className="text-[var(--cp-text)]">
                {editingId
                  ? isEs
                    ? `Editando mod "${name || editingId}" — los cambios de color se previsualizan en vivo; tocá Guardar para aplicarlos.`
                    : `Editing "${name || editingId}" — color changes preview live; click Save to keep them.`
                  : isEs
                    ? 'Creando un nuevo mod sobre la base de Capri Original — tocá Guardar para agregarlo a tu lista o Cancelar para volver.'
                    : 'Creating a new mod based on Original Capri — click Save to add it to your list or Cancel to revert.'}
              </span>
            </div>

            {/* Basic identity */}
            <div className="p-3 bg-black/60 border border-[var(--cp-border)] space-y-3">
              <div className="font-bold text-[14px] text-[var(--cp-red)]">
                1. {isEs ? 'Identidad del personaje' : 'Character Identity'}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-[12px] text-[var(--cp-muted)]">{isEs ? 'Nombre del personaje (reemplaza "Capri")' : 'Character Name (replaces "Capri")'}</span>
                  <input
                    value={characterName}
                    onChange={(e) => {
                      setCharacterName(e.target.value)
                      if (!editingId && !name) setName(e.target.value)
                    }}
                    placeholder="Lucy, Rebecca, Cortana..."
                    className="w-full bg-black border border-stone-700 px-2.5 py-1.5 text-white outline-none focus:border-[var(--cp-red)]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[12px] text-[var(--cp-muted)]">{isEs ? 'Nombre del Mod / Pack' : 'Mod / Pack Name'}</span>
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Lucy Edgerunners Pack"
                    className="w-full bg-black border border-stone-700 px-2.5 py-1.5 text-white outline-none focus:border-[var(--cp-red)]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[12px] text-[var(--cp-muted)]">{isEs ? 'Palabras de activación (separadas por coma)' : 'Wake Words (comma-separated)'}</span>
                  <input
                    value={wakeWords}
                    onChange={(e) => setWakeWords(e.target.value)}
                    placeholder="lucy, lucyna"
                    className="w-full bg-black border border-stone-700 px-2.5 py-1.5 text-white outline-none focus:border-[var(--cp-red)]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[12px] text-[var(--cp-muted)]">{isEs ? 'Autor' : 'Author'}</span>
                  <input
                    value={author}
                    onChange={(e) => setAuthor(e.target.value)}
                    placeholder="Your nickname"
                    className="w-full bg-black border border-stone-700 px-2.5 py-1.5 text-white outline-none focus:border-[var(--cp-red)]"
                  />
                </label>
              </div>
              <label className="block space-y-1">
                <span className="text-[12px] text-[var(--cp-muted)]">{isEs ? 'Descripción' : 'Description'}</span>
                <input
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={isEs ? 'Sprites custom + voz + personalidad...' : 'Custom sprites + voice preset + personality...'}
                  className="w-full bg-black border border-stone-700 px-2.5 py-1.5 text-white outline-none focus:border-[var(--cp-red)]"
                />
              </label>
            </div>

            {/* Theme colors */}
            <div className="p-3 bg-black/60 border border-[var(--cp-border)] space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-bold text-[14px] text-[var(--cp-red)] flex items-center gap-1.5">
                  <Palette size={14} /> 2. {isEs ? 'Colores de la interfaz (base: Capri Original)' : 'Interface Theme Colors (base: Original Capri)'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const def = { ...DEFAULT_THEME_COLORS }
                    setTheme(def)
                    applyModThemeColors(def)
                  }}
                  className="text-[11px] text-[var(--cp-cyan)] hover:text-white flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw size={11} /> {isEs ? 'Restablecer colores originales' : 'Reset original colors'}
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {THEME_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setTheme({ ...p.colors })
                      applyModThemeColors(p.colors)
                    }}
                    className="flex items-center gap-1.5 px-2 py-1 bg-black border border-stone-700 hover:border-white text-[11px] cursor-pointer"
                  >
                    <span className="w-3 h-3 rounded-full" style={{ background: p.colors.primary }} />
                    <span className="w-2 h-2 rounded-full" style={{ background: p.colors.accent }} />
                    <span>{p.name}</span>
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-3 gap-2">
                {COLOR_LABELS.map((c) => (
                  <label key={c.key} className="flex items-center gap-2 bg-black/70 border border-stone-800 px-2 py-1.5 cursor-pointer">
                    <input
                      type="color"
                      value={theme[c.key]}
                      onChange={(e) => updateThemeColor(c.key, e.target.value)}
                      className="w-6 h-6 bg-transparent border-0 cursor-pointer"
                    />
                    <span className="text-[11px] truncate">{isEs ? c.es : c.en}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* Sprites — every slot previews original Capri so the user sees exactly what they replace */}
            <div className="p-3 bg-black/60 border border-[var(--cp-border)] space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <span className="font-bold text-[14px] text-[var(--cp-red)] flex items-center gap-1.5">
                  <ImageIcon size={14} /> 3. {isEs ? 'Sprites y animaciones (PNG, GIF, WebP o MP4)' : 'Sprites & Animations (PNG, GIF, WebP or MP4)'}
                </span>
                <span className="text-[11px] font-mono text-[var(--cp-cyan)]">
                  {customSpriteCount}/{SPRITE_SLOTS.length} {isEs ? 'reemplazados' : 'customized'}
                </span>
              </div>
              <p className="text-[12px] text-[var(--cp-muted)]">
                {isEs
                  ? 'Cada casilla muestra el sprite original de Capri como referencia. Reemplazá los que quieras; los que no toques usarán tu sprite de "Parada" (si subiste alguno) o el original.'
                  : 'Each slot shows Capri’s original sprite as reference. Swap whichever ones you want; untouched slots fall back to your Standing sprite (if set) or original Capri.'}
              </p>
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                {SPRITE_SLOTS.map((slot) => {
                  const customSrc = sprites[slot]
                  const fallback = ORIGINAL_SPRITES[slot]
                  const displaySrc = customSrc || fallback.src
                  const isVideo = customSrc ? customSrc.startsWith('data:video/') : !!fallback.isVideo
                  return (
                    <div
                      key={slot}
                      className={`p-2 bg-black/70 border flex flex-col items-center gap-1.5 ${
                        customSrc ? 'border-[var(--cp-cyan)]' : 'border-stone-800'
                      }`}
                    >
                      <div className="flex items-center justify-between w-full gap-1">
                        <span className="text-[11px] text-stone-200 font-semibold truncate">
                          {isEs ? SLOT_LABELS[slot].es : SLOT_LABELS[slot].en}
                        </span>
                        <span
                          className={`text-[9px] px-1 py-0.2 font-mono uppercase shrink-0 ${
                            customSrc ? 'bg-[var(--cp-cyan)] text-black font-bold' : 'bg-stone-800 text-stone-400'
                          }`}
                        >
                          {customSrc ? 'CUSTOM' : 'ORIG'}
                        </span>
                      </div>
                      <div className="w-20 h-20 bg-black border border-stone-800 flex items-center justify-center overflow-hidden">
                        {isVideo ? (
                          <video src={displaySrc} muted autoPlay loop playsInline className="w-full h-full object-contain" />
                        ) : (
                          <img src={displaySrc} alt={slot} className="w-full h-full object-contain" />
                        )}
                      </div>
                      <div className="flex items-center gap-1 w-full">
                        <button
                          type="button"
                          onClick={() => void handlePickSprite(slot)}
                          className="flex-1 py-0.5 bg-[var(--cp-surface)] border border-[var(--cp-border)] hover:border-[var(--cp-cyan)] text-[11px] cursor-pointer"
                        >
                          {customSrc ? (isEs ? 'Cambiar' : 'Swap') : isEs ? 'Reemplazar' : 'Replace'}
                        </button>
                        {customSrc && (
                          <button
                            type="button"
                            title={isEs ? 'Volver al sprite original' : 'Revert to original sprite'}
                            onClick={() =>
                              setSprites((prev) => {
                                const next = { ...prev }
                                delete next[slot]
                                return next
                              })
                            }
                            className="px-1.5 py-0.5 bg-black border border-stone-700 hover:border-red-500 text-red-400 text-[11px] cursor-pointer"
                          >
                            ↺
                          </button>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Personality & Voice */}
            <div className="p-3 bg-black/60 border border-[var(--cp-border)] space-y-3">
              <div className="font-bold text-[14px] text-[var(--cp-red)] flex items-center gap-1.5">
                <Volume2 size={14} /> 4. {isEs ? 'Personalidad y Voz del personaje' : 'Character Personality & Voice'}
              </div>
              <label className="block space-y-1">
                <span className="text-[12px] text-[var(--cp-muted)]">
                  {isEs ? 'Prompt de personalidad (usá {name} para el nombre del usuario)' : 'Personality system prompt (use {name} for the user)'}
                </span>
                <textarea
                  rows={5}
                  value={systemPrompt}
                  onChange={(e) => setSystemPrompt(e.target.value)}
                  className="w-full bg-black border border-stone-700 p-2 text-[12px] text-white outline-none focus:border-[var(--cp-red)] font-mono"
                />
              </label>
              <div className="flex items-center justify-between flex-wrap gap-2 pt-1">
                <label className="flex items-center gap-2 text-[12px] cursor-pointer">
                  <input type="checkbox" checked={includeVoice} onChange={(e) => setIncludeVoice(e.target.checked)} />
                  <span>
                    {isEs
                      ? `Incluir configuración de voz (${capturedVoice?.provider || 'actual'} — nunca exporta API keys)`
                      : `Bundle voice settings (${capturedVoice?.provider || 'current'} — API keys are never exported)`}
                  </span>
                </label>
                <button
                  type="button"
                  onClick={() => void refreshCapturedVoice()}
                  className="px-2.5 py-1 bg-black border border-stone-700 hover:border-[var(--cp-cyan)] text-[11px] text-[var(--cp-cyan)] cursor-pointer"
                >
                  {isEs ? 'Capturar voz actual' : 'Capture current voice'}
                </button>
              </div>
            </div>

            {/* Actions */}
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={closeStudioAndRevertPreview}
                className="px-3 py-1.5 bg-black border border-stone-700 text-stone-300 hover:text-white cursor-pointer"
              >
                {isEs ? 'Cancelar' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSave(false)}
                className="cp-cut px-4 py-1.5 bg-[var(--cp-surface)] border border-[var(--cp-cyan)] text-[var(--cp-cyan)] font-bold cursor-pointer"
              >
                {isEs ? 'Guardar y Activar' : 'Save & Activate'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSave(true)}
                className="cp-btn px-4 py-1.5 text-[12px]"
              >
                {isEs ? 'Guardar y Exportar .caprimod' : 'Save & Export .caprimod'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Layer 4: Preview & Security Warning Modal before importing an external .caprimod */}
      {importPreview && (
        <div
          className="fixed inset-0 z-[90] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 select-text"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl max-h-[86vh] flex flex-col bg-[#0e0809] border-2 border-[var(--cp-yellow)] text-stone-100">
            <div className="flex items-center justify-between px-4 py-3 bg-yellow-950/40 border-b border-yellow-500/40 shrink-0">
              <div className="flex items-center gap-2">
                <Eye size={16} className="text-yellow-400" />
                <span className="cp-title text-[15px] text-yellow-300 uppercase">
                  {isEs ? 'Vista previa de seguridad (.caprimod)' : 'Mod Security Preview (.caprimod)'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void handleCancelImport()}
                className="p-1 text-stone-400 hover:text-white cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-3 text-[12px] cp-scroll">
              <div className="flex items-start gap-2.5 p-3 bg-yellow-950/40 border border-yellow-500/60 text-yellow-200">
                <AlertTriangle size={16} className="text-yellow-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold">
                    {isEs
                      ? 'Mod de origen externo / no verificado'
                      : 'External / unverified mod source'}
                  </div>
                  <p className="text-yellow-200/90 mt-0.5">
                    {isEs
                      ? `Archivo: "${importPreview.fileName}". Revisá el contenido y las instrucciones antes de activarlo. Las herramientas del sistema (run_command y escritura/borrado de archivos) quedarán DESHABILITADAS por defecto.`
                      : `File: "${importPreview.fileName}". Review the contents and prompt instructions below before activating. System tools (run_command and file write/edit/delete) will remain DISABLED by default.`}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3 p-2.5 bg-black/70 border border-stone-800">
                <div className="w-12 h-12 bg-black border border-stone-800 flex items-center justify-center overflow-hidden shrink-0">
                  {importPreview.mod.preview ? (
                    importPreview.mod.preview.startsWith('data:video/') ? (
                      <video src={importPreview.mod.preview} muted autoPlay loop playsInline className="w-full h-full object-contain" />
                    ) : (
                      <img src={importPreview.mod.preview} alt={importPreview.mod.name} className="w-full h-full object-contain" />
                    )
                  ) : (
                    <img src={defStanding} alt={importPreview.mod.name} className="w-full h-full object-contain opacity-75" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-[14px] text-white">
                    {importPreview.mod.name}{' '}
                    <span className="text-[11px] font-mono text-[var(--cp-cyan)]">@{importPreview.mod.characterName}</span>
                  </div>
                  <div className="text-stone-400 text-[11px]">
                    {isEs ? 'Autor' : 'Author'}: {importPreview.mod.author} • v{importPreview.mod.version} •{' '}
                    {importPreview.mod.spriteCount} sprites
                    {importPreview.mod.hasVoice ? ` • ${isEs ? 'Voz' : 'Voice'}` : ''}
                    {importPreview.mod.hasTheme ? ` • ${isEs ? 'Tema' : 'Theme'}` : ''}
                  </div>
                  {importPreview.mod.description && (
                    <p className="text-stone-300 mt-1">{importPreview.mod.description}</p>
                  )}
                </div>
              </div>

              {importPreview.securityNotices.length > 0 && (
                <div className="p-3 bg-red-950/50 border border-red-500/70 text-red-200 space-y-1">
                  <div className="font-bold flex items-center gap-1.5 text-red-300">
                    <ShieldAlert size={14} />
                    {isEs ? 'Avisos detectados en el prompt del mod:' : 'Notices detected in mod prompt:'}
                  </div>
                  <ul className="list-disc pl-5 space-y-0.5 text-[11px]">
                    {importPreview.securityNotices.map((n, i) => (
                      <li key={i}>{n}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="space-y-1">
                <div className="text-[11px] uppercase tracking-wider text-[var(--cp-cyan)] font-bold">
                  {isEs ? 'Instrucciones / Prompt de personalidad del mod:' : 'Mod personality prompt / instructions:'}
                </div>
                <pre className="p-3 bg-black border border-stone-800 text-stone-200 font-mono text-[11px] whitespace-pre-wrap break-words max-h-56 overflow-y-auto cp-scroll">
                  {importPreview.mod.systemPrompt?.trim()
                    ? importPreview.mod.systemPrompt
                    : isEs
                      ? '(Este mod no incluye instrucciones de prompt personalizadas)'
                      : '(This mod does not include custom prompt instructions)'}
                </pre>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 px-4 py-3 bg-black/70 border-t border-stone-800 shrink-0">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleCancelImport()}
                className="px-3 py-1.5 bg-black border border-stone-700 text-stone-300 hover:text-white cursor-pointer"
              >
                {isEs ? 'Cancelar' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleConfirmImport(false)}
                className="px-3 py-1.5 bg-[var(--cp-surface)] border border-stone-600 hover:border-[var(--cp-cyan)] text-stone-200 cursor-pointer"
              >
                {isEs ? 'Solo Importar' : 'Import Only'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleConfirmImport(true)}
                className="cp-btn px-4 py-1.5 text-[12px]"
              >
                {isEs ? 'Confirmar, Importar y Activar' : 'Confirm, Import & Activate'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Layer 4: Preview & Confirmation Modal before activating an installed mod */}
      {activatePreview && (
        <div
          className="fixed inset-0 z-[90] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 select-text"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-xl max-h-[82vh] flex flex-col bg-[#0e0809] border-2 border-[var(--cp-cyan)] text-stone-100">
            <div className="flex items-center justify-between px-4 py-3 bg-black/70 border-b border-stone-800 shrink-0">
              <div className="flex items-center gap-2">
                <Shield size={16} className="text-[var(--cp-cyan)]" />
                <span className="cp-title text-[15px] text-[var(--cp-cyan)] uppercase">
                  {isEs ? `Activar mod: ${activatePreview.name}` : `Activate Mod: ${activatePreview.name}`}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setActivatePreview(null)}
                className="p-1 text-stone-400 hover:text-white cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-3 text-[12px] cp-scroll">
              {activatePreview.source !== 'local' && (
                <div className="flex items-start gap-2 p-2.5 bg-yellow-950/40 border border-yellow-500/60 text-yellow-200">
                  <AlertTriangle size={15} className="text-yellow-400 shrink-0 mt-0.5" />
                  <span>
                    {isEs
                      ? 'Este mod proviene de un archivo externo / no verificado. Revisá sus instrucciones antes de activarlo.'
                      : 'This mod comes from an external / unverified file. Review its instructions before activating.'}
                  </span>
                </div>
              )}

              {(() => {
                const notices = detectModPromptSecurityNotices(activatePreview.systemPrompt)
                if (!notices.length) return null
                return (
                  <div className="p-2.5 bg-red-950/50 border border-red-500/70 text-red-200 space-y-1">
                    <div className="font-bold flex items-center gap-1.5 text-red-300">
                      <ShieldAlert size={14} />
                      {isEs ? 'Avisos en el prompt:' : 'Prompt notices:'}
                    </div>
                    <ul className="list-disc pl-5 text-[11px]">
                      {notices.map((n, i) => (
                        <li key={i}>{n}</li>
                      ))}
                    </ul>
                  </div>
                )
              })()}

              <div className="text-[11px] text-stone-400">
                {isEs ? 'Personaje' : 'Character'}: <span className="text-white font-semibold">@{activatePreview.characterName}</span> •{' '}
                {isEs ? 'Autor' : 'Author'}: {activatePreview.author} •{' '}
                {activatePreview.allowSystemTools
                  ? isEs
                    ? 'Herramientas del sistema: HABILITADAS (con confirmación obligatoria)'
                    : 'System tools: ENABLED (confirmation mandatory)'
                  : isEs
                    ? 'Herramientas del sistema: BLOQUEADAS'
                    : 'System tools: BLOCKED'}
              </div>

              <div className="space-y-1">
                <div className="text-[11px] uppercase tracking-wider text-[var(--cp-cyan)] font-bold">
                  {isEs ? 'Vista previa de instrucciones:' : 'Instructions preview:'}
                </div>
                <pre className="p-3 bg-black border border-stone-800 text-stone-200 font-mono text-[11px] whitespace-pre-wrap break-words max-h-52 overflow-y-auto cp-scroll">
                  {activatePreview.systemPrompt?.trim()
                    ? activatePreview.systemPrompt
                    : isEs
                      ? '(Sin instrucciones personalizadas)'
                      : '(No custom instructions)'}
                </pre>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 px-4 py-3 bg-black/70 border-t border-stone-800 shrink-0">
              <button
                type="button"
                onClick={() => setActivatePreview(null)}
                className="px-3 py-1.5 bg-black border border-stone-700 text-stone-300 hover:text-white cursor-pointer"
              >
                {isEs ? 'Cancelar' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => {
                  const id = activatePreview.id
                  setActivatePreview(null)
                  void handleActivate(id)
                }}
                className="cp-btn px-4 py-1.5 text-[12px]"
              >
                {isEs ? 'Confirmar y Activar' : 'Confirm & Activate'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
