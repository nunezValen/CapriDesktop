/**
 * Her voice on the phone, the same one as on Capri Desktop:
 *  1. the PC is online: Capri Desktop says it with whatever engine it uses (Fish Audio, ElevenLabs,
 *     Edge, Qwen...) and sends the audio back, so it sounds exactly the same, effects included;
 *  2. the PC is off: Fish Audio with the key and voice set in Settings > Voice (copied from the PC
 *     when it pairs, until the user types their own);
 *  3. or Edge's voices with the PC's voice, pitch and rate (or a good one for the language);
 *  4. and the phone's own voice only if none of those can be reached.
 */
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio'
import { File, Paths } from 'expo-file-system'
import * as Speech from 'expo-speech'
import * as SecureStore from '../lib/secureStore'
import { link } from '../link/client'
import { fromBase64 } from '../link/crypto'
import type { VoiceShare } from '../link/protocol'
import { detectLang, LANG_LOCALES, type Lang } from '../i18n'
import { edgeSynthesize } from './edgeTts'

const SHARE_ITEM = 'capri.voice.share'
const FISH_ITEM = 'capri.voice.fish'

/** Capri's own voice on Fish Audio, the same default as Capri Desktop */
export const DEFAULT_FISH_VOICE = 'f6f9169f53244cbfb3bd8ce69bf2db10'
const DEFAULT_FISH_MODEL = 's2.1-pro-free'

/** The phone's Fish Audio voice, for when the PC is off */
export interface FishVoice {
  apiKey: string
  referenceId?: string
  model?: string
  latency?: string
  /** 'pc': copied from Capri Desktop, follows it on every connection. 'user': typed here, never overwritten */
  from: 'pc' | 'user'
  /** false: keep the key but speak with Edge */
  use: boolean
}

/** A natural female Edge voice per language, when the PC's own isn't for that language */
const EDGE_DEFAULTS: Record<Lang, string> = {
  en: 'en-US-AriaNeural',
  es: 'es-AR-ElenaNeural',
  pt: 'pt-BR-FranciscaNeural',
  fr: 'fr-FR-DeniseNeural',
  de: 'de-DE-KatjaNeural',
  it: 'it-IT-ElsaNeural',
  ja: 'ja-JP-NanamiNeural',
  ko: 'ko-KR-SunHiNeural',
  ru: 'ru-RU-SvetlanaNeural',
  zh: 'zh-CN-XiaoxiaoNeural'
}

let share: VoiceShare | null = null
let fish: FishVoice | null = null
let player: AudioPlayer | null = null
let playing: { done?: () => void } | null = null
let seq = 0

export async function loadVoiceShare(): Promise<void> {
  try {
    const raw = await SecureStore.getItemAsync(SHARE_ITEM)
    share = raw ? (JSON.parse(raw) as VoiceShare) : null
  } catch {
    share = null
  }
  try {
    const raw = await SecureStore.getItemAsync(FISH_ITEM)
    fish = raw ? (JSON.parse(raw) as FishVoice) : null
  } catch {
    fish = null
  }
  // Before Settings > Voice existed the key only lived inside the PC's share
  if (!fish && share?.fish?.apiKey) await storeFish({ ...share.fish, from: 'pc', use: true })
}

async function storeFish(next: FishVoice | null): Promise<void> {
  fish = next
  if (next) await SecureStore.setItemAsync(FISH_ITEM, JSON.stringify(next))
  else await SecureStore.deleteItemAsync(FISH_ITEM)
}

/** Capri Desktop sent its voice settings (on every connection): kept for when the PC is off */
export async function saveVoiceShare(next: VoiceShare | undefined): Promise<void> {
  if (!next) return
  share = next
  await SecureStore.setItemAsync(SHARE_ITEM, JSON.stringify(next))
  // Its Fish Audio key and voice fill Settings > Voice, unless the user typed their own there
  if (fish?.from === 'user' && fish.apiKey) return
  if (next.fish?.apiKey) {
    const same = fish?.apiKey === next.fish.apiKey && fish.referenceId === next.fish.referenceId && fish.model === next.fish.model
    if (!same) console.log('[voice] Fish Audio voice copied from the PC')
    await storeFish({ ...next.fish, from: 'pc', use: fish?.use ?? true })
  } else if (fish?.from === 'pc') {
    console.log('[voice] the PC no longer uses Fish Audio: the phone speaks with Edge')
    await storeFish(null)
  }
}

export function getFishVoice(): FishVoice | null {
  return fish
}

/** Settings > Voice: what the user typed or chose. An empty key clears it (the PC can fill it again) */
export async function setFishVoice(next: { apiKey: string; referenceId?: string; use: boolean }): Promise<void> {
  const apiKey = next.apiKey.trim()
  if (!apiKey) return storeFish(null)
  const referenceId = next.referenceId?.trim() || undefined
  const changed = !fish || fish.apiKey !== apiKey || (fish.referenceId || '') !== (referenceId || '')
  await storeFish({ ...(fish || {}), apiKey, referenceId, use: next.use, from: changed ? 'user' : fish?.from || 'user' })
}

export async function forgetVoiceShare(): Promise<void> {
  share = null
  await SecureStore.deleteItemAsync(SHARE_ITEM)
}

export function voiceSource(): 'pc' | 'fish' | 'edge' {
  if (link.getState() === 'online') return 'pc'
  if (fish?.apiKey && fish.use) return 'fish'
  return 'edge'
}

/** What a voice engine shouldn't read out: emotion tags (except for Fish), markdown, emojis */
function speakable(text: string, keepTags: boolean): string {
  let t = text
  if (!keepTags) t = t.replace(/\[[a-zA-Z0-9_\s-]+\]/g, ' ')
  return t
    .replace(/[*#_~>|`]/g, '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
}

async function viaFish(text: string, f: Pick<FishVoice, 'apiKey' | 'referenceId' | 'model' | 'latency'> | null = fish): Promise<Uint8Array> {
  if (!f?.apiKey) throw new Error('fish: no key')
  const res = await fetch('https://api.fish.audio/v1/tts', {
    method: 'POST',
    headers: { Authorization: `Bearer ${f.apiKey.replace(/^Bearer\s+/i, '')}`, 'Content-Type': 'application/json', model: f.model || DEFAULT_FISH_MODEL },
    body: JSON.stringify({ text, format: 'mp3', reference_id: f.referenceId || DEFAULT_FISH_VOICE, latency: f.latency || 'balanced' })
  })
  if (!res.ok) {
    const body = await res.text().catch(() => '')
    const hint = res.status === 401 || res.status === 403 ? ' (the key was rejected)' : res.status === 402 ? ' (no credit left)' : res.status === 404 ? ' (no voice with that ID)' : ''
    throw new Error(`Fish Audio HTTP ${res.status}${hint}${body ? `: ${body.replace(/\s+/g, ' ').slice(0, 120)}` : ''}`)
  }
  return new Uint8Array(await res.arrayBuffer())
}

/** Settings > Voice > Test: says the line with the voice in the form (saved or not) */
export async function testVoice(text: string, lang: Lang, engine: { fish?: { apiKey: string; referenceId?: string } }): Promise<{ ok: boolean; error?: string }> {
  stopVoice()
  const mySeq = ++seq
  try {
    const bytes = engine.fish
      ? await viaFish(text, { ...(fish || {}), apiKey: engine.fish.apiKey.trim(), referenceId: engine.fish.referenceId?.trim() || undefined })
      : await edgeSynthesize(text, edgeVoiceFor(lang))
    if (bytes.length <= 200) throw new Error('no audio')
    await playBytes(bytes, mySeq)
    return { ok: true }
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err)
    console.warn('[voice] test failed', error)
    return { ok: false, error }
  }
}

function edgeVoiceFor(lang: Lang): { voice: string; pitch?: string; rate?: string } {
  const e = share?.edge
  const pitch = e?.pitch || '+28Hz'
  const rate = e?.rate || '+25%'
  // The PC's chosen voices when they fit the language of the line
  if (e?.voice && e.voice.toLowerCase().startsWith(`${lang}-`)) return { voice: e.voice, pitch, rate }
  if (e?.voiceEs && lang === 'es') return { voice: e.voiceEs, pitch, rate }
  return { voice: EDGE_DEFAULTS[lang], pitch, rate }
}

async function playBytes(bytes: Uint8Array, mySeq: number, onDone?: () => void): Promise<void> {
  if (mySeq !== seq) return
  const file = new File(Paths.cache, `capri-voice-${mySeq % 4}.mp3`)
  try {
    if (file.exists) file.delete()
  } catch {}
  await file.write(bytes)
  if (mySeq !== seq) return
  await setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'duckOthers', shouldPlayInBackground: true }).catch(() => undefined)
  player?.remove()
  const p = createAudioPlayer({ uri: file.uri })
  player = p
  playing = { done: onDone }
  const sub = p.addListener('playbackStatusUpdate', (st) => {
    if (st.didJustFinish) {
      sub.remove()
      if (player === p) {
        p.remove()
        player = null
      }
      const cb = playing?.done
      playing = null
      cb?.()
    }
  })
  p.play()
}

/** Says a line with her voice. onDone runs when it ends (or right away if there was nothing to say) */
export async function speakLine(text: string, fallbackLang: Lang, onDone?: () => void): Promise<void> {
  stopVoice()
  const mySeq = ++seq
  const lang = detectLang(text, fallbackLang)
  const source = voiceSource()
  const clean = speakable(text, source !== 'edge')
  if (!clean) return onDone?.()
  const attempts: (() => Promise<Uint8Array>)[] = []
  if (source === 'pc') attempts.push(async () => fromBase64((await link.speak(clean, lang)).data))
  if (fish?.apiKey && fish.use) attempts.push(() => viaFish(clean))
  attempts.push(() => edgeSynthesize(speakable(text, false), edgeVoiceFor(lang)))
  for (const attempt of attempts) {
    try {
      const bytes = await attempt()
      if (mySeq !== seq) return
      if (bytes.length > 200) return await playBytes(bytes, mySeq, onDone)
      console.warn(`[voice] engine ${attempts.indexOf(attempt) + 1}/${attempts.length} gave no audio`)
    } catch (err) {
      // next engine
      console.warn(`[voice] engine ${attempts.indexOf(attempt) + 1}/${attempts.length} (${source}) failed`, err)
    }
  }
  if (mySeq !== seq) return
  // Last resort: the phone's own voice
  console.warn("[voice] every engine failed: using the phone's own voice")
  Speech.speak(speakable(text, false), { language: LANG_LOCALES[lang], pitch: 1.12, rate: 1.02, onDone, onStopped: onDone, onError: () => onDone?.() })
}

export function stopVoice(): void {
  seq++
  try {
    player?.pause()
    player?.remove()
  } catch {}
  player = null
  const cb = playing?.done
  playing = null
  cb?.()
  Speech.stop()
}
