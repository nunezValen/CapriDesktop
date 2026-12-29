import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { test } from 'node:test'
import ts from 'typescript'

function transpile(source) {
  return ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
}

const read = (file) => readFileSync(new URL(`../src/main/services/${file}`, import.meta.url), 'utf8')
const plain = (value) => JSON.parse(JSON.stringify(value))

function load(answers) {
  const requests = []
  const exports = {}
  const fetch = async (url, options) => {
    requests.push({ url: new URL(url), key: options.headers['xi-api-key'] })
    const { status = 200, body } = answers.shift()
    return new Response(JSON.stringify(body), { status })
  }
  runInNewContext(transpile(read('elevenlabs-voices.ts')), { exports, fetch, URL, AbortSignal })
  return { list: exports.listElevenLabsVoices, requests }
}

test('every page is read, and a voice without a name shows its ID', async () => {
  const { list, requests } = load([
    { body: { voices: [{ voice_id: 'a', name: 'Ana' }], has_more: true, next_page_token: 'p2' } },
    { body: { voices: [{ voice_id: 'b' }], has_more: false, next_page_token: null } }
  ])
  assert.deepEqual(plain(await list(' key ')), { success: true, voices: [{ id: 'a', name: 'Ana' }, { id: 'b', name: 'b' }] })
  assert.equal(requests[0].url.pathname, '/v2/voices')
  assert.equal(requests[0].key, 'key')
  assert.equal(requests[1].url.searchParams.get('next_page_token'), 'p2')
})

test('a repeated page token ends the list', async () => {
  const page = { body: { voices: [{ voice_id: 'a', name: 'Ana' }], has_more: true, next_page_token: 'same' } }
  const { list, requests } = load([page, page])
  assert.equal((await list('key')).voices.length, 1)
  assert.equal(requests.length, 2)
})

test('a refused key is told apart from other errors', async () => {
  assert.deepEqual(plain(await load([{ status: 401, body: {} }]).list('key')), { success: false, denied: true, error: 'HTTP 401' })
  assert.deepEqual(plain(await load([{ status: 500, body: {} }]).list('key')), { success: false, denied: false, error: 'HTTP 500' })
})

test('an invalid key never comes back in the error', async () => {
  const exports = {}
  const fetch = async (_url, { headers }) => new Headers(headers)
  runInNewContext(transpile(read('elevenlabs-voices.ts')), { exports, fetch, URL, AbortSignal })
  const result = await exports.listElevenLabsVoices('sk_fake\nabc')
  assert.equal(result.success, false)
  assert.ok(!result.error.includes('sk_fake'))
})

test('nothing is requested without a key', async () => {
  const { list, requests } = load([])
  assert.equal((await list('  ')).success, false)
  assert.equal(requests.length, 0)
})

test('a missing voice is announced once, and only for that error', () => {
  const source = read('voice-service.ts')
  const method = source.slice(source.indexOf('  private missingVoiceSaid'), source.indexOf('  private sayAfterFailedLine'))
  const exports = {}
  runInNewContext(transpile(`export class Service { said = []; sayAfterFailedLine(text) { this.said.push(text) }\n${method}}`), {
    exports,
    console: { warn() {} },
    consciousnessService: { getPreferredLanguage: () => 'en' }
  })
  const service = new exports.Service()
  service.warnIfVoiceMissing('[ElevenLabs] Request failed: HTTP Error 404: Not Found')
  assert.equal(service.said.length, 0)
  service.warnIfVoiceMissing('[ElevenLabs] voice_not_found\n')
  service.warnIfVoiceMissing('[ElevenLabs] voice_not_found\n')
  assert.equal(service.said.length, 1)
})
