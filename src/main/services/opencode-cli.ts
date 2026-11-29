import { spawn } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { accessSync, constants } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { mkdtemp, rm } from 'node:fs/promises'
import { delimiter, join } from 'node:path'
import { createInterface } from 'node:readline'
import type { AgentEventPayload } from '../ipc/channels'
import { app } from 'electron'

export async function testOpenCode(model: string): Promise<{ ok: boolean; detail?: string }> {
  if (!/^[\w.-]+\/[\w./:#-]+$/.test(model)) return { ok: false, detail: 'Enter a provider/model ID.' }
  const cwd = await mkdtemp(join(tmpdir(), 'capri-opencode-'))
  try {
    await runOpenCodeTurn({ cwd, model, seed: randomUUID(), prompt: 'Reply with only the word ok. Do not use tools.', signal: AbortSignal.timeout(30_000), emit: () => {}, test: true })
    return { ok: true }
  } catch (error) {
    return { ok: false, detail: error instanceof Error ? error.message : 'OpenCode test failed.' }
  } finally {
    await rm(cwd, { recursive: true, force: true }).catch(() => {})
  }
}

export function openCodeSession(seed: string): string {
  return `ses_${createHash('sha256').update(seed).digest('hex').slice(0, 32)}`
}

export function findOpenCode(): string | undefined {
  for (const dir of [...(process.env.PATH || '').split(delimiter), join(homedir(), '.opencode', 'bin')].filter(Boolean)) {
    const file = join(dir, process.platform === 'win32' ? 'opencode.exe' : 'opencode')
    try { accessSync(file, constants.X_OK); return file } catch {}
  }
  return undefined
}

export async function runOpenCodeTurn(options: {
  cwd: string; model: string; seed: string; prompt: string; signal: AbortSignal
  emit: (event: AgentEventPayload) => void; test?: boolean
}): Promise<void> {
  const { cwd, model, seed, prompt, signal, emit, test } = options
  signal.throwIfAborted()
  const file = findOpenCode()
  if (!file) throw new Error('OpenCode v2 was not found on PATH or in ~/.opencode/bin.')
  const permissions = [
    { action: '*', resource: '*', effect: 'deny' },
    ...(!test ? ['read', 'glob', 'grep', 'list', 'edit'].map(action => ({ action, resource: '*', effect: 'allow' })) : []),
    { action: 'external_directory', resource: '*', effect: 'deny' }
  ]
  const args = ['run', '--standalone', '--format', 'json', '--session', openCodeSession(seed), '--agent', 'capri-deck', '--title', 'Capri Dev Deck']
  const request = model.startsWith('opencode-go/') ? { headers: {
    'x-opencode-session': openCodeSession(seed), 'User-Agent': `CapriDesktop/${app.getVersion()}`
  } } : undefined
  if (model) args.push('--model', model)
  args.push('--', `Capri Dev Deck coding request:\n${prompt}`)
  await new Promise<void>((resolve, reject) => {
    const child = spawn(file, args, {
      cwd, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'],
      env: { ...process.env, OPENCODE_CONFIG_CONTENT: JSON.stringify({
        permissions, agents: { 'capri-deck': { mode: 'primary', permissions, request } }
      }) }
    })
    const lines = createInterface({ input: child.stdout })
    let failure: Error | undefined
    let answered = false
    const stop = (error: Error) => { failure ??= error; child.kill('SIGKILL') }
    const abort = () => stop(new DOMException('Aborted', 'AbortError'))
    const timer = setTimeout(() => stop(new Error('OpenCode timed out.')), 180_000)
    signal.addEventListener('abort', abort, { once: true })
    if (signal.aborted) abort()
    lines.on('line', line => {
      if (failure) return
      let event: any
      try { event = JSON.parse(line) } catch { return }
      if (event?.type === 'error') {
        const detail = JSON.stringify(event.error ?? '')
        const reason = /429|quota|rate.limit/i.test(detail) ? 'Usage limit reached.' : /401|403|auth/i.test(detail) ? 'Check your OpenCode credentials and subscription.' : 'Check the configured model and OpenCode connection.'
        stop(new Error(`OpenCode failed. ${reason}`))
      } else if (event?.type === 'text' && typeof event.part?.text === 'string') {
        answered ||= !!event.part.text.trim()
        emit({ type: 'assistant.delta', text: event.part.text })
      } else if (event?.type === 'tool_use' && typeof event.part?.tool === 'string') {
        const toolName = event.part.tool
        emit({ type: 'tool.started', toolName })
        emit({ type: 'tool.finished', toolName, success: event.part.state?.status === 'completed' })
      }
    })
    child.on('error', () => { failure ??= new Error('Could not start OpenCode.') })
    child.on('close', code => {
      clearTimeout(timer)
      signal.removeEventListener('abort', abort)
      lines.close()
      if (failure) reject(failure)
      else if (code !== 0 || !answered) reject(new Error('OpenCode returned no usable answer. Check the model and sign-in.'))
      else resolve()
    })
  })
}
