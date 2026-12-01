import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, delimiter } from 'node:path'
import { test } from 'node:test'
import { transform } from 'esbuild'

test('OpenCode CLI integration: stable IDs, Go headers, streamed events and sanitized failures', async () => {
  const source = await readFile(new URL('../src/main/services/opencode-cli.ts', import.meta.url), 'utf8')
  const { code } = await transform(source.replace("import { app } from 'electron'", "const app = { getVersion: () => 'test' }"), { loader: 'ts', format: 'esm' })
  const { runOpenCodeTurn, testOpenCode } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)
  const cwd = await mkdtemp(join(tmpdir(), 'capri-fake-cli-'))
  const oldPath = process.env.PATH
  try {
    await writeFile(join(cwd, 'opencode'), `#!/usr/bin/env node
const args = process.argv.slice(2)
const config = JSON.parse(process.env.OPENCODE_CONFIG_CONTENT)
const headers = config.agents['capri-deck'].request.headers
const session = args[args.indexOf('--session') + 1]
if (headers['x-opencode-session'] !== session || headers['User-Agent'] !== 'CapriDesktop/test' || args.includes('--auto')) process.exit(2)
if (args.at(-1).includes('fail')) {
  console.log(JSON.stringify({ type: 'error', error: '401 secret-test-credential' }))
} else {
  console.log(JSON.stringify({type:'text', part: {text: session}}))
  console.log(JSON.stringify({type:'tool_use', part: {tool:'edit', state:{status:'completed'}}}))
}
`, { mode: 0o700 })
    process.env.PATH = `${cwd}${delimiter}${oldPath}`
    const turn = async (seed, prompt = 'edit') => {
      const events = []
      await runOpenCodeTurn({ cwd, model: 'opencode-go/example', seed, prompt, signal: AbortSignal.timeout(5000), emit: event => events.push(event) })
      return events
    }
    const first = await turn('project A')
    assert.deepEqual(await turn('project A'), first)
    assert.notEqual((await turn('project B'))[0].text, first[0].text)
    assert.equal(first[2].success, true)
    await assert.rejects(turn('project A', 'fail'), { message: 'OpenCode failed. Check your OpenCode credentials and subscription.' })
    assert.deepEqual(await testOpenCode('opencode-go/example'), { ok: true })
  } finally {
    process.env.PATH = oldPath
    await rm(cwd, { recursive: true, force: true })
  }
})
