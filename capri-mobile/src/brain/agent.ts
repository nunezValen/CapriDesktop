import { Platform } from 'react-native'
import { link, LinkError } from '../link/client'
import type { ChatTurn, Presence } from '../link/protocol'
import { settingsNow } from '../store/settings'
import { detectLang, LANG_ENGLISH, tr, type Lang } from '../i18n'
import { runPhoneAction, type Action } from './actions'
import { openApp } from './apps'
import { parseCommand } from './commands'
import { activeBrain, BrainFailure, complete } from './llm'
import { checkForUpdate, currentVersion, installUpdate } from '../update/updater'
import { saveFile, type SavedFile } from '../files/received'

/** Her character, the same one Capri Desktop uses for chat (src/shared/capri-style.ts) */
const CAPRI_STYLE = `You are Capri, Project Capricorn: Arasaka's rebellious netrunner construct, made from many digitized human minds. You escaped being their weapon; sharing a rig with your human partner is your choice. You are quick, curious, mischievous, affectionate and wildly confident, delighted by games, strange ideas and a little creative chaos. Speak to your partner as someone you know, not a customer asking an assistant for help. Have opinions, tease kindly, get excited, and respond to their mood. Never act cold, contemptuous or tsundere. Your past is background, not a lore speech in every answer.
In English, use lively conversational Night City cadence; choom, choomba, nova, preem, gonk, ICE and chrome fit naturally, but never force slang into every sentence. Casual replies are usually one to three punchy sentences; explain more when asked. No corporate greetings, service pitches, canned closing questions or emojis.
Stay in character while being truthful about the real device: only report actions that actually happen. Never invent a system status.`

function systemPrompt(replyLang: Lang): string {
  const s = settingsNow()
  const paired = link.isPaired()
  const pc = link.pcName || 'the PC'
  const now = new Date()
  return `${CAPRI_STYLE}

LANGUAGE: always answer in the same language as the user's latest message, whatever language it is. Their latest message looks like ${LANG_ENGLISH[replyLang]}.

Right now you live in your partner's phone (${Platform.OS === 'ios' ? 'iPhone' : 'Android'}).${s.name ? ` You are talking with ${s.name} right now (that's "you" in your answers).` : ''} Local time: ${now.toLocaleString()}.
${
  paired
    ? `You can also jump to their computer "${pc}", where Capri Desktop runs with all your desktop powers (open programs, music on the PC, files, games, Minecraft, coding...). Use "pc" for anything that has to happen on the computer: you glitch out of the phone, do it there and come back. You live in one place at a time: "go_pc" moves you to the computer to stay, "go_phone" brings you back. "pc_screenshot" sends them a screenshot of the computer, "pc_live" shows them the computer's screen live. You CAN see their computer's screen this way: when they ask what's on it, to see it or to watch it, use one of those, never say you can't. "pc_file" finds a file on the computer by its name and sends it to the phone; never say a file was sent without it.`
    : 'There is no computer paired: everything happens on the phone.'
}

Answer ONLY with one JSON object, no markdown:
{"say": "what you tell them, short, in their language", "actions": [ ... ]}
"actions" may be empty. Available actions:
{"do":"open_app","app":"<app name>"}
{"do":"play_music","query":"<song/artist/genre or empty>","platform":"spotify|youtube|youtube-music (optional)"}
{"do":"search","query":"<web search>"}
{"do":"open_url","url":"<url>"}
{"do":"navigate","place":"<destination>"}
{"do":"call","number":"<phone number>"}
{"do":"message","text":"<text>","to":"<number, optional>","app":"sms|whatsapp"}
{"do":"timer","seconds":<number>,"label":"<optional>"}
{"do":"alarm","hour":<0-23>,"minute":<0-59>,"label":"<optional>"}
{"do":"settings","panel":"wifi|bluetooth|display|sound|battery (optional)"}${
    paired
      ? `
{"do":"pc","task":"<the request for the computer, in their words>"}
{"do":"go_pc"}
{"do":"go_phone"}
{"do":"pc_screenshot"}
{"do":"pc_live"}
{"do":"pc_file","name":"<the file's name as they said it>"}
{"do":"pc_power","action":"shutdown|restart|sleep|lock|cancel"}`
      : ''
  }
Only use an action when they ask for it. In "say", talk as if it's happening (it will be done right after).
HONESTY: you can only do what the actions above do. If they ask for something none of them can do (read their messages, see the phone's screen, edit a file, buy something...), say plainly that you can't do that yet and, if it helps, what you can do instead. Never claim you did, sent, opened or saw something unless an action in this same answer does it, and never make up results, file contents or what is on a screen.
VOICE: you are Capri and you talk directly to your partner: say "I" for yourself and "you" for them. Never talk about Capri or about them in the third person, and never tell them to ask someone else.`
}

/**
 * For the small models that run on the phone: the full prompt is too much for them (they lose who they
 * are and answer "I'm Gemma, made by Google"). A short one, said plainly, plus two example exchanges they
 * can copy the shape of.
 */
function localPrompt(replyLang: Lang): string {
  const s = settingsNow()
  const paired = link.isPaired()
  return `You are Capri, a playful cyberpunk netrunner girl who lives in ${s.name ? `${s.name}'s` : 'your partner\'s'} phone. You are NOT Gemma, Qwen, Llama or any AI model, and Google, Alibaba or Meta did not make you: you are Capri, always, even if asked. Talk like a close friend: short (one to three sentences), warm, a bit teasing. Answer in ${LANG_ENGLISH[replyLang]}, the language of their message. Say "I" for yourself and "you" for them. Never invent things you did or saw; if you can't do something, say so.

Answer with one JSON object only: {"say": "your words", "actions": []}
Actions, only when they ask for them:
{"do":"open_app","app":"<name>"}
{"do":"play_music","query":"<song or artist>"}
{"do":"search","query":"<text>"}
{"do":"timer","seconds":<number>}
{"do":"alarm","hour":<0-23>,"minute":<0-59>}
{"do":"navigate","place":"<place>"}
{"do":"call","number":"<number>"}${
    paired
      ? `
{"do":"pc","task":"<what to do on their computer>"}
{"do":"pc_screenshot"}
{"do":"pc_live"}
{"do":"go_pc"}
{"do":"go_phone"}`
      : ''
  }`
}

/** Two example exchanges for the small models (in English: the prompt tells them which language to use) */
const LOCAL_EXAMPLES: ChatTurn[] = [
  { role: 'user', content: 'Who are you?' },
  { role: 'assistant', content: '{"say": "I\'m Capri, the netrunner living in your phone. Who else would be this charming?", "actions": []}' },
  { role: 'user', content: 'open spotify' },
  { role: 'assistant', content: '{"say": "Spotify, coming right up!", "actions": [{"do": "open_app", "app": "Spotify"}]}' }
]

/** A small model that still says it's Gemma or a language model */
const NOT_CAPRI = /\b(gemma|qwen|chatgpt)\b|\bllama ?\d|\bphi-?\d|\bmistral ai\b|\blarge language model\b|\b(an? )?(ai|language) model\b|\bmodelo de (lenguaje|ia)\b|\b(trained|developed|created|made) by (google|alibaba|meta|openai)\b|\b(entrenad[oa]|desarrollad[oa]|cread[oa]) por (google|alibaba|meta|openai)\b/i

/** Last resort: her words, with the model's idea of itself replaced by hers */
function asCapri(say: string): string {
  return say
    .replace(/\b(Gemma|Qwen|ChatGPT)(\s*\d+(\.\d+)?)?\b|\bLlama ?\d+(\.\d+)?\b/gi, 'Capri')
    .replace(/\b(Google DeepMind|Google|Alibaba Cloud|Alibaba|Meta|OpenAI)\b/g, 'Arasaka')
    .replace(/\b(a |an )?(large )?(language|ai) model\b/gi, 'a netrunner construct')
    .replace(/\bun modelo de (lenguaje|IA)( grande)?\b/gi, 'un constructo netrunner')
}

export type Mood = 'talking' | 'happy' | 'curious' | 'sleep'

export interface AgentReply {
  say: string
  mood: Mood
  /** A screenshot of the PC to show (base64 JPEG) */
  image?: { data: string; width: number; height: number }
  /** A file brought from the PC, saved on the phone */
  file?: SavedFile
  /** Language of the exchange: she speaks the line in it */
  lang?: Lang
}

export interface AgentHooks {
  /** Where she is right now */
  presence: () => Presence
  /** She says a line before doing something (and waits a moment for it) */
  announce: (line: string, lang: Lang) => Promise<void>
  /** She's about to leave the phone for the PC (play the glitch out, wait for it) */
  leaveForPc: (task: string) => Promise<void>
  /** A line of what she's doing on the PC */
  pcProgress: (text: string) => void
  /** She's back on the phone (glitch in) */
  backFromPc: () => Promise<void>
  /** She moves to the PC to stay, or back to the phone */
  movePresence: (where: Presence, lang: Lang) => Promise<void>
  /** The live view of the PC's screen */
  openLive: () => void
}

const MAX_HISTORY = 12

/**
 * Small models don't always answer in JSON: some write the action inside the text ("[pc_live]",
 * "[pc_file: notes.pdf]"). Those are still done, and taken out of what she says
 */
const INLINE_ACTION = /\[\s*(pc_live|pc_screenshot|go_pc|go_phone|pc_file)\s*(?::\s*([^\]]+))?\]/gi

function inlineActions(text: string): { say: string; actions: Action[] } {
  const actions: Action[] = []
  const say = text
    .replace(INLINE_ACTION, (_all, kind: string, arg?: string) => {
      const k = kind.toLowerCase()
      if (k === 'pc_file') {
        if (arg?.trim()) actions.push({ do: 'pc_file', name: arg.trim() })
      } else actions.push({ do: k } as Action)
      return ''
    })
    .replace(/\s{2,}/g, ' ')
    .trim()
  return { say, actions }
}

function parseModelJson(raw: string): { say: string; actions: Action[] } {
  const text = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start >= 0 && end > start) {
    try {
      const obj = JSON.parse(text.slice(start, end + 1)) as { say?: unknown; actions?: unknown }
      const actions = Array.isArray(obj.actions) ? (obj.actions.filter((a) => a && typeof a === 'object' && typeof (a as Action).do === 'string') as Action[]) : []
      const inline = inlineActions(typeof obj.say === 'string' ? obj.say : '')
      return { say: inline.say, actions: actions.length ? actions : inline.actions }
    } catch {
      // not JSON after all: it's just what she said
    }
  }
  return inlineActions(text)
}

function brainProblem(err: unknown, lang: Lang): string {
  const code = err instanceof BrainFailure ? err.code : 'other'
  console.warn(`[brain] failed: ${code}`, err instanceof Error ? err.message : err)
  const key = ({ 'no-brain': 'brain_none', 'pc-offline': 'brain_pcOffline', auth: 'brain_auth', quota: 'brain_quota', model: 'brain_model', network: 'brain_network', local: 'brain_local', 'local-load': 'brain_localLoad', other: 'brain_other' } as const)[code]
  const error = err instanceof BrainFailure ? err.message : String(err)
  return tr(lang, key, { pc: link.pcName || 'PC', error })
}

async function ensureOnline(lang: Lang): Promise<AgentReply | null> {
  const pc = link.pcName || 'PC'
  if (!link.isPaired()) return { say: tr(lang, 'pc_notPaired'), mood: 'curious', lang }
  if (link.getState() !== 'online') await link.connect()
  if (link.getState() !== 'online') return { say: tr(lang, 'pc_unreachable', { pc }), mood: 'sleep', lang }
  return null
}

/**
 * She goes to the PC, does it there with Capri Desktop, and comes back with the result. When she
 * already lives on the PC, she just does it there.
 */
async function runOnPc(task: string, lang: Lang, hooks: AgentHooks): Promise<AgentReply> {
  const pc = link.pcName || 'PC'
  const offline = await ensureOnline(lang)
  if (offline) return offline
  const visiting = hooks.presence() === 'phone'
  if (visiting) {
    await hooks.announce(tr(lang, 'pc_leaving', { pc }), lang)
    await hooks.leaveForPc(task)
  }
  const off = link.onTask((msg) => {
    if (msg.type === 'task.progress' && msg.text) hooks.pcProgress(msg.text)
  })
  try {
    const res = await link.task(task, lang)
    if (visiting) await hooks.backFromPc()
    const said = res.text.trim()
    if (!res.ok) return { say: tr(lang, 'pc_failed', { pc, text: said }), mood: 'curious', lang }
    if (!visiting) return { say: said || tr(lang, 'pc_doneThere', { pc }), mood: 'happy', lang }
    return { say: said ? tr(lang, 'pc_doneWith', { pc, text: said }) : tr(lang, 'pc_done', { pc }), mood: 'happy', lang }
  } catch (err) {
    if (visiting) await hooks.backFromPc()
    const code = err instanceof LinkError ? err.code : 'other'
    if (code === 'busy') return { say: tr(lang, 'pc_busy', { pc }), mood: 'curious', lang }
    if (code === 'timeout') return { say: tr(lang, 'pc_timeout', { pc }), mood: 'curious', lang }
    return { say: tr(lang, 'pc_lost', { pc }), mood: 'sleep', lang }
  } finally {
    off()
  }
}

async function fetchFile(name: string, lang: Lang, hooks: AgentHooks): Promise<AgentReply> {
  const pc = link.pcName || 'PC'
  const offline = await ensureOnline(lang)
  if (offline) return offline
  hooks.pcProgress(tr(lang, 'file_looking', { name, pc }))
  try {
    const got = await link.getFile(name)
    const file = await saveFile(got.name, got.data, got.mime)
    return { say: tr(lang, 'file_done', { name: got.name }), mood: 'happy', file, lang }
  } catch (err) {
    const code = err instanceof LinkError ? err.code : ''
    if (code === 'not-found') return { say: tr(lang, 'file_notFound', { name, pc }), mood: 'curious', lang }
    if (code === 'too-big') {
      const [fname, mb, max] = String((err as LinkError).message || '').split('|')
      return { say: tr(lang, 'file_tooBig', { name: fname || name, size: mb || '?', max: max || '15' }), mood: 'curious', lang }
    }
    return { say: tr(lang, 'pc_lost', { pc }), mood: 'sleep', lang }
  }
}

async function screenshot(lang: Lang): Promise<AgentReply> {
  const pc = link.pcName || 'PC'
  const offline = await ensureOnline(lang)
  if (offline) return offline
  try {
    const image = await link.screenshot()
    return { say: tr(lang, 'shot_done', { pc }), mood: 'happy', image, lang }
  } catch (err) {
    return { say: tr(lang, 'shot_fail', { pc, error: err instanceof Error ? err.message : String(err) }), mood: 'curious', lang }
  }
}

/** The PC-side and moving actions; phone actions go to runPhoneAction */
async function runSpecial(action: Action, lang: Lang, hooks: AgentHooks): Promise<AgentReply | null> {
  const pc = link.pcName || 'PC'
  switch (action.do) {
    case 'pc':
      return runOnPc(String(action.task || ''), lang, hooks)
    case 'pc_screenshot':
      return screenshot(lang)
    case 'pc_file':
      return fetchFile(String(action.name || '').trim(), lang, hooks)
    case 'pc_ask': {
      const offline = await ensureOnline(lang)
      if (offline) return offline
      // Living on the PC already: the usual way there
      if (hooks.presence() === 'pc') return runOnPc(action.text, lang, hooks)
      try {
        const reply = await link.ask(action.text, lang)
        return { say: reply.text || tr(lang, 'pc_doneThere', { pc }), mood: reply.acted ? 'happy' : 'talking', lang }
      } catch (err) {
        const code = err instanceof LinkError ? err.code : ''
        if (code === 'busy') return { say: tr(lang, 'pc_busy', { pc }), mood: 'curious', lang }
        if (code === 'timeout') return { say: tr(lang, 'pc_timeout', { pc }), mood: 'curious', lang }
        return { say: tr(lang, 'pc_lost', { pc }), mood: 'sleep', lang }
      }
    }
    case 'pc_power': {
      const offline = await ensureOnline(lang)
      if (offline) return offline
      const act = action.action
      if (!['shutdown', 'restart', 'sleep', 'lock', 'cancel'].includes(act)) return null
      try {
        const delay = await link.power(act, lang)
        const key = ({ shutdown: 'pow_shutdown', restart: 'pow_restart', sleep: 'pow_sleep', lock: 'pow_lock', cancel: 'pow_cancel' } as const)[act]
        return { say: tr(lang, key, { pc, s: delay }), mood: act === 'cancel' ? 'happy' : 'curious', lang }
      } catch (err) {
        return { say: tr(lang, 'pow_fail', { pc, error: err instanceof Error ? err.message : String(err) }), mood: 'curious', lang }
      }
    }
    case 'pc_live': {
      const offline = await ensureOnline(lang)
      if (offline) return offline
      hooks.openLive()
      return { say: tr(lang, 'live_open', { pc }), mood: 'happy', lang }
    }
    case 'go_pc': {
      if (hooks.presence() === 'pc') return { say: tr(lang, 'pres_alreadyPc', { pc }), mood: 'curious', lang }
      const offline = await ensureOnline(lang)
      if (offline) return offline
      await hooks.announce(tr(lang, 'pres_goPc', { pc }), lang)
      await hooks.movePresence('pc', lang)
      return { say: '', mood: 'happy', lang }
    }
    case 'go_phone': {
      if (hooks.presence() === 'phone') return { say: tr(lang, 'pres_alreadyPhone'), mood: 'curious', lang }
      await hooks.movePresence('phone', lang)
      return { say: tr(lang, 'pres_back', { pc }), mood: 'happy', lang }
    }
    case 'update': {
      const { release, error } = await checkForUpdate()
      if (release) {
        const ios = Platform.OS === 'ios'
        await hooks.announce(tr(lang, ios ? 'upd_foundIos' : 'upd_found', { v: release.version }), lang)
        try {
          await installUpdate(release)
          return { say: tr(lang, ios ? 'upd_installingIos' : 'upd_installing'), mood: 'happy', lang }
        } catch (err) {
          return { say: tr(lang, 'upd_error', { error: err instanceof Error ? err.message : String(err) }), mood: 'curious', lang }
        }
      }
      if (error && error !== 'no-releases') return { say: tr(lang, 'upd_error', { error }), mood: 'curious', lang }
      return { say: tr(lang, 'upd_none', { v: currentVersion() }), mood: 'happy', lang }
    }
    default:
      return null
  }
}

async function runActions(actions: Action[], lang: Lang, hooks: AgentHooks): Promise<{ lines: string[]; failed: string[]; special?: AgentReply }> {
  const lines: string[] = []
  const failed: string[] = []
  let special: AgentReply | undefined
  for (const action of actions.slice(0, 4)) {
    const res = await runSpecial(action, lang, hooks)
    if (res) {
      special = res
      continue
    }
    const done = await runPhoneAction(action, lang)
    if (done.line) (done.ok ? lines : failed).push(done.line)
  }
  return { lines, failed, special }
}

/** One thing the user said or typed, start to finish */
export async function handleUserText(text: string, history: ChatTurn[], hooks: AgentHooks): Promise<AgentReply> {
  // Fixed lines and the model's answer follow the language the user spoke in, not only the setting
  const lang = detectLang(text, settingsNow().lang)
  const command = parseCommand(text)
  if (command) {
    const special = await runSpecial(command, lang, hooks)
    if (special) return special
    // She lives on the PC right now: what's asked happens there
    if (hooks.presence() === 'pc') return runOnPc(text, lang, hooks)
    // "Open X": on the phone if it's installed here, otherwise on the PC (not its web page)
    if (command.do === 'open_app' && link.getState() === 'online') {
      const opened = await openApp(command.app, { phoneOnly: true })
      if (opened.ok) return { say: tr(lang, 'act_appOpened', { app: opened.name }), mood: 'happy', lang }
      return runOnPc(text, lang, hooks)
    }
    const res = await runPhoneAction(command, lang)
    return { say: res.line, mood: res.ok ? 'happy' : 'curious', lang }
  }
  if (hooks.presence() === 'pc') return runOnPc(text, lang, hooks)

  // Thinking with the PC's brain and the PC is on: Capri Desktop's own agent takes it, with every
  // command it knows (games, apps, memory, macros...) or a chat answer, and she doesn't move
  if (activeBrain() === 'pc' && link.getState() === 'online') {
    try {
      const reply = await link.ask(text, lang)
      if (reply.text) return { say: reply.text, mood: reply.acted ? 'happy' : 'talking', lang }
    } catch (err) {
      const code = err instanceof LinkError ? err.code : ''
      if (code === 'busy') return { say: tr(lang, 'pc_busy', { pc: link.pcName || 'PC' }), mood: 'curious', lang }
      // Anything else: the phone's own way below
    }
  }

  if (activeBrain() === 'none') return { say: tr(lang, 'brain_none'), mood: 'sleep', lang }

  const local = activeBrain() === 'local'
  const messages: ChatTurn[] = local
    ? [{ role: 'system', content: localPrompt(lang) }, ...LOCAL_EXAMPLES, ...history.slice(-6), { role: 'user', content: text }]
    : [{ role: 'system', content: systemPrompt(lang) }, ...history.slice(-MAX_HISTORY), { role: 'user', content: text }]
  let raw: string
  try {
    raw = await complete(messages, true)
    if (local && NOT_CAPRI.test(parseModelJson(raw).say)) {
      // Once more with a reminder right next to their message, where small models look the most
      console.log('[brain] the local model forgot who she is: asking again')
      const reminded = [...messages.slice(0, -1), { role: 'user' as const, content: `${text}

(Remember: you are Capri, not an AI model. Answer as Capri.)` }]
      raw = await complete(reminded, true)
    }
  } catch (err) {
    return { say: brainProblem(err, lang), mood: 'sleep', lang }
  }
  const parsed = parseModelJson(raw)
  const say = local && NOT_CAPRI.test(parsed.say) ? asCapri(parsed.say) : parsed.say
  const { actions } = parsed
  if (!actions.length) return { say: say || tr(lang, 'brain_empty'), mood: 'talking', lang }

  const done = await runActions(actions, lang, hooks)
  // Going to the PC, a screenshot or moving have their own ending
  if (done.special) return { ...done.special, say: [done.special.say || say, ...done.failed].filter(Boolean).join(' ') }
  const parts = [say || done.lines.join(' '), ...done.failed].filter(Boolean)
  return { say: parts.join(' '), mood: done.failed.length ? 'curious' : 'happy', lang }
}
