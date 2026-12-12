import nacl from 'tweetnacl'
import * as Crypto from 'expo-crypto'
import type { BoxFrame, LinkMessage } from './protocol'

// tweetnacl needs a secure random source, and React Native has no crypto.getRandomValues of its own
nacl.setPRNG((out: Uint8Array, n: number) => {
  for (let off = 0; off < n; off += 1024) {
    const chunk = Crypto.getRandomBytes(Math.min(1024, n - off))
    out.set(chunk, off)
  }
})

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
const B64_INDEX: Record<string, number> = Object.fromEntries([...B64].map((c, i) => [c, i]))

export function toBase64(bytes: Uint8Array): string {
  let out = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i]
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0
    const triple = (a << 16) | (b << 8) | c
    out += B64[(triple >> 18) & 63] + B64[(triple >> 12) & 63]
    out += i + 1 < bytes.length ? B64[(triple >> 6) & 63] : '='
    out += i + 2 < bytes.length ? B64[triple & 63] : '='
  }
  return out
}

export function fromBase64(text: string): Uint8Array {
  const clean = text.replace(/[^A-Za-z0-9+/]/g, '')
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4))
  let o = 0
  for (let i = 0; i < clean.length; i += 4) {
    const n =
      (B64_INDEX[clean[i]] << 18) |
      ((B64_INDEX[clean[i + 1]] ?? 0) << 12) |
      ((B64_INDEX[clean[i + 2]] ?? 0) << 6) |
      (B64_INDEX[clean[i + 3]] ?? 0)
    if (o < out.length) out[o++] = (n >> 16) & 255
    if (o < out.length) out[o++] = (n >> 8) & 255
    if (o < out.length) out[o++] = n & 255
  }
  return out
}

// UTF-8 by hand: TextEncoder/TextDecoder aren't on every Hermes build
function utf8Encode(text: string): Uint8Array {
  const out: number[] = []
  for (const ch of text) {
    const cp = ch.codePointAt(0) as number
    if (cp < 0x80) out.push(cp)
    else if (cp < 0x800) out.push(0xc0 | (cp >> 6), 0x80 | (cp & 63))
    else if (cp < 0x10000) out.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63))
    else out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63))
  }
  return Uint8Array.from(out)
}

function utf8Decode(bytes: Uint8Array): string {
  let out = ''
  for (let i = 0; i < bytes.length; ) {
    const b = bytes[i]
    let cp: number
    if (b < 0x80) {
      cp = b
      i += 1
    } else if (b >> 5 === 6) {
      cp = ((b & 31) << 6) | (bytes[i + 1] & 63)
      i += 2
    } else if (b >> 4 === 14) {
      cp = ((b & 15) << 12) | ((bytes[i + 1] & 63) << 6) | (bytes[i + 2] & 63)
      i += 3
    } else {
      cp = ((b & 7) << 18) | ((bytes[i + 1] & 63) << 12) | ((bytes[i + 2] & 63) << 6) | (bytes[i + 3] & 63)
      i += 4
    }
    out += String.fromCodePoint(cp)
  }
  return out
}

export interface KeyPair {
  publicKey: string
  secretKey: string
}

export function newKeyPair(): KeyPair {
  const kp = nacl.box.keyPair()
  return { publicKey: toBase64(kp.publicKey), secretKey: toBase64(kp.secretKey) }
}

/** A sealed channel to one peer: the shared key is computed once */
export class LinkCipher {
  private shared: Uint8Array

  constructor(peerPublicKey: string, mySecretKey: string) {
    this.shared = nacl.box.before(fromBase64(peerPublicKey), fromBase64(mySecretKey))
  }

  seal(msg: LinkMessage): BoxFrame {
    const nonce = nacl.randomBytes(nacl.box.nonceLength)
    const box = nacl.box.after(utf8Encode(JSON.stringify(msg)), nonce, this.shared)
    return { t: 'box', n: toBase64(nonce), b: toBase64(box) }
  }

  /** null when the frame wasn't sealed by the peer (or was tampered with) */
  open(frame: BoxFrame): LinkMessage | null {
    try {
      const plain = nacl.box.open.after(fromBase64(frame.b), fromBase64(frame.n), this.shared)
      return plain ? (JSON.parse(utf8Decode(plain)) as LinkMessage) : null
    } catch {
      return null
    }
  }
}
