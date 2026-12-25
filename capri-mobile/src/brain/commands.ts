import type { Action } from './actions'
import type { MusicPlatform } from './apps'

/**
 * Commands understood without asking any model, in Spanish and English: quick, free, and they work
 * with no brain set up. Anything not matched here goes to the model.
 */

/** "...on my PC" in any of the ways people say it */
const PC_PHRASE =
  /\b(?:en|desde|a)\s+(?:la|mi|el|tu)\s+(?:compu(?:tadora)?|pc|notebook|laptop|ordenador|escritorio|m[aá]quina)\b|\b(?:on|in|at)\s+(?:my|the|your)\s+(?:pc|computer|laptop|desktop|machine)\b/i

const LEAD = /^(?:(?:che|ey|hey|oye|oi|capri|dale|bueno|porfa|please|por favor)[\s,!.]+)+/i
const TAIL = /[\s,]*(?:por favor|porfa|please|plis|pls)[\s.!?]*$/i

function clean(text: string): string {
  return text.replace(LEAD, '').replace(TAIL, '').replace(/[.!?¡¿]+$/g, '').trim()
}

const NUM_WORDS: Record<string, number> = {
  un: 1, una: 1, uno: 1, one: 1, a: 1, an: 1, dos: 2, two: 2, tres: 3, three: 3, cuatro: 4, four: 4, cinco: 5, five: 5,
  seis: 6, six: 6, siete: 7, seven: 7, ocho: 8, eight: 8, nueve: 9, nine: 9, diez: 10, ten: 10, quince: 15, fifteen: 15,
  veinte: 20, twenty: 20, treinta: 30, thirty: 30, media: 0.5, half: 0.5
}

function toNumber(s: string): number | null {
  const n = Number(s.replace(',', '.'))
  if (!Number.isNaN(n)) return n
  return NUM_WORDS[s.toLowerCase()] ?? null
}

function unitSeconds(unit: string): number {
  const u = unit.toLowerCase()
  if (/^h|^hora/.test(u)) return 3600
  if (/^m/.test(u)) return 60
  return 1
}

const MUSIC_PLATFORM: [RegExp, MusicPlatform][] = [
  [/\s+(?:en|on|in)\s+youtube\s*music$/i, 'youtube-music'],
  [/\s+(?:en|on|in)\s+spotify$/i, 'spotify'],
  [/\s+(?:en|on|in)\s+youtube$/i, 'youtube']
]

function timer(t: string): Action | null {
  const m =
    t.match(/\b(?:temporizador|timer|cron[oó]metro|cuenta regresiva|countdown)\b(?:\s+(?:de|for|of))?\s+(\d+(?:[.,]\d+)?|\w+)\s*(segundos?|segs?|s|minutos?|mins?|m|horas?|hs?|h|seconds?|secs?|minutes?|hours?)\b/i) ||
    t.match(/\b(?:avis[aá]me|recordame|remind me|av[ií]same)\s+(?:en|in)\s+(\d+(?:[.,]\d+)?|\w+)\s*(segundos?|minutos?|horas?|seconds?|minutes?|hours?|mins?|segs?)\b/i) ||
    t.match(/^(\d+(?:[.,]\d+)?|\w+)\s*(segundos?|minutos?|horas?|seconds?|minutes?|hours?|mins?)\s+(?:de\s+)?(?:temporizador|timer)$/i)
  if (!m) return null
  const n = toNumber(m[1])
  if (n === null || n <= 0) return null
  return { do: 'timer', seconds: n * unitSeconds(m[2]) }
}

function alarm(t: string): Action | null {
  const m = t.match(
    /\b(?:alarma|alarm|despertador|despert[aá]me|wake me(?: up)?)\b.*?\b(\d{1,2})(?:[:.h](\d{2}))?\s*(am|pm|a\.m\.|p\.m\.|de la ma[nñ]ana|de la tarde|de la noche|hs)?\b/i
  )
  if (!m) return null
  let hour = Number(m[1])
  const minute = m[2] ? Number(m[2]) : 0
  const suffix = (m[3] || '').toLowerCase()
  if (/pm|p\.m\.|tarde|noche/.test(suffix) && hour < 12) hour += 12
  if (/am|a\.m\.|ma[nñ]ana/.test(suffix) && hour === 12) hour = 0
  if (hour > 23 || minute > 59) return null
  return { do: 'alarm', hour, minute }
}

function music(t: string): Action | null {
  const m = t.match(
    /^(?:pon[eé](?:me|nos)?|pon(?:me)?|reproduc[ií](?:me)?|reproducir|tocame|toc[aá]|pas[aá](?:me)?|escuchar|quiero escuchar|play|put on)\s+(.*)$/i
  )
  if (!m) return null
  let rest = m[1].trim()
  // "poné una alarma", "poné el volumen": not music
  if (/\b(alarma|temporizador|timer|volumen|volume|recordatorio|alarm)\b/i.test(rest)) return null
  let platform: MusicPlatform | undefined
  for (const [re, p] of MUSIC_PLATFORM) {
    if (re.test(rest)) {
      platform = p
      rest = rest.replace(re, '')
    }
  }
  const bare = /^(?:(?:un poco de |algo de |some )?m[uú]sica|music|algo|something|un tema|una canci[oó]n|a song|some music)$/i
  if (bare.test(rest)) return { do: 'play_music', query: '', platform }
  rest = rest.replace(/^(?:m[uú]sica|music|canciones|songs|el tema|la canci[oó]n|the song|un tema|una canci[oó]n|a song)\s+(?:de|del|by|of)\s+/i, '')
  rest = rest.replace(/^(?:m[uú]sica|music)\s+/i, '')
  // "algo de synthwave", "some jazz": the genre is the search
  rest = rest.replace(/^(?:algo de|un poco de|some|a bit of|a little)\s+/i, '')
  return rest ? { do: 'play_music', query: rest, platform } : null
}

function openApp(t: string): Action | null {
  const m = t.match(
    /^(?:abr[ií](?:me|le|nos)?|abrir|open|launch|start|lanz[aá](?:me)?|inici[aá](?:me)?|ejecut[aá](?:me)?|entr[aá] a|and[aá] a|go to|ir a)\s+(?:(?:la\s+)?(?:app|aplicaci[oó]n)(?:\s+de)?\s+|el\s+|la\s+|los\s+|las\s+|the\s+|mi\s+|my\s+)?(.+)$/i
  )
  if (!m) return null
  const app = m[1].trim()
  if (/^https?:\/\/|\.\w{2,}(?:\/|$)/i.test(app)) return { do: 'open_url', url: app }
  return app ? { do: 'open_app', app } : null
}

function search(t: string): Action | null {
  const m = t.match(/^(?:busc[aá](?:me)?|buscar|googlea(?:me)?|google|search(?: for)?|look up)\s+(?:en google\s+)?(.+)$/i)
  return m ? { do: 'search', query: m[1].trim() } : null
}

function navigate(t: string): Action | null {
  const m = t.match(/^(?:llev[aá]me a|c[oó]mo llego a|navegar a|naveg[aá] a|ruta a|navigate to|take me to|directions to)\s+(.+)$/i)
  return m ? { do: 'navigate', place: m[1].trim() } : null
}

function call(t: string): Action | null {
  const m = t.match(/^(?:llam[aá](?:le)?(?: a)?|call|marc[aá](?:le)?(?: a)?)\s+([\d +()-]{5,})$/i)
  return m ? { do: 'call', number: m[1] } : null
}

// Built from regex literals (.source) so no backslash has to be escaped twice
const PC_WORD = /(?:(?:la|mi|el|tu|my|the|your)\s+)?(?:compu(?:tadora)?|pc|computer|notebook|laptop|desktop|escritorio|ordenador)/.source
const PHONE_WORD = /(?:(?:el|mi|tu|my|the|your)\s+)?(?:celu(?:lar)?|tel[eé]fono|phone|m[oó]vil)/.source
const GO_VERB = /(?:and[aá](?:te)?|ve(?:te)?|v[aá]|pas[aá](?:te)?|salt[aá]|metete|go|jump|move|hop|head)/.source
const TO = /(?:\s+(?:a|al|a\s+la|para|para\s+la|over\s+to|to|into))?/.source
const BACK_VERB = /(?:ven[ií]|veni|volv[eé]|vuelve|regres[aá]|come\s+back|come\s+here|get\s+back|back)(?:\s+(?:ac[aá]|aqu[ií]|here))?/.source

/** "Go to my PC": she moves there and stays */
const GO_PC = new RegExp(`^${GO_VERB}${TO}\\s+${PC_WORD}$`, 'i')
/** "Come back (to my phone)", "go to my phone" */
const GO_PHONE = new RegExp(`^(?:${BACK_VERB}(?:${TO}\\s+${PHONE_WORD})?|${GO_VERB}${TO}\\s+${PHONE_WORD})$`, 'i')
// Word edges that know accented letters (JavaScript's \b doesn't: "qué", "mirá" would never match)
const W0 = /(?<![\p{L}\p{N}_])/u.source
const W1 = /(?![\p{L}\p{N}_])/u.source
const words = (alts: string): RegExp => new RegExp(`${W0}(?:${alts})${W1}`, 'iu')

const SCREENSHOT = words(/captura|screenshot|pantallazo|screen\s*shot/.source)
const LIVE = words(/en\s+vivo|en\s+directo|live|stream|transmit[ií]|qu[eé]\s+(?:est[aá]\s+)?pasa(?:ndo)?|what'?s\s+(?:going\s+on|happening)/.source)
const SCREEN_WORD = words(/compu(?:tadora)?|pc|computer|pantalla|screen|escritorio|desktop|monitor/.source)
const SCREEN_ONLY = words(/pantalla|screen|escritorio|desktop|monitor/.source)
const SHOW = words(/mostr[aá]me|muestrame|mostrame|show\s+me|let\s+me\s+see|quiero\s+ver|ver|see|watch|mir[aá]|look\s+at/.source)
const GRAB = words(/sac[aá](?:me)?|tom[aá](?:me)?|mand[aá](?:me)?|hac[eé](?:me)?|take|send|grab|get/.source)
const ASK_WHAT = new RegExp(`${W0}(?:qu[eé]|what)${W1}.{0,30}${W0}(?:pantalla|screen|compu(?:tadora)?|pc|computer)${W1}`, 'iu')
const OPEN_VERB = words(/abr[ií]\w*|open|pon[eé]\w*|play/.source)
/** "Update yourself" */
const UPDATE = /^(?:actualiz[aá]te|actualizate|update(?:\s+(?:yourself|capri))?|busc[aá]\s+actualizaciones|check\s+for\s+updates|hay\s+(?:una\s+)?(?:actualizaci[oó]n|versi[oó]n\s+nueva))$/i
/** Things that only make sense on the PC even when the user didn't say "on my PC" */
const PC_ONLY = words(
  /minecraft|fortnite|valorant|league\s+of\s+legends|league|lol|steam|cyberpunk|champ\s*select|selecci[oó]n\s+de\s+campe[oó]n|campe[oó]n|champion|pickea(?:me)?|pickeá|piquea|pick|banea(?:me)?|baneá|ban|auto\s*accept|auto\s*aceptar|acept[aá]\s+(?:la\s+)?partida|busc[aá]\s+(?:una\s+)?partida|find\s+a\s+match|queue\s+up/.source
)
/** "Show me my PC", "can you show me my computer", "mostrame la compu": the whole request is that */
const SHOW_PC = new RegExp(
  `^(?:(?:can|could)\\s+you\\s+|pod[eé]s\\s+|me\\s+)?${/(?:mostr[aá]me|muestrame|mostrame|mostrar|show(?:\s+me)?|let\s+me\s+see|quiero\s+ver|ver|see|mir[aá])/.source}\\s+(?:me\\s+)?(?:(?:my|mi|la|el|the|tu|your)\\s+)?(?:pc|compu(?:tadora)?|computer|ordenador)$`,
  'iu'
)

// "Send me the file called X", "mandame el archivo X", "pasame el pdf de X"
const SEND_VERB = /(?:mand[aá]|pas[aá]|envi[aá]|tra[eé]|send|give|share|get|bring)(?:me|melo|mela|nos)?/.source
const FILE_NAMED = new RegExp(`${W0}${SEND_VERB}${W1}.*?${W0}(?:que\\s+se\\s+llama|llamad[oa]|called|named|de\\s+nombre)${W1}\\s+["“']?(.+?)["”']?$`, 'iu')
const FILE_WORD = new RegExp(
  `${W0}${SEND_VERB}${W1}\\s+(?:me\\s+)?(?:(?:el|la|los|las|un|una|the|my|mi|ese|esa|that|this|a)\\s+)?(?:archivo|file|documento|document|pdf|foto|photo|imagen|image|video)\\s+["“']?(.+?)["”']?$`,
  'iu'
)
const FROM_PC = /(?:^|\s+)(?:de|desde|del|from|on|en)\s+(?:(?:la|mi|el|my|the)\s+)?(?:pc|compu(?:tadora)?|computer|escritorio|desktop)\s*$/iu

// "Send me the post.txt", "send me notes from my desktop": no "file" word, but a file name or the PC
const SEND_THING = new RegExp(`^${SEND_VERB}${W1}\\s+(?:me\\s+)?(?:(?:el|la|los|las|the|my|mi|ese|esa|that|this)\\s+)?(.+)$`, 'iu')
const HAS_EXTENSION = /\.[a-z0-9]{2,5}$/i

/** The name of the file asked for, if this is a request for one */
function fileRequest(raw: string): string | null {
  const m = raw.match(FILE_NAMED) || raw.match(FILE_WORD)
  let name = m ? m[1] : null
  if (!name) {
    const t = raw.match(SEND_THING)
    const thing = t?.[1]?.trim() || ''
    // Only when it's clearly a file: a name with an extension, or taken "from my PC/desktop"
    if (thing && (HAS_EXTENSION.test(thing.replace(FROM_PC, '').trim()) || FROM_PC.test(thing))) name = thing
  }
  if (!name) return null
  name = name
    .replace(FROM_PC, '')
    .replace(/^(?:de|del|of|sobre|about)\s+/iu, '')
    .trim()
  return name.length >= 2 ? name : null
}

// Power: "apagá la compu", "restart my PC", "bloqueá la compu", "cancelá el apagado"
const PC_NOUN = /(?:pc|compu(?:tadora)?|computer|ordenador|notebook|laptop|desktop)/.source
const powerRe = (verbs: string): RegExp => new RegExp(`${W0}(?:${verbs})${W1}.{0,25}${W0}${PC_NOUN}${W1}`, 'iu')
const POWER: [RegExp, 'shutdown' | 'restart' | 'sleep' | 'lock'][] = [
  [powerRe(/reinici[aá](?:me)?|restart|reboot/.source), 'restart'],
  [powerRe(/suspend[eé](?:me)?|dorm[ií]|hibern[aá]|put|sleep/.source), 'sleep'],
  [powerRe(/bloque[aá](?:me)?|lock/.source), 'lock'],
  [powerRe(/apag[aá](?:me)?|apagar|shut\s*down|turn\s+off|power\s+off/.source), 'shutdown']
]
const POWER_CANCEL = new RegExp(`${W0}(?:cancel[aá]|frena|fren[aá]|par[aá]|cancel|stop|abort)${W1}.{0,20}${W0}(?:apagado|reinicio|shutdown|restart|apagar)${W1}`, 'iu')

function powerRequest(raw: string): Action | null {
  if (POWER_CANCEL.test(raw)) return { do: 'pc_power', action: 'cancel' }
  for (const [re, action] of POWER) {
    // "put my PC to sleep" needs "sleep" in it: "put" alone means many things
    if (re.test(raw) && (action !== 'sleep' || /sleep|dorm|suspend|hibern/i.test(raw))) return { do: 'pc_power', action }
  }
  return null
}

/** A phone command, or a PC task when the user said "on my PC" (with no PC paired she says how to pair one) */
export function parseCommand(text: string): Action | null {
  const raw = clean(text)
  if (!raw) return null
  if (UPDATE.test(raw)) return { do: 'update' }
  if (GO_PC.test(raw)) return { do: 'go_pc' }
  if (GO_PHONE.test(raw)) return { do: 'go_phone' }
  if (SCREEN_WORD.test(raw) && LIVE.test(raw)) return { do: 'pc_live' }
  if (SCREENSHOT.test(raw) && (SCREEN_WORD.test(raw) || GRAB.test(raw))) return { do: 'pc_screenshot' }
  // "Can you see my screen?", "show me my screen": the PC's, live
  if (SHOW.test(raw) && SCREEN_ONLY.test(raw)) return { do: 'pc_live' }
  // "What's on my screen?", "what am I doing on the PC?": a look at it
  if (ASK_WHAT.test(raw) && !OPEN_VERB.test(raw)) return { do: 'pc_screenshot' }
  if (SHOW_PC.test(raw)) return { do: 'pc_live' }
  const power = powerRequest(raw)
  if (power) return power
  const file = fileRequest(raw)
  if (file) return { do: 'pc_file', name: file }
  // Game controls and PC-only things: straight to her desktop agent, quick, without a visit
  if (PC_ONLY.test(raw)) return { do: 'pc_ask', text: raw }
  if (PC_PHRASE.test(raw)) {
    const task = clean(raw.replace(PC_PHRASE, ' ').replace(/\s{2,}/g, ' '))
    return task ? { do: 'pc', task } : null
  }
  return timer(raw) || alarm(raw) || navigate(raw) || call(raw) || search(raw) || music(raw) || openApp(raw)
}

export function mentionsPc(text: string): boolean {
  return PC_PHRASE.test(text)
}
