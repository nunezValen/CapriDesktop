/**
 * What happened inside the app, for Settings > Logs: everything written to the console, JS errors and
 * unhandled promise rejections, kept in memory (last 1000 lines) and saved so the lines from before a
 * crash or a restart are still there. Keys and tokens are masked, since people share these logs.
 * Imported first in index.ts, so it catches what the rest of the app logs while it loads.
 */
import AsyncStorage from '@react-native-async-storage/async-storage'

export type LogLevel = 'debug' | 'info' | 'warn' | 'error'

export interface LogLine {
  t: number
  level: LogLevel
  text: string
  /** From the previous run of the app */
  old?: boolean
}

const KEY = 'capri.logs'
const MAX = 1000
const SAVED = 400
const MAX_TEXT = 2000

let lines: LogLine[] = []
let dirty = false
const listeners = new Set<() => void>()

/** Keys, tokens and passwords never reach the log */
export function redact(text: string): string {
  return text
    .replace(/\b(sk|pk|rk)-[A-Za-z0-9_-]{8,}/g, '$1-***')
    .replace(/\bAIza[0-9A-Za-z_-]{20,}/g, 'AIza***')
    .replace(/\b(gsk|xai|hf)_[A-Za-z0-9]{8,}/g, '$1_***')
    .replace(/(Bearer\s+)[A-Za-z0-9._~+/=-]{8,}/gi, '$1***')
    .replace(/((?:api[_-]?key|token|secret|password|authorization|key)["']?\s*[:=]\s*["']?)[^\s"',}&]{6,}/gi, '$1***')
}

function show(value: unknown): string {
  if (typeof value === 'string') return value
  if (value instanceof Error) return `${value.name}: ${value.message}${value.stack ? `\n${value.stack.split('\n').slice(1, 6).join('\n')}` : ''}`
  try {
    return JSON.stringify(value, (_k, v) => (typeof v === 'string' && v.length > 300 ? `${v.slice(0, 300)}…(${v.length})` : v))
  } catch {
    return String(value)
  }
}

export function addLog(level: LogLevel, args: unknown[]): void {
  let text = redact(args.map(show).join(' '))
  if (text.length > MAX_TEXT) text = `${text.slice(0, MAX_TEXT)}…`
  lines.push({ t: Date.now(), level, text })
  if (lines.length > MAX) lines = lines.slice(-MAX)
  dirty = true
  listeners.forEach((l) => l())
}

export function getLogs(): LogLine[] {
  return lines
}

export function onLogs(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function clearLogs(): void {
  lines = []
  dirty = true
  listeners.forEach((l) => l())
}

/** The log as plain text, oldest first, for sharing */
export function logsText(header: string): string {
  const pad = (n: number, w = 2): string => String(n).padStart(w, '0')
  const stamp = (t: number): string => {
    const d = new Date(t)
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`
  }
  return `${header}\n\n${lines.map((l) => `${stamp(l.t)} ${l.level.toUpperCase().padEnd(5)}${l.old ? ' (before restart)' : ''} ${l.text}`).join('\n')}\n`
}

let installed = false

function install(): void {
  if (installed) return
  installed = true
  const original = { log: console.log, info: console.info, warn: console.warn, error: console.error, debug: console.debug }
  const wrap =
    (level: LogLevel, fn: (...a: unknown[]) => void) =>
    (...args: unknown[]): void => {
      try {
        addLog(level, args)
      } catch {}
      fn.apply(console, args)
    }
  console.log = wrap('info', original.log)
  console.info = wrap('info', original.info)
  console.debug = wrap('debug', original.debug)
  console.warn = wrap('warn', original.warn)
  console.error = wrap('error', original.error)

  // Errors nobody caught, including the one that closes the app
  const g = globalThis as unknown as {
    ErrorUtils?: { getGlobalHandler: () => (e: unknown, fatal?: boolean) => void; setGlobalHandler: (h: (e: unknown, fatal?: boolean) => void) => void }
    HermesInternal?: { enablePromiseRejectionTracker?: (o: { allRejections: boolean; onUnhandled: (id: number, e: unknown) => void }) => void }
  }
  const previous = g.ErrorUtils?.getGlobalHandler()
  g.ErrorUtils?.setGlobalHandler((e, fatal) => {
    addLog('error', [fatal ? '[crash]' : '[error]', e])
    void save()
    previous?.(e, fatal)
  })
  try {
    g.HermesInternal?.enablePromiseRejectionTracker?.({ allRejections: true, onUnhandled: (_id, e) => addLog('warn', ['[unhandled promise]', e]) })
  } catch {}

  // The previous run's lines first, marked as such
  Promise.resolve()
    .then(() => AsyncStorage.getItem(KEY))
    .then((raw) => {
      const old = raw ? (JSON.parse(raw) as LogLine[]) : []
      if (old.length) {
        lines = [...old.map((l) => ({ ...l, old: true })), ...lines].slice(-MAX)
        listeners.forEach((l) => l())
      }
    })
    .catch(() => undefined)
  setInterval(() => void save(), 3000)
}

async function save(): Promise<void> {
  if (!dirty) return
  dirty = false
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(lines.slice(-SAVED).map(({ t, level, text }) => ({ t, level, text }))))
  } catch {}
}

install()
