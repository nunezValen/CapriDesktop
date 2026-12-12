/**
 * Her brain inside the phone: a small model that runs offline (llama.cpp through llama.rn). The user
 * picks one from the list (the best one for the phone's RAM by default) or pastes a .gguf link, and it's
 * downloaded once.
 */
import { Platform } from 'react-native'
import { Directory, File, Paths } from 'expo-file-system'
import * as Device from 'expo-device'
import type { LlamaContext } from 'llama.rn'
import type { ChatTurn } from '../link/protocol'

export interface LocalModel {
  id: string
  name: string
  /** Shown as "~800 MB" */
  sizeMb: number
  url: string
  /** For the list: what it's like */
  note: 'light' | 'tiny' | 'mid' | 'better' | 'alt' | 'custom'
  /** How good its answers are, compared with the others: the best one that fits the phone is recommended */
  rank: number
}

/** Smallest first */
export const LOCAL_MODELS: LocalModel[] = [
  { id: 'gemma-3-270m', name: 'Gemma 3 270M', sizeMb: 292, url: 'https://huggingface.co/unsloth/gemma-3-270m-it-GGUF/resolve/main/gemma-3-270m-it-Q8_0.gguf', note: 'tiny', rank: 1 },
  { id: 'qwen-2.5-0.5b', name: 'Qwen 2.5 0.5B', sizeMb: 398, url: 'https://huggingface.co/bartowski/Qwen2.5-0.5B-Instruct-GGUF/resolve/main/Qwen2.5-0.5B-Instruct-Q4_K_M.gguf', note: 'tiny', rank: 2 },
  { id: 'gemma-3-1b', name: 'Gemma 3 1B', sizeMb: 806, url: 'https://huggingface.co/unsloth/gemma-3-1b-it-GGUF/resolve/main/gemma-3-1b-it-Q4_K_M.gguf', note: 'light', rank: 4 },
  { id: 'qwen-2.5-1.5b', name: 'Qwen 2.5 1.5B', sizeMb: 986, url: 'https://huggingface.co/bartowski/Qwen2.5-1.5B-Instruct-GGUF/resolve/main/Qwen2.5-1.5B-Instruct-Q4_K_M.gguf', note: 'alt', rank: 3 },
  { id: 'qwen-2.5-3b', name: 'Qwen 2.5 3B', sizeMb: 1930, url: 'https://huggingface.co/bartowski/Qwen2.5-3B-Instruct-GGUF/resolve/main/Qwen2.5-3B-Instruct-Q4_K_M.gguf', note: 'mid', rank: 5 },
  { id: 'gemma-3-4b', name: 'Gemma 3 4B', sizeMb: 2490, url: 'https://huggingface.co/unsloth/gemma-3-4b-it-GGUF/resolve/main/gemma-3-4b-it-Q4_K_M.gguf', note: 'better', rank: 6 }
]

/** The phone's RAM in MB, or null when the system doesn't say */
export function phoneRamMb(): number | null {
  const bytes = Device.totalMemory
  return bytes ? Math.round(bytes / 1048576) : null
}

/**
 * The share of the phone's RAM a model can count on. iOS closes an app that goes past roughly half
 * the memory (less on 3-4 GB iPhones); Android lets it use a bit more, with the system and other apps
 * around it.
 */
const ramShare = (): number => (Platform.OS === 'ios' ? 0.5 : 0.55)

/** About how much memory a model takes once loaded: its weights, the 4096-token context and llama.cpp */
export const neededMb = (m: LocalModel): number => Math.round(m.sizeMb * 1.25 + 250)

/** The phone RAM (GB, rounded up) a model needs to run comfortably */
export const neededRamGb = (m: LocalModel): number => Math.ceil(neededMb(m) / ramShare() / 1024)

/** Whether a model fits this phone; null when that can't be known (no RAM figure, a custom model) */
export function fitsPhone(m: LocalModel): boolean | null {
  const ram = phoneRamMb()
  if (!ram || !m.sizeMb) return null
  return neededMb(m) <= ram * ramShare()
}

/** The best model for this phone: the smartest one that fits, or the smallest when none does */
export function bestModel(): LocalModel {
  const ram = phoneRamMb()
  if (!ram) return LOCAL_MODELS.find((m) => m.id === 'gemma-3-1b') as LocalModel
  const fitting = LOCAL_MODELS.filter((m) => fitsPhone(m))
  if (!fitting.length) return LOCAL_MODELS[0]
  return fitting.reduce((a, b) => (b.rank > a.rank ? b : a))
}

const dir = (): Directory => new Directory(Paths.document, 'models')

const fileName = (url: string): string => decodeURIComponent(url.split('?')[0].split('/').pop() || 'model.gguf').replace(/[^\w.-]/g, '_')

export function modelFile(url: string): File {
  return new File(dir(), fileName(url))
}

export function isDownloaded(url: string): boolean {
  try {
    const f = modelFile(url)
    return f.exists && (f.size ?? 0) > 1_000_000
  } catch {
    return false
  }
}

/** A custom .gguf link: shown in the list once added */
export function customModel(url: string): LocalModel {
  return { id: `custom:${url}`, name: fileName(url).replace(/\.gguf$/i, ''), sizeMb: 0, url, note: 'custom', rank: 0 }
}

export function findModel(id: string): LocalModel | null {
  if (id.startsWith('custom:')) return customModel(id.slice(7))
  return LOCAL_MODELS.find((m) => m.id === id) || null
}

let downloading: { url: string; abort: AbortController } | null = null

/** Downloads a model (once). onProgress gets 0..1 */
export async function downloadModel(m: LocalModel, onProgress: (p: number) => void): Promise<void> {
  const d = dir()
  if (!d.exists) d.create({ intermediates: true })
  const target = modelFile(m.url)
  const partial = new File(d, `${fileName(m.url)}.part`)
  try {
    if (partial.exists) partial.delete()
  } catch {}
  const abort = new AbortController()
  downloading = { url: m.url, abort }
  try {
    await File.downloadFileAsync(m.url, partial, {
      signal: abort.signal,
      onProgress: ({ bytesWritten, totalBytes }) => onProgress(totalBytes > 0 ? bytesWritten / totalBytes : 0)
    })
    if (target.exists) target.delete()
    partial.move(target)
  } finally {
    downloading = null
  }
}

export function cancelDownload(): void {
  downloading?.abort.abort()
}

export async function deleteModel(m: LocalModel): Promise<void> {
  if (loaded?.url === m.url) await unloadModel()
  const f = modelFile(m.url)
  if (f.exists) f.delete()
}

let loaded: { url: string; ctx: LlamaContext } | null = null
let loading: Promise<LlamaContext> | null = null

async function context(m: LocalModel): Promise<LlamaContext> {
  if (loaded?.url === m.url) return loaded.ctx
  if (loading) return loading
  loading = (async () => {
    await unloadModel()
    // Loaded only when first used: the native library stays out of the way otherwise
    const { initLlama } = await import('llama.rn')
    const file = modelFile(m.url)
    console.log(`[local] loading ${m.name} (${Math.round((file.size ?? 0) / 1e6)} MB) from ${file.uri}`)
    const started = Date.now()
    // iPhone: every layer on the GPU (Metal). llama.rn falls back to the CPU by itself on iPhones whose GPU
    // it can't use (older than the A14). Android stays on the CPU.
    const gpuLayers = Platform.OS === 'ios' ? 99 : 0
    const ctx = await initLlama({ model: modelFile(m.url).uri.replace(/^file:\/\//, ''), n_ctx: 4096, n_gpu_layers: gpuLayers, use_mlock: false })
    loaded = { url: m.url, ctx }
    console.log(`[local] ${m.name} loaded in ${((Date.now() - started) / 1000).toFixed(1)} s (gpu: ${ctx.gpu ? 'yes' : `no${ctx.reasonNoGPU ? `, ${ctx.reasonNoGPU}` : ''}`})`)
    return ctx
  })()
  try {
    return await loading
  } finally {
    loading = null
  }
}

export async function unloadModel(): Promise<void> {
  const ctx = loaded?.ctx
  loaded = null
  if (ctx) await ctx.release().catch(() => undefined)
}

const errText = (err: unknown): string => (err instanceof Error ? err.message : String(err)).replace(/\s+/g, ' ').trim().slice(0, 180)

/** Thrown when the model can't even be loaded (a broken download, not enough memory...) */
export class LocalLoadError extends Error {}

/** One request at a time: two completions on the same native context at once can take the app down */
let queue: Promise<unknown> = Promise.resolve()

/**
 * One answer from the local model. No JSON grammar here, even when the agent wants JSON: with some models
 * (Gemma among them) llama.cpp aborts the whole app when the grammar is finished and the model keeps
 * going. The prompt asks for JSON and the agent reads plain text answers too. A failed attempt is retried
 * with the plain built-in chat template.
 */
export function localChat(m: LocalModel, messages: ChatTurn[], _json: boolean): Promise<string> {
  const run = queue.then(() => localChatNow(m, messages))
  queue = run.catch(() => undefined)
  return run
}

async function localChatNow(m: LocalModel, messages: ChatTurn[]): Promise<string> {
  let ctx: LlamaContext
  try {
    ctx = await context(m)
  } catch (err) {
    console.warn('[local] load failed', err)
    throw new LocalLoadError(errText(err))
  }
  const base = { messages, n_predict: 320, temperature: 0.7, top_p: 0.9 }
  const attempts = [
    { ...base, jinja: true },
    { ...base, jinja: false }
  ]
  let last: unknown = null
  for (const params of attempts) {
    try {
      const res = await ctx.completion(params)
      const text = (res.content || res.text || '').trim()
      if (text) return text
      last = new Error('empty answer')
    } catch (err) {
      console.warn('[local] completion failed', err)
      last = err
    }
  }
  throw new Error(errText(last))
}

/** A short test from the model list: what she answers, or why she couldn't */
export async function testLocal(m: LocalModel): Promise<{ ok: boolean; text: string }> {
  try {
    const text = await localChat(m, [{ role: 'user', content: 'Say hi in five words or fewer.' }], false)
    return { ok: true, text: text.slice(0, 120) }
  } catch (err) {
    return { ok: false, text: errText(err) }
  }
}
