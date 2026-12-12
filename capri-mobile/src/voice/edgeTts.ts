/**
 * Edge's read-aloud voices (the ones Capri Desktop uses with edge-tts), straight from the phone: same
 * endpoint, headers and messages as the Python package. Returns the MP3 bytes of the line.
 */
import { secMsGec, TRUSTED_CLIENT_TOKEN } from './edgeToken'

const CHROMIUM_FULL_VERSION = '143.0.3650.75'
const CHROMIUM_MAJOR = CHROMIUM_FULL_VERSION.split('.')[0]
const WSS = `wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1?TrustedClientToken=${TRUSTED_CLIENT_TOKEN}`

export interface EdgeVoice {
  voice: string
  pitch?: string
  rate?: string
  volume?: string
}

type WsCtor = new (url: string, protocols?: string | string[], options?: { headers: Record<string, string> }) => WebSocket

const hex = (n: number): string => Array.from({ length: n }, () => Math.floor(Math.random() * 16).toString(16)).join('')
const uuid = (): string => hex(32)

function escapeXml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;')
}

/** "es-AR-ElenaNeural" -> the long name the service expects */
function longVoiceName(voice: string): string {
  const m = voice.match(/^([a-z]{2,}-[A-Z]{2,})-(.+Neural)$/)
  if (!m) return voice
  return `Microsoft Server Speech Text to Speech Voice (${m[1]}, ${m[2]})`
}

const timestamp = (): string => new Date().toUTCString().replace('GMT', 'GMT+0000 (Coordinated Universal Time)')

export function edgeHeaders(): Record<string, string> {
  return {
    Pragma: 'no-cache',
    'Cache-Control': 'no-cache',
    Origin: 'chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold',
    'User-Agent': `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${CHROMIUM_MAJOR}.0.0.0 Safari/537.36 Edg/${CHROMIUM_MAJOR}.0.0.0`,
    'Accept-Encoding': 'gzip, deflate, br, zstd',
    'Accept-Language': 'en-US,en;q=0.9',
    Cookie: `muid=${hex(32).toUpperCase()};`
  }
}

/** Splits a binary frame: 2-byte big-endian header length, the header text, then the audio */
function splitFrame(buf: Uint8Array): { header: string; body: Uint8Array } {
  const len = (buf[0] << 8) | buf[1]
  let header = ''
  for (let i = 2; i < 2 + len && i < buf.length; i++) header += String.fromCharCode(buf[i])
  return { header, body: buf.subarray(2 + len) }
}

export function edgeSynthesize(text: string, v: EdgeVoice, Ws: WsCtor = WebSocket as unknown as WsCtor, timeoutMs = 20000): Promise<Uint8Array> {
  const url = `${WSS}&ConnectionId=${uuid()}&Sec-MS-GEC=${secMsGec()}&Sec-MS-GEC-Version=2-${CHROMIUM_FULL_VERSION}`
  return new Promise((resolve, reject) => {
    const ws = new Ws(url, undefined, { headers: edgeHeaders() })
    ws.binaryType = 'arraybuffer'
    const chunks: Uint8Array[] = []
    let done = false
    const finish = (err?: Error): void => {
      if (done) return
      done = true
      clearTimeout(timer)
      try {
        ws.close()
      } catch {}
      if (err) return reject(err)
      const total = chunks.reduce((n, c) => n + c.length, 0)
      if (!total) return reject(new Error('edge: no audio'))
      const out = new Uint8Array(total)
      let off = 0
      for (const c of chunks) {
        out.set(c, off)
        off += c.length
      }
      resolve(out)
    }
    const timer = setTimeout(() => finish(new Error('edge: timeout')), timeoutMs)
    ws.onopen = () => {
      ws.send(
        `X-Timestamp:${timestamp()}\r\nContent-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n` +
          '{"context":{"synthesis":{"audio":{"metadataoptions":{"sentenceBoundaryEnabled":"false","wordBoundaryEnabled":"false"},"outputFormat":"audio-24khz-48kbitrate-mono-mp3"}}}}\r\n'
      )
      const ssml =
        `<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='en-US'><voice name='${longVoiceName(v.voice)}'>` +
        `<prosody pitch='${v.pitch || '+0Hz'}' rate='${v.rate || '+0%'}' volume='${v.volume || '+0%'}'>${escapeXml(text)}</prosody></voice></speak>`
      ws.send(`X-RequestId:${uuid()}\r\nContent-Type:application/ssml+xml\r\nX-Timestamp:${timestamp()}Z\r\nPath:ssml\r\n\r\n${ssml}`)
    }
    ws.onmessage = (ev: MessageEvent) => {
      const data = ev.data as unknown
      if (typeof data === 'string') {
        if (data.includes('Path:turn.end')) finish()
        return
      }
      const buf = data instanceof ArrayBuffer ? new Uint8Array(data) : new Uint8Array(data as ArrayBufferLike)
      if (buf.length < 2) return
      const { header, body } = splitFrame(buf)
      if (header.includes('Path:audio') && body.length) chunks.push(body.slice())
    }
    ws.onerror = () => finish(new Error('edge: connection failed'))
    ws.onclose = () => finish(chunks.length ? undefined : new Error('edge: closed'))
  })
}
