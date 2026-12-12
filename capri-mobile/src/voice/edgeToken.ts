/**
 * The Sec-MS-GEC token Edge's read-aloud service asks for (v2: "<CS64 hex>-<SHA-256 hex>"), ported
 * line by line from the edge-tts Python package (edge_tts/drm.py) with BigInt, so the arithmetic is
 * the same as Python's unbounded ints. Checked against the Python output in tests.
 */

const MASK = 0xffffffffn
const WIN_EPOCH = 11644473600
export const TRUSTED_CLIENT_TOKEN = '6A5AA1D4EAFF4E9FB37E23D68491D6F4'

const B = (xs: number[]): bigint[] => xs.map((x) => BigInt(x))

const SHA256_INITIAL = B([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19])
const SHA256_STATE = B([0xfd9fbea2, 0x91243ce7, 0xbe499094, 0xcd2e1e0a, 0x6c006f49, 0x04bd35ab, 0xfeb0a7e4, 0x03effbd2])
const SHA256_SCHEDULE = B([
  0xeb24bf9e, 0x1558691f, 0xa0c09ee2, 0x0cfa32ba, 0xa622ee8c, 0xd1dd9491, 0xc0dd25a0, 0xf9e70ab6, 0xf0c31573, 0x7058ce4e, 0x7188e606, 0x00e5ab33,
  0xd258b060, 0x72766564
])
const ROUND = B([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
])
const SHA256_ADJUSTMENT = 0xc9dc06a7n
const BLOCK = [...ROUND.slice(0, 14), SHA256_ADJUSTMENT, ...ROUND.slice(15)]
const SIGMA0_ADJ = 0x059c0b80n
const SIGMA1_ADJ = 0x000b92c0n
const CS64_COEFFICIENTS: [bigint, bigint][] = [
  [0xe82e91b1n, 0xb32700d0n],
  [0x44de24c6n, 0x88dff51dn],
  [0x3beb65bcn, 0x29514038n],
  [0xc89c5933n, 0xb328cbdfn],
  [0x8d1ec211n, 0xd405b4d5n],
  [0x314ef5d5n, 0x26e55f3cn],
  [0xe92491b1n, 0x607801c6n],
  [0xf0a5b9d5n, 0x82b2c1fbn],
  [0x06064cf3n, 0xfa51a3dan],
  [0xda79fa60n, 0x207cc464n],
  [0xbed20560n, 0x3c3c74f3n],
  [0x89f9c9f8n, 0xd2d14b61n],
  [0x35fa38c6n, 0xbb04a2c1n],
  [0xcb49e3c6n, 0xc5626167n]
]
const CS64_FACTOR = 0x82893933n
const CS64_ADJ0 = 0xf2f90b1an
const CS64_ADJ1 = 0x0b1a0000n
const DUP = 0x100000001n

const rol16 = (v: bigint): bigint => {
  v &= MASK
  return ((v << 16n) | (v >> 16n)) & MASK
}
const sigma0 = (v: bigint): bigint => ((v >> 7n) ^ (v << 25n) ^ (v >> 18n) ^ (v << 14n) ^ (v >> 3n)) & MASK
const sigma1 = (v: bigint): bigint => ((v >> 17n) ^ (v << 15n) ^ (v >> 19n) ^ (v << 13n) ^ (v >> 10n)) & MASK

/** One SHA-256 round on the working registers, written plainly (same result as Python's unrolled loop) */
function rounds(state: bigint[], words: bigint[], firstRound = 0): bigint[] {
  let [a, b, c, d, e, f, g, h] = state
  const k = firstRound === 14 ? BLOCK : ROUND
  for (let i = firstRound; i < 64; i++) {
    const re = e * DUP
    const ra = a * DUP
    const t1 = h + ((re >> 6n) ^ (re >> 11n) ^ (re >> 25n)) + (g ^ (e & (f ^ g))) + k[i] + words[i]
    const t2 = ((ra >> 2n) ^ (ra >> 13n) ^ (ra >> 22n)) + ((a & b) | (c & (a | b)))
    h = g
    g = f
    f = e
    e = (d + t1) & MASK
    d = c
    c = b
    b = a
    a = (t1 + t2) & MASK
  }
  return [a, b, c, d, e, f, g, h]
}

function expand(words: bigint[], first = 16): void {
  for (let i = first; i < 64; i++) {
    const x = words[i - 2]
    const y = words[i - 15]
    const s1 = (x >> 17n) ^ (x << 15n) ^ (x >> 19n) ^ (x << 13n) ^ (x >> 10n)
    const s0 = (y >> 7n) ^ (y << 25n) ^ (y >> 18n) ^ (y << 14n) ^ (y >> 3n)
    words.push((s1 + words[i - 7] + s0 + words[i - 16]) & MASK)
  }
}

const beInt = (bytes: number[]): bigint => bytes.reduce((acc, b) => (acc << 8n) | BigInt(b), 0n)

function init(data: number[]): bigint[] {
  const words: bigint[] = [...Array(14).fill(0n), beInt(data.slice(0, 3))]
  words.push(beInt(data.slice(3, 7)))
  for (let i = 16; i < 30; i++) {
    let value = SHA256_SCHEDULE[i - 16]
    if (i - 2 >= 14) value += i === 16 ? sigma1(words[i - 2]) ^ SIGMA1_ADJ : sigma1(words[i - 2])
    if (i - 7 >= 14) value += words[i - 7]
    if (i - 15 >= 14) value += i === 29 ? sigma0(words[i - 15]) ^ SIGMA0_ADJ : sigma0(words[i - 15])
    words.push(value & MASK)
  }
  words.push((sigma1(words[28]) + words[23] + sigma0(words[15]) + words[14] + SHA256_ADJUSTMENT - ROUND[14]) & MASK)
  expand(words, 31)
  const working = rounds(SHA256_STATE, words, 14)
  return SHA256_INITIAL.map((x, i) => (x + working[i]) & MASK)
}

function sha256Digest(data: number[]): number[] {
  const length = 57 + data.length
  const padded = [...data.slice(7), 0x80]
  const zeros = (((55 - length) % 64) + 64) % 64
  for (let i = 0; i < zeros; i++) padded.push(0)
  const bits = BigInt(length * 8)
  for (let i = 7; i >= 0; i--) padded.push(Number((bits >> BigInt(i * 8)) & 0xffn))
  let state = init(data.slice(0, 7))
  for (let off = 0; off < padded.length; off += 64) {
    const words: bigint[] = []
    for (let j = 0; j < 16; j++) words.push(beInt(padded.slice(off + j * 4, off + j * 4 + 4)))
    expand(words)
    const working = rounds(state, words)
    state = state.map((x, i) => (x + working[i]) & MASK)
  }
  const out: number[] = []
  for (const w of state) for (let i = 3; i >= 0; i--) out.push(Number((w >> BigInt(i * 8)) & 0xffn))
  return out
}

function wordsLe4Even(data: number[]): bigint[] {
  const padded = [...data]
  while (padded.length % 4) padded.push(0)
  const words: bigint[] = []
  for (let i = 0; i < padded.length; i += 4) {
    words.push(BigInt(padded[i]) | (BigInt(padded[i + 1]) << 8n) | (BigInt(padded[i + 2]) << 16n) | (BigInt(padded[i + 3]) << 24n))
  }
  if (words.length % 2) words.push(0n)
  return words
}

function cs64(data: number[], digest: number[]): [bigint, bigint] {
  const le = (o: number): bigint => BigInt(digest[o]) | (BigInt(digest[o + 1]) << 8n) | (BigInt(digest[o + 2]) << 16n) | (BigInt(digest[o + 3]) << 24n)
  const keyA = le(0) | 1n
  const keyB = le(4) | 1n
  const factors = [(keyA * CS64_FACTOR) & MASK, (keyB * CS64_FACTOR) & MASK]
  const terms = CS64_COEFFICIENTS.map(([coef], i) => (coef * factors[i % 2]) & MASK)
  const offsets = CS64_COEFFICIENTS.map(([, off]) => off)
  wordsLe4Even([0, ...data]).forEach((word, i) => {
    let term = word * (i % 2 === 0 ? keyA : keyB)
    let offset = rol16(word) * (i % 2 === 0 ? 0xef0569fbn : 0xc31713dbn)
    if (i === 0) {
      term += CS64_ADJ0 * factors[0]
      offset += CS64_ADJ1
    }
    terms.push(term & MASK)
    offsets.push(offset & MASK)
  })
  let swapAcc = 0n
  let swapLast = 0n
  let state = 0n
  let acc = 0n
  for (let i = 0; i < terms.length; i += 2) {
    const x = terms[i]
    const y = terms[i + 1]
    let t = rol16((offsets[i] + x) & MASK)
    let q = (t * 0x76f50f34n) & MASK
    swapAcc += (rol16(q) * 0xc3efea97n + q) & MASK
    t = rol16((offsets[i + 1] + y) & MASK)
    q = (t * 0x1881ce3cn) & MASK
    swapLast = (rol16(q) * 0x35bd1ec9n + q) & MASK
    swapAcc = (swapAcc + swapLast) & MASK

    state = (state * keyA + x) & MASK
    state = (rol16(state) * 0xcf98b111n) & MASK
    state = (rol16(state) * 0x87085b9fn) & MASK
    state = (rol16(state) * 0x12ceb96dn) & MASK
    state = (rol16(state) * 0x257e1d83n) & MASK
    acc += state
    t = (state * keyB + y) & MASK
    t = (rol16(t) * 0xa27416f5n) & MASK
    t = (rol16(t) * 0xd38396ffn) & MASK
    state = (rol16((rol16(t) * 0x7c932b89n) & MASK) * 0xbfa49f69n) & MASK
    acc = (acc + state) & MASK
  }
  return [swapLast ^ state, swapAcc ^ acc]
}

const hex = (bytes: number[]): string => bytes.map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase()

/** v2 token for a unix time in seconds (now by default) */
export function secMsGec(unixSeconds = Date.now() / 1000): string {
  let ticks = unixSeconds + WIN_EPOCH
  ticks -= ticks % 300
  // Python: f"{ticks * 1e9 / 100:.0f}" — exact in BigInt since ticks is a whole number of seconds
  const str = (BigInt(Math.round(ticks)) * 10000000n).toString() + TRUSTED_CLIENT_TOKEN
  const data = Array.from(str, (ch) => ch.charCodeAt(0))
  const digest = sha256Digest(data)
  const [w0, w1] = cs64(data, digest)
  const le32 = (w: bigint): number[] => [0, 1, 2, 3].map((i) => Number((w >> BigInt(i * 8)) & 0xffn))
  return `${hex([...le32(w0), ...le32(w1)])}-${hex(digest)}`
}
