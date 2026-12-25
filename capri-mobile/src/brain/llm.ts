import { link } from '../link/client'
import type { ChatTurn } from '../link/protocol'
import { cloudKeyNow, settingsNow } from '../store/settings'
import { findModel, isDownloaded, localChat, LocalLoadError, type LocalModel } from './local'

/** The same cloud providers Capri Desktop offers (LlmProviderForm), all OpenAI-compatible */
export const CLOUD_PRESETS: { id: string; label: string; baseUrl: string }[] = [
  { id: 'openai', label: 'OpenAI', baseUrl: 'https://api.openai.com/v1' },
  { id: 'anthropic', label: 'Anthropic', baseUrl: 'https://api.anthropic.com/v1' },
  { id: 'google', label: 'Google Gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai' },
  { id: 'openrouter', label: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1' },
  { id: 'groq', label: 'Groq', baseUrl: 'https://api.groq.com/openai/v1' },
  { id: 'mistral', label: 'Mistral', baseUrl: 'https://api.mistral.ai/v1' },
  { id: 'deepseek', label: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1' },
  { id: 'xai', label: 'xAI', baseUrl: 'https://api.x.ai/v1' },
  { id: 'together', label: 'Together AI', baseUrl: 'https://api.together.xyz/v1' },
  { id: 'custom', label: 'Custom / Ollama', baseUrl: '' }
]

export type BrainError = 'no-brain' | 'pc-offline' | 'auth' | 'quota' | 'model' | 'network' | 'local' | 'local-load' | 'other'

export class BrainFailure extends Error {
  constructor(public code: BrainError, detail?: string) {
    super(detail || code)
  }
}

const normalizeBase = (url: string): string => url.trim().replace(/\/+$/, '').replace(/\/chat\/completions$/, '')

function headers(key: string): Record<string, string> {
  const h: Record<string, string> = { 'Content-Type': 'application/json' }
  if (key) h.Authorization = `Bearer ${key}`
  return h
}

function errorFor(status: number): BrainError {
  if (status === 401 || status === 403) return 'auth'
  if (status === 402 || status === 429) return 'quota'
  if (status === 404 || status === 400) return 'model'
  return 'other'
}

async function cloudChat(messages: ChatTurn[], json: boolean): Promise<string> {
  const { cloud } = settingsNow()
  const key = await cloudKeyNow()
  const base = normalizeBase(cloud.baseUrl)
  if (!base || !cloud.model) throw new BrainFailure('no-brain')
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 60000)
  try {
    const res = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: headers(key),
      signal: controller.signal,
      body: JSON.stringify({
        model: cloud.model,
        messages,
        temperature: 0.8,
        max_tokens: 600,
        ...(json ? { response_format: { type: 'json_object' } } : {})
      })
    })
    if (!res.ok) {
      console.warn(`[brain] ${base} answered ${res.status} for model ${cloud.model}`, (await res.clone().text().catch(() => '')).slice(0, 300))
      // Some providers don't take response_format: once more without it
      if (json && res.status === 400) return cloudChat(messages, false)
      throw new BrainFailure(errorFor(res.status), `${res.status}`)
    }
    const data = (await res.json()) as { choices?: { message?: { content?: unknown } }[] }
    const content = data.choices?.[0]?.message?.content
    if (typeof content === 'string') return content
    if (Array.isArray(content)) return content.map((p: { text?: string }) => p?.text || '').join('')
    return ''
  } catch (err) {
    if (err instanceof BrainFailure) throw err
    throw new BrainFailure('network', String(err))
  } finally {
    clearTimeout(timer)
  }
}

/** Which brain answers right now: the paired PC when it's reachable, else the cloud key, else none */
function localReady(): LocalModel | null {
  const m = findModel(settingsNow().local.model)
  return m && isDownloaded(m.url) ? m : null
}

/**
 * Which brain answers now: the one chosen, and when it's the PC's and the PC is off, whatever else is
 * ready on the phone (the local model first: it needs no internet)
 */
export function activeBrain(): 'pc' | 'cloud' | 'local' | 'none' {
  const s = settingsNow()
  const cloudReady = !!s.cloud.model && !!normalizeBase(s.cloud.baseUrl)
  const local = !!localReady()
  if (s.brain === 'local' && local) return 'local'
  // Chosen but not on the phone (deleted, or the download didn't finish): no silent jump to a cloud model
  if (s.brain === 'local' && !(link.isPaired() && link.getState() === 'online')) return 'none'
  if (s.brain === 'cloud' && cloudReady) return 'cloud'
  if (s.brain === 'pc' && link.isPaired()) return link.getState() === 'online' ? 'pc' : local ? 'local' : cloudReady ? 'cloud' : 'pc'
  if (link.isPaired() && link.getState() === 'online') return 'pc'
  return local ? 'local' : cloudReady ? 'cloud' : link.isPaired() ? 'pc' : 'none'
}

export async function complete(messages: ChatTurn[], json = false): Promise<string> {
  const brain = activeBrain()
  console.log(`[brain] asking ${brain} (chosen: ${settingsNow().brain}${json ? ', json' : ''})`)
  if (brain === 'none') throw new BrainFailure('no-brain')
  if (brain === 'pc') {
    if (link.getState() !== 'online') {
      await link.connect()
      if (link.getState() !== 'online') throw new BrainFailure('pc-offline')
    }
    try {
      return await link.chat(messages, json)
    } catch (err) {
      throw new BrainFailure('pc-offline', String(err))
    }
  }
  if (brain === 'local') {
    const m = localReady()
    if (!m) throw new BrainFailure('no-brain')
    try {
      return await localChat(m, messages, json)
    } catch (err) {
      // Her own brain on the phone: say what really went wrong, not a cloud provider's message
      throw new BrainFailure(err instanceof LocalLoadError ? 'local-load' : 'local', err instanceof Error ? err.message : String(err))
    }
  }
  return cloudChat(messages, json)
}

export async function listCloudModels(baseUrl: string, key: string): Promise<string[]> {
  const base = normalizeBase(baseUrl)
  if (!base) return []
  const res = await fetch(`${base}/models`, { headers: headers(key) })
  if (!res.ok) throw new BrainFailure(errorFor(res.status))
  const data = (await res.json()) as { data?: { id?: string }[]; models?: { name?: string }[] }
  const ids = (data.data || []).map((m) => m.id || '').concat((data.models || []).map((m) => m.name || ''))
  return [...new Set(ids.filter(Boolean))].sort()
}

export async function testCloud(baseUrl: string, model: string, key: string): Promise<BrainError | null> {
  const base = normalizeBase(baseUrl)
  try {
    const res = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: headers(key),
      body: JSON.stringify({ model, messages: [{ role: 'user', content: 'ping' }], max_tokens: 5 })
    })
    return res.ok ? null : errorFor(res.status)
  } catch {
    return 'network'
  }
}
