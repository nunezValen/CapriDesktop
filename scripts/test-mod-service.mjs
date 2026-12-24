import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { after, beforeEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const root = fileURLToPath(new URL('..', import.meta.url))
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-mods-test-'))
after(() => fs.rmSync(tmp, { recursive: true, force: true }))

const fake = (globalThis.__capriModTest = { userData: '', voice: {}, exportPath: path.join(tmp, 'out.caprimod') })
const MOCKS = `
const t = globalThis.__capriModTest
export const app = { getPath: () => t.userData }
export const dialog = { showSaveDialog: async () => ({ filePath: t.exportPath }), showOpenDialog: async () => ({ canceled: true, filePaths: [] }) }
export const voiceService = { getConfig: () => structuredClone(t.voice), setConfig: (c) => { t.voice = structuredClone(c) } }
export const voiceDataDir = () => t.userData + '/voice'
export const windowManager = { broadcast() {} }
export const IPC_CHANNELS = {}
`
const bundle = path.join(tmp, 'mods.cjs')
await build({
  stdin: {
    contents: `export { modService } from './src/main/services/mod-service'
export { getSystemPromptPersona, getSystemPromptInfo, setSystemPrompt } from './src/main/services/system-prompt-store'`,
    resolveDir: root,
    loader: 'ts'
  },
  outfile: bundle,
  bundle: true,
  platform: 'node',
  format: 'cjs',
  plugins: [{
    name: 'mocks',
    setup(b) {
      b.onResolve({ filter: /^electron$|\/(?:voice-service|app-paths|window-manager|channels)$/ }, () => ({ path: 'mocks', namespace: 'mocks' }))
      b.onLoad({ filter: /.*/, namespace: 'mocks' }, () => ({ contents: MOCKS, loader: 'js' }))
    }
  }]
})

const require = createRequire(import.meta.url)
let mods, persona, info, setPrompt
beforeEach(() => {
  fake.userData = fs.mkdtempSync(path.join(tmp, 'user-'))
  fake.voice = { provider: 'edge-tts', active_voice: 'mine', pitch: '+0Hz' }
  delete require.cache[bundle]
  const lib = require(bundle)
  mods = lib.modService
  persona = lib.getSystemPromptPersona
  info = lib.getSystemPromptInfo
  setPrompt = lib.setSystemPrompt
})

const png = (size, fill = 1) => {
  const bytes = Buffer.alloc(size, fill)
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(bytes)
  return `data:image/png;base64,${bytes.toString('base64')}`
}
const save = (mod) => mods.saveCustomMod({ characterName: mod.name, tone: 'default', teasing: 'default', sprites: {}, activate: true, ...mod })
const importPack = (pack) => {
  const file = path.join(fake.userData, 'in.caprimod')
  fs.writeFileSync(file, JSON.stringify(pack))
  return mods.importModFile(file)
}
const exported = () => JSON.parse(fs.readFileSync(fake.exportPath, 'utf8'))

test('a new mod with a used name does not replace the first one', () => {
  const first = save({ name: 'Capri Custom', systemPrompt: 'FIRST' }).mod
  const second = save({ name: 'Capri Custom', systemPrompt: 'SECOND' }).mod
  assert.notEqual(first.id, second.id)
  assert.equal(mods.getModDetails(first.id).systemPrompt, 'FIRST')
  assert.equal(mods.listMods().mods.length, 2)
})

test('names that only differ in letters the id cannot hold stay apart, also when they are long', () => {
  save({ name: 'Луна 2' })
  save({ name: 'Анна 2' })
  for (let i = 0; i < 3; i++) save({ name: 'x'.repeat(70) })
  assert.equal(mods.listMods().mods.length, 5)
})

test('importing a pack with the id of an installed mod keeps both', async () => {
  save({ name: 'Luna', systemPrompt: 'MINE' })
  const res = await importPack({ name: 'Other', id: 'LUNA' })
  assert.equal(res.ok, true)
  assert.equal(mods.getModDetails('luna').systemPrompt, 'MINE')
  assert.equal(mods.getActiveMod().name, 'Other')
})

test('editing a mod still saves over it', () => {
  const { id } = save({ name: 'Luna', systemPrompt: 'OLD' }).mod
  save({ id, name: 'Luna renamed', systemPrompt: 'NEW' })
  assert.deepEqual(mods.listMods().mods.map((m) => m.name), ['Luna renamed'])
  assert.equal(mods.getModDetails(id).systemPrompt, 'NEW')
})

test('a mod without personality or voice gets the original ones, not those of the mod before it', async () => {
  setPrompt('MY OWN CAPRI')
  save({ name: 'Luna', systemPrompt: 'I AM LUNA', tone: 'warm', voice: { provider: 'elevenlabs', pitch: '+9Hz' } })
  await importPack({ name: 'Sol' })
  assert.equal(persona(), 'MY OWN CAPRI')
  assert.equal(info().tone, 'default')
  assert.equal(fake.voice.provider, 'edge-tts')
  assert.equal(fake.voice.pitch, '+0Hz')
})

test('clearing the personality of the active mod takes it away', () => {
  const { id } = save({ name: 'Luna', systemPrompt: 'I AM LUNA' }).mod
  save({ id, name: 'Luna' })
  assert.equal(info().isCustom, false)
})

test('a voice changed while a mod without voice is active survives editing that mod', () => {
  const { id } = save({ name: 'Luna', includeCurrentVoice: false }).mod
  fake.voice.active_voice = 'chosen later'
  save({ id, name: 'Luna', description: 'edited', includeCurrentVoice: false })
  assert.equal(fake.voice.active_voice, 'chosen later')
})

test('unchecking the voice takes it out of the mod and of the exported file', async () => {
  const { id } = save({ name: 'Luna', voice: { provider: 'elevenlabs', elevenlabs_voice_id: 'private-id' } }).mod
  save({ id, name: 'Luna', includeCurrentVoice: false })
  assert.equal((await mods.exportMod(id)).ok, true)
  assert.equal(exported().voice, undefined)
  assert.equal(fake.voice.provider, 'edge-tts')
})

test('a cloned Qwen voice travels with the mod and the original clone comes back', async () => {
  const audio = Buffer.from('RIFF\x24\x00\x00\x00WAVEfmt cloned voice', 'latin1')
  const ref = path.join(fake.userData, 'mine.wav')
  fs.writeFileSync(ref, audio)
  const clone = { mode: 'clone', clone_ref_audio: ref, clone_ref_text: 'hello', clone_xvector_only: true }
  fake.voice = { provider: 'qwen3-tts', qwen3_tts: clone }
  const { id } = save({ name: 'Luna', includeCurrentVoice: true }).mod
  await mods.exportMod(id)
  mods.activateMod(null)

  const other = path.join(fake.userData, 'other.wav')
  fs.writeFileSync(other, 'x')
  fake.voice = { provider: 'qwen3-tts', qwen3_tts: { mode: 'clone', clone_ref_audio: other, clone_ref_text: 'bye', clone_xvector_only: false } }
  await importPack(exported())
  const q = fake.voice.qwen3_tts
  assert.notEqual(q.clone_ref_audio, other)
  assert.deepEqual(fs.readFileSync(q.clone_ref_audio), audio)
  assert.deepEqual([q.clone_ref_text, q.clone_xvector_only], ['hello', true])

  mods.activateMod(null)
  assert.deepEqual([fake.voice.qwen3_tts.clone_ref_audio, fake.voice.qwen3_tts.clone_ref_text], [other, 'bye'])
  assert.ok(!fs.readFileSync(path.join(fake.userData, 'capri_mods.json'), 'utf8').includes('data:audio'))
})

test('a pack that could not be imported back is refused when exporting', async () => {
  const big = png(9 * 1024 * 1024)
  const { id } = save({ name: 'Big', sprites: { standing: big, idle: big, happy: big, sleep: big } }).mod
  const res = await mods.exportMod(id)
  assert.equal(res.ok, false)
  assert.match(res.error, /45 MB/)
})

test('the preview is not stored twice and follows the sprite after an edit', async () => {
  const before = png(64, 1)
  const later = png(64, 2)
  const { mod } = await importPack({ name: 'Mini', preview: before, sprites: { standing: before } })
  await mods.exportMod(mod.id)
  assert.equal(exported().preview, undefined)
  save({ id: mod.id, name: 'Mini', sprites: { standing: later } })
  assert.equal(mods.listMods().mods[0].preview, later)
})
