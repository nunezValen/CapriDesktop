export interface ElevenLabsVoice {
  id: string
  name: string
}

export interface ElevenLabsVoicesResult {
  success: boolean
  voices?: ElevenLabsVoice[]
  /** The key was refused, or it has no permission to list voices */
  denied?: boolean
  error?: string
}

export async function listElevenLabsVoices(apiKey: string): Promise<ElevenLabsVoicesResult> {
  const key = apiKey.trim()
  if (!key) return { success: false, error: 'Missing API key' }

  const voices = new Map<string, ElevenLabsVoice>()
  const seenTokens = new Set<string>()
  let token = ''
  try {
    do {
      seenTokens.add(token)
      const url = new URL('https://api.elevenlabs.io/v2/voices')
      url.searchParams.set('page_size', '100')
      url.searchParams.set('include_total_count', 'false')
      if (token) url.searchParams.set('next_page_token', token)

      const res = await fetch(url, { headers: { 'xi-api-key': key }, signal: AbortSignal.timeout(15000) })
      if (!res.ok) return { success: false, denied: res.status === 401 || res.status === 403, error: `HTTP ${res.status}` }

      const page = await res.json()
      for (const voice of page.voices) voices.set(voice.voice_id, { id: voice.voice_id, name: voice.name || voice.voice_id })
      token = page.has_more ? page.next_page_token || '' : ''
    } while (token && !seenTokens.has(token))
    return { success: true, voices: [...voices.values()] }
  } catch {
    // The original message can contain the key when it is not a valid header
    return { success: false, error: 'No valid answer from ElevenLabs' }
  }
}
