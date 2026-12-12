import * as SecureStore from '../lib/secureStore'
import * as Crypto from 'expo-crypto'
import * as Device from 'expo-device'
import { Platform } from 'react-native'
import { LinkCipher, newKeyPair, type KeyPair } from './crypto'
import {
  LINK_PATH,
  LINK_VERSION,
  type ChatTurn,
  type Frame,
  type HelloFrame,
  type LinkErrorCode,
  type PairInvite,
  type PcMessage,
  type PhoneMessage,
  type PowerAction,
  type Presence
} from './protocol'

/** What the phone remembers about the PC it's paired with */
export interface Pairing {
  hosts: string[]
  port: number
  pcKey: string
  pcName: string
  pairedAt: number
}

export type LinkState = 'unpaired' | 'connecting' | 'online' | 'offline'

export class LinkError extends Error {
  constructor(
    public code: LinkErrorCode | 'timeout' | 'offline' | 'unreachable' | 'wrong-pc',
    detail?: string
  ) {
    super(detail || code)
  }
}

const KEYS_ITEM = 'capri.link.keys'
const PAIRING_ITEM = 'capri.link.pairing'
const DEVICE_ID_ITEM = 'capri.link.deviceId'
const CONNECT_TIMEOUT_MS = 3500
const CHAT_TIMEOUT_MS = 120000
/** A task on the PC can take a while (an app opening, a song being found) */
const TASK_TIMEOUT_MS = 180000

type Listener = (state: LinkState) => void
type TaskListener = (msg: Extract<PcMessage, { type: 'task.started' | 'task.progress' }>) => void

interface Pending {
  resolve: (msg: PcMessage) => void
  reject: (err: LinkError) => void
  timer: ReturnType<typeof setTimeout>
}

class LinkClient {
  private ws: WebSocket | null = null
  private cipher: LinkCipher | null = null
  private keys: KeyPair | null = null
  private deviceId = ''
  private pairing: Pairing | null = null
  private state: LinkState = 'unpaired'
  private listeners = new Set<Listener>()
  private taskListeners = new Set<TaskListener>()
  private frameListeners = new Set<(f: { data: string; width: number; height: number }) => void>()
  private presenceListeners = new Set<(where: Presence) => void>()
  private welcomeListeners = new Set<(w: Extract<PcMessage, { type: 'welcome' }>) => void>()
  private pending = new Map<string, Pending>()
  private retryTimer: ReturnType<typeof setTimeout> | null = null
  private retryDelay = 2000
  private wantOnline = false
  private connecting: Promise<void> | null = null
  /** The host that worked last: tried first next time */
  private goodHost: string | null = null
  pcName = ''
  userName = ''

  async init(): Promise<void> {
    const [keys, pairing, id] = await Promise.all([
      SecureStore.getItemAsync(KEYS_ITEM),
      SecureStore.getItemAsync(PAIRING_ITEM),
      SecureStore.getItemAsync(DEVICE_ID_ITEM)
    ])
    this.keys = keys ? (JSON.parse(keys) as KeyPair) : newKeyPair()
    if (!keys) await SecureStore.setItemAsync(KEYS_ITEM, JSON.stringify(this.keys))
    this.deviceId = id || Crypto.randomUUID()
    if (!id) await SecureStore.setItemAsync(DEVICE_ID_ITEM, this.deviceId)
    this.pairing = pairing ? (JSON.parse(pairing) as Pairing) : null
    this.pcName = this.pairing?.pcName || ''
    this.setState(this.pairing ? 'offline' : 'unpaired')
  }

  getState(): LinkState {
    return this.state
  }

  isPaired(): boolean {
    return !!this.pairing
  }

  getPairing(): Pairing | null {
    return this.pairing
  }

  onState(fn: Listener): () => void {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  onTask(fn: TaskListener): () => void {
    this.taskListeners.add(fn)
    return () => this.taskListeners.delete(fn)
  }

  private setState(next: LinkState): void {
    if (next === this.state) return
    console.log(`[link] ${this.state} -> ${next}${this.goodHost ? ` (${this.pcName || 'PC'})` : ''}`)
    this.state = next
    this.listeners.forEach((fn) => fn(next))
  }

  /** Pairs with the PC from the QR it shows (or the code typed by hand) */
  async pair(invite: PairInvite, viaQr: boolean): Promise<string> {
    this.disconnect()
    const deviceName = Device.deviceName || Device.modelName || (Platform.OS === 'ios' ? 'iPhone' : 'Android')
    const hosts = this.orderHosts(invite.hosts)
    let lastErr: LinkError = new LinkError('unreachable')
    for (const host of hosts) {
      try {
        const { ws, cipher, pcHello } = await this.open(host, invite.port, viaQr ? invite.key : null)
        const reply = await this.firstMessage(ws, cipher, { type: 'pair', code: invite.code, deviceName, platform: Platform.OS })
        if (reply.type === 'error') {
          ws.close()
          throw new LinkError(reply.code, reply.detail)
        }
        if (reply.type !== 'paired') {
          ws.close()
          throw new LinkError('bad-message')
        }
        this.pairing = { hosts: invite.hosts, port: invite.port, pcKey: pcHello.pub, pcName: reply.pcName || invite.name, pairedAt: Date.now() }
        this.pcName = this.pairing.pcName
        this.goodHost = host
        await SecureStore.setItemAsync(PAIRING_ITEM, JSON.stringify(this.pairing))
        this.adopt(ws, cipher)
        this.wantOnline = true
        return this.pcName
      } catch (err) {
        lastErr = err instanceof LinkError ? err : new LinkError('unreachable', String(err))
        console.warn(`[link] pairing through ${host} failed: ${lastErr.code}`, lastErr.message)
        // A wrong code or an expired one won't get better on another address
        if (['bad-code', 'code-expired', 'too-many-tries', 'wrong-pc'].includes(lastErr.code)) throw lastErr
      }
    }
    throw lastErr
  }

  async unpair(): Promise<void> {
    if (this.cipher && this.ws && this.state === 'online') {
      try {
        this.sendRaw({ type: 'unpair' })
      } catch {}
    }
    this.wantOnline = false
    this.disconnect()
    this.pairing = null
    this.pcName = ''
    await SecureStore.deleteItemAsync(PAIRING_ITEM)
    this.setState('unpaired')
  }

  /** Keep a connection to the PC while the app is in use */
  start(): void {
    this.wantOnline = true
    void this.connect()
  }

  /** The app went to the background: let the connection go */
  stop(): void {
    this.wantOnline = false
    this.disconnect()
  }

  async connect(): Promise<void> {
    if (!this.pairing || this.state === 'online') return
    if (this.connecting) return this.connecting
    this.connecting = this.doConnect().finally(() => {
      this.connecting = null
    })
    return this.connecting
  }

  private async doConnect(): Promise<void> {
    const pairing = this.pairing
    if (!pairing) return
    this.setState('connecting')
    for (const host of this.orderHosts(pairing.hosts)) {
      try {
        const { ws, cipher } = await this.open(host, pairing.port, pairing.pcKey)
        const reply = await this.firstMessage(ws, cipher, { type: 'ping' })
        if (reply.type === 'error') {
          ws.close()
          if (reply.code === 'not-paired') {
            // The PC forgot this phone (unpaired from its settings)
            await this.unpair()
            return
          }
          continue
        }
        if (reply.type === 'welcome') {
          this.pcName = reply.pcName || pairing.pcName
          this.userName = reply.userName || ''
        }
        this.goodHost = host
        this.adopt(ws, cipher)
        // Only now: whatever the listeners send back (where she is) needs the link in place
        if (reply.type === 'welcome') this.welcomeListeners.forEach((fn) => fn(reply))
        return
      } catch {
        // next address
      }
    }
    this.setState('offline')
    this.scheduleRetry()
  }

  private orderHosts(hosts: string[]): string[] {
    return this.goodHost && hosts.includes(this.goodHost) ? [this.goodHost, ...hosts.filter((h) => h !== this.goodHost)] : hosts
  }

  private scheduleRetry(): void {
    if (!this.wantOnline || !this.pairing || this.retryTimer) return
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null
      void this.connect()
    }, this.retryDelay)
    this.retryDelay = Math.min(this.retryDelay * 2, 30000)
  }

  private disconnect(): void {
    if (this.retryTimer) clearTimeout(this.retryTimer)
    this.retryTimer = null
    const ws = this.ws
    this.ws = null
    this.cipher = null
    if (ws) {
      ws.onclose = null
      ws.onmessage = null
      try {
        ws.close()
      } catch {}
    }
    this.failAll(new LinkError('offline'))
    if (this.pairing) this.setState('offline')
  }

  private failAll(err: LinkError): void {
    for (const [id, p] of this.pending) {
      clearTimeout(p.timer)
      p.reject(err)
      this.pending.delete(id)
    }
  }

  /** Opens the socket and does the clear hello. `expectKey`: the PC key from the QR or the pairing */
  private open(host: string, port: number, expectKey: string | null): Promise<{ ws: WebSocket; cipher: LinkCipher; pcHello: HelloFrame }> {
    const keys = this.keys as KeyPair
    const url = `ws://${host.includes(':') ? `[${host}]` : host}:${port}${LINK_PATH}`
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url)
      const timer = setTimeout(() => {
        try {
          ws.close()
        } catch {}
        reject(new LinkError('unreachable'))
      }, CONNECT_TIMEOUT_MS)
      ws.onopen = () => {
        const hello: HelloFrame = { t: 'hello', v: LINK_VERSION, pub: keys.publicKey, id: this.deviceId }
        ws.send(JSON.stringify(hello))
      }
      ws.onerror = () => {
        clearTimeout(timer)
        reject(new LinkError('unreachable'))
      }
      ws.onmessage = (ev) => {
        clearTimeout(timer)
        ws.onmessage = null
        let frame: Frame
        try {
          frame = JSON.parse(String(ev.data)) as Frame
        } catch {
          ws.close()
          return reject(new LinkError('bad-message'))
        }
        if (frame.t !== 'hello') {
          ws.close()
          return reject(new LinkError('bad-message'))
        }
        if (frame.v !== LINK_VERSION) {
          ws.close()
          return reject(new LinkError('version'))
        }
        // Someone else answering at that address (or another PC): never talk to it
        if (expectKey && frame.pub !== expectKey) {
          ws.close()
          return reject(new LinkError('wrong-pc'))
        }
        resolve({ ws, cipher: new LinkCipher(frame.pub, keys.secretKey), pcHello: frame })
      }
    })
  }

  /** Sends the first sealed message and waits for the answer to it */
  private firstMessage(ws: WebSocket, cipher: LinkCipher, msg: PhoneMessage): Promise<PcMessage> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new LinkError('timeout')), CONNECT_TIMEOUT_MS * 2)
      ws.onmessage = (ev) => {
        clearTimeout(timer)
        ws.onmessage = null
        try {
          const frame = JSON.parse(String(ev.data)) as Frame
          const opened = frame.t === 'box' ? cipher.open(frame) : null
          if (!opened) return reject(new LinkError('bad-message'))
          resolve(opened as PcMessage)
        } catch {
          reject(new LinkError('bad-message'))
        }
      }
      ws.onclose = () => {
        clearTimeout(timer)
        reject(new LinkError('unreachable'))
      }
      ws.send(JSON.stringify(cipher.seal(msg)))
    })
  }

  /** The socket passed the handshake: it's now the live link */
  private adopt(ws: WebSocket, cipher: LinkCipher): void {
    this.ws = ws
    this.cipher = cipher
    this.retryDelay = 2000
    ws.onmessage = (ev) => this.onFrame(String(ev.data))
    ws.onclose = () => {
      if (this.ws !== ws) return
      this.ws = null
      this.cipher = null
      this.failAll(new LinkError('offline'))
      this.setState(this.pairing ? 'offline' : 'unpaired')
      this.scheduleRetry()
    }
    ws.onerror = () => {}
    this.setState('online')
  }

  private onFrame(data: string): void {
    let frame: Frame
    try {
      frame = JSON.parse(data) as Frame
    } catch {
      return
    }
    if (frame.t !== 'box' || !this.cipher) return
    const msg = this.cipher.open(frame) as PcMessage | null
    if (!msg) return
    if (msg.type === 'task.started' || msg.type === 'task.progress') {
      this.taskListeners.forEach((fn) => fn(msg))
      return
    }
    if (msg.type === 'screen.frame') {
      this.frameListeners.forEach((fn) => fn(msg))
      return
    }
    if (msg.type === 'presence') {
      this.presenceListeners.forEach((fn) => fn(msg.where))
      return
    }
    const id = 'id' in msg ? msg.id : undefined
    if (id && this.pending.has(id)) {
      const p = this.pending.get(id) as Pending
      this.pending.delete(id)
      clearTimeout(p.timer)
      if (msg.type === 'error') p.reject(new LinkError(msg.code, msg.detail))
      else p.resolve(msg)
    }
  }

  private sendRaw(msg: PhoneMessage): void {
    if (!this.ws || !this.cipher) throw new LinkError('offline')
    this.ws.send(JSON.stringify(this.cipher.seal(msg)))
  }

  private request(msg: PhoneMessage & { id: string }, timeoutMs: number): Promise<PcMessage> {
    return new Promise((resolve, reject) => {
      if (!this.ws || !this.cipher) return reject(new LinkError('offline'))
      const timer = setTimeout(() => {
        this.pending.delete(msg.id)
        reject(new LinkError('timeout'))
      }, timeoutMs)
      this.pending.set(msg.id, { resolve, reject, timer })
      try {
        this.sendRaw(msg)
      } catch (err) {
        console.warn(`[link] couldn't send ${msg.type}`, err)
        clearTimeout(timer)
        this.pending.delete(msg.id)
        reject(err instanceof LinkError ? err : new LinkError('offline'))
      }
    })
  }

  /** A completion on the PC's brain */
  async chat(messages: ChatTurn[], json = false): Promise<string> {
    const reply = await this.request({ type: 'chat', id: Crypto.randomUUID(), messages, json }, CHAT_TIMEOUT_MS)
    if (reply.type !== 'chat.reply') throw new LinkError('bad-message')
    return reply.text
  }

  /** A line in her real voice, made by Capri Desktop's voice engine */
  async speak(text: string, lang?: string): Promise<{ data: string; mime: string }> {
    const reply = await this.request({ type: 'speak', id: Crypto.randomUUID(), text, lang }, 30000)
    if (reply.type !== 'speak.audio') throw new LinkError('bad-message')
    return { data: reply.data, mime: reply.mime }
  }

  /** For Capri Desktop's own agent (its commands, or a chat answer), without her moving */
  async ask(text: string, lang: string): Promise<{ text: string; acted: boolean }> {
    const reply = await this.request({ type: 'ask', id: Crypto.randomUUID(), text, lang }, TASK_TIMEOUT_MS)
    if (reply.type !== 'ask.reply') throw new LinkError('bad-message')
    return { text: reply.text, acted: reply.acted }
  }

  /** Turn the PC off, restart it, put it to sleep, lock it, or cancel a pending shutdown */
  async power(action: PowerAction, lang?: string): Promise<number> {
    const reply = await this.request({ type: 'power', id: Crypto.randomUUID(), action, lang }, 15000)
    if (reply.type !== 'power.ok') throw new LinkError('bad-message')
    return reply.delay
  }

  /** A file from the PC, found there by its name (base64) */
  async getFile(query: string): Promise<{ name: string; mime: string; size: number; data: string }> {
    const reply = await this.request({ type: 'file.get', id: Crypto.randomUUID(), query }, 90000)
    if (reply.type !== 'file.data') throw new LinkError('bad-message')
    return { name: reply.name, mime: reply.mime, size: reply.size, data: reply.data }
  }

  /** A screenshot of the PC (base64 JPEG) */
  async screenshot(): Promise<{ data: string; width: number; height: number }> {
    const reply = await this.request({ type: 'screenshot', id: Crypto.randomUUID() }, 20000)
    if (reply.type !== 'screenshot.image') throw new LinkError('bad-message')
    return { data: reply.data, width: reply.width, height: reply.height }
  }

  /** Live view of the PC: frames arrive through onFrame until stopScreen */
  startScreen(fps = 2): void {
    this.sendRaw({ type: 'screen.start', fps })
  }

  /** The last frame was shown: the PC may send the next one */
  ackScreen(): void {
    try {
      this.sendRaw({ type: 'screen.ack' })
    } catch {}
  }

  stopScreen(): void {
    try {
      this.sendRaw({ type: 'screen.stop' })
    } catch {}
  }

  onScreenFrame(fn: (f: { data: string; width: number; height: number }) => void): () => void {
    this.frameListeners.add(fn)
    return () => this.frameListeners.delete(fn)
  }

  /** Tells the PC where Capri is now (she lives in one place at a time) */
  setPresence(where: Presence, lang?: string): void {
    this.sendRaw({ type: 'presence', where, lang })
  }

  onPresence(fn: (where: Presence) => void): () => void {
    this.presenceListeners.add(fn)
    return () => this.presenceListeners.delete(fn)
  }

  /** Every connection: the PC's welcome (its voice settings, where she is) */
  onWelcome(fn: (w: Extract<PcMessage, { type: 'welcome' }>) => void): () => void {
    this.welcomeListeners.add(fn)
    return () => this.welcomeListeners.delete(fn)
  }

  /** Capri goes to the PC, does it there, and comes back with what happened */
  async task(text: string, lang: string): Promise<{ ok: boolean; text: string }> {
    const reply = await this.request({ type: 'task', id: Crypto.randomUUID(), text, lang }, TASK_TIMEOUT_MS)
    if (reply.type !== 'task.done') throw new LinkError('bad-message')
    return { ok: reply.ok, text: reply.text }
  }
}

export const link = new LinkClient()
