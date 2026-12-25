/** Something to say to her as soon as the chat is open again (Help's "Try" button) */
let pending: string | null = null
const listeners = new Set<() => void>()

export function askLater(text: string): void {
  pending = text
  listeners.forEach((fn) => fn())
}

export function takePending(): string | null {
  const text = pending
  pending = null
  return text
}

export function onPending(fn: () => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
