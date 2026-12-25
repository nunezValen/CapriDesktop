import React, { useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Animated, Easing, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View, type ScrollViewInstance } from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import * as Haptics from 'expo-haptics'
import Svg, { Circle, Path, Rect } from 'react-native-svg'
import { handleUserText, type AgentHooks } from '../brain/agent'
import { GlitchCapri, type CapriMood, type CapriPhase } from '../capri/GlitchCapri'
import { playSfx } from '../capri/sfx'
import { link, type LinkState } from '../link/client'
import type { ChatTurn, Presence } from '../link/protocol'
import { getPresence, onPresenceChange, setPresence } from '../store/presence'
import { useSettings } from '../store/settings'
import { tr, useT, type Lang, type MessageKey } from '../i18n'
import { Image } from 'expo-image'
import { LiveScreen } from './LiveScreen'
import { saveVoiceShare } from '../voice/voice'
import { openFile, sizeLabel, type SavedFile } from '../files/received'
import { onPending, takePending } from '../store/pendingPrompt'
import { cp, fonts } from '../theme'
import { CpFrame, CpInput, CpLabel } from '../ui/Cp'
import { Screen } from '../ui/Screen'
import { speakLine as speak, stopVoice as stopSpeaking } from '../voice/voice'
import { useMic } from '../voice/useMic'

interface LogLine {
  id: number
  who: 'me' | 'her'
  text: string
  image?: { uri: string; width: number; height: number }
  /** A file she brought from the PC */
  file?: SavedFile
}

const GREETED_ITEM = 'capri.greeted'
const MAX_LOG = 40
const MAX_HISTORY = 16

const LINK_LABEL: Record<LinkState, MessageKey> = {
  online: 'link_online',
  offline: 'link_offline',
  connecting: 'link_connecting',
  unpaired: 'link_none'
}

function useLinkState(): LinkState {
  const [state, setState] = useState<LinkState>(link.getState())
  useEffect(() => link.onState(setState), [])
  return state
}

/** Her home on the phone: Capri, what she just said, the chat, the mic, and where she is when she's on the PC */
export function Home({ onSettings }: { onSettings: () => void }): React.JSX.Element {
  const t = useT()
  const { settings } = useSettings()
  const { width } = useWindowDimensions()
  const linkState = useLinkState()

  const [phase, setPhase] = useState<CapriPhase>('here')
  const [mood, setMood] = useState<CapriMood>('standing')
  const [say, setSay] = useState('')
  const [log, setLog] = useState<LogLine[]>([])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [pcLines, setPcLines] = useState<string[]>([])
  const [pcTask, setPcTask] = useState('')
  const [presence, setPresenceState] = useState<Presence>(getPresence())
  const [live, setLive] = useState(false)
  const [viewing, setViewing] = useState<LogLine['image'] | null>(null)
  useEffect(() => onPresenceChange(setPresenceState), [])
  // Moved from somewhere else (Settings, the PC): she glitches out of or into the phone to match
  const phaseRef = useRef<CapriPhase>('here')
  useEffect(() => {
    if (presence === 'pc' && phaseRef.current === 'here') void glitchOut()
    if (presence === 'phone' && phaseRef.current === 'gone') {
      void glitchIn().then(() => sayLine(tr(settings.lang, 'pres_cameFromPc', { pc: link.pcName || 'PC' }), 'happy'))
    }
  }, [presence])
  // Opened while she lives on the PC: no Capri on the phone, the "she's on the PC" panel instead
  useEffect(() => {
    if (getPresence() === 'pc') {
      phaseRef.current = 'gone'
      setPhase('gone')
    }
  }, [])

  const history = useRef<ChatTurn[]>([])
  const nextId = useRef(1)
  const phaseWaiter = useRef<{ phase: CapriPhase; resolve: () => void } | null>(null)
  const logScroll = useRef<ScrollViewInstance>(null)
  const restMood = useRef<CapriMood>('standing')

  // Happy and curious are reactions (happy is a close-up clip, like on the desktop): she goes back to standing
  useEffect(() => {
    if (mood !== 'happy' && mood !== 'curious') return
    const id = setTimeout(() => setMood('standing'), mood === 'happy' ? 3500 : 5000)
    return () => clearTimeout(id)
  }, [mood])

  // Smaller than before: the chat below is the main thing now
  const capriSize = Math.min(width * 0.5, 220)
  const nameVar = settings.name ? `, ${settings.name}` : ''

  const addLog = (who: LogLine['who'], line: string, image?: LogLine['image'], file?: SavedFile): void => {
    if (!line && !image && !file) return
    setLog((l) => [...l, { id: nextId.current++, who, text: line, image, file }].slice(-MAX_LOG))
  }

  /** She says a line: bubble, log, voice; she talks while the voice plays. Resolves when it's said */
  const sayLine = useCallback(
    (line: string, after: CapriMood = 'standing', lang?: Lang): Promise<void> =>
      new Promise<void>((resolve) => {
        if (!line) return resolve()
        setSay(line)
        addLog('her', line)
        restMood.current = after
        // She lives on the PC: the phone only shows what she says there, it doesn't speak
        if (getPresence() === 'pc') {
          setTimeout(resolve, 300)
          return
        }
        // Her real voice, or the blip sound when the voice is off (never both)
        if (!settings.voice) playSfx('blip', 0.35)
        if (settings.voice) {
          setMood('talking')
          void speak(line, lang ?? settings.lang, () => {
            setMood(restMood.current)
            resolve()
          })
        } else {
          setMood(after)
          setTimeout(resolve, Math.min(2500, 600 + line.length * 35))
        }
      }),
    [settings.voice, settings.lang]
  )

  // Hello once per launch; the very first time she introduces herself
  useEffect(() => {
    let cancelled = false
    void AsyncStorage.getItem(GREETED_ITEM).then((seen) => {
      if (cancelled) return
      if (getPresence() === 'phone') void sayLine(t(seen ? 'hello_back' : 'hello_first', { name: nameVar }), 'standing')
      if (!seen) void AsyncStorage.setItem(GREETED_ITEM, '1')
    })
    return () => {
      cancelled = true
      stopSpeaking()
    }
  }, [])

  const waitPhase = (target: CapriPhase): Promise<void> =>
    new Promise((resolve) => {
      phaseWaiter.current = { phase: target, resolve }
    })

  useEffect(() => {
    phaseRef.current = phase
  }, [phase])

  const onPhaseDone = (done: CapriPhase): void => {
    if (done === 'leaving') setPhase('gone')
    if (done === 'arriving') setPhase('here')
    const waiter = phaseWaiter.current
    if (waiter && waiter.phase === done) {
      phaseWaiter.current = null
      waiter.resolve()
    }
  }

  /** She moves out of or into the phone, with the glitch */
  const glitchOut = async (): Promise<void> => {
    phaseRef.current = 'leaving'
    stopSpeaking()
    setSay('')
    setMood('standing')
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
    const left = waitPhase('leaving')
    setPhase('leaving')
    await left
  }
  const glitchIn = async (): Promise<void> => {
    phaseRef.current = 'arriving'
    const back = waitPhase('arriving')
    setPhase('arriving')
    await back
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
  }

  // Capri Desktop knows where she is; it says so on every connection and when she's moved from the PC
  useEffect(() => {
    // The PC went away while she lived there: she comes back to the phone
    let lostTimer: ReturnType<typeof setTimeout> | null = null
    const offState = link.onState((st) => {
      if (lostTimer) clearTimeout(lostTimer)
      lostTimer = null
      if (st === 'online' || getPresence() !== 'pc') return
      lostTimer = setTimeout(
        () => {
          if (link.getState() === 'online' || getPresence() !== 'pc') return
          setPresence('phone')
          void glitchIn().then(() => sayLine(tr(settings.lang, 'pres_pcGone', { pc: link.pcName || 'PC' }), 'curious'))
        },
        st === 'unpaired' ? 0 : 8000
      )
    })
    return () => {
      offState()
      if (lostTimer) clearTimeout(lostTimer)
    }
  }, [settings.lang, sayLine])

  const hooks: AgentHooks = {
    presence: getPresence,
    announce: async (line, lang) => {
      // Said in full before she goes (the voice takes a moment to be made; only a stuck one is cut)
      await Promise.race([sayLine(line, 'standing', lang), new Promise<void>((done) => setTimeout(done, 15000))])
    },
    movePresence: async (where, lang) => {
      if (where === 'pc') {
        await glitchOut()
        try {
          link.setPresence('pc', lang)
        } catch {}
        setPresence('pc')
      } else {
        try {
          link.setPresence('phone', lang)
        } catch {}
        setPresence('phone')
        await glitchIn()
      }
    },
    openLive: () => setLive(true),
    leaveForPc: async (task) => {
      stopSpeaking()
      setPcTask(task)
      setPcLines([])
      setSay('')
      // She leaves as herself, not as the thinking eye
      setMood('standing')
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
      const left = waitPhase('leaving')
      setPhase('leaving')
      await left
    },
    pcProgress: (line) => setPcLines((l) => [...l, line].slice(-4)),
    backFromPc: async () => {
      const back = waitPhase('arriving')
      setPhase('arriving')
      await back
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
    }
  }

  /** The button on the "she's on the PC" panel */
  const bringBack = async (): Promise<void> => {
    if (busy || getPresence() === 'phone') return
    setBusy(true)
    try {
      await hooks.movePresence('phone', settings.lang)
      await sayLine(t('pres_back', { pc: link.pcName || 'PC' }), 'happy')
    } finally {
      setBusy(false)
    }
  }

  const send = async (raw: string): Promise<void> => {
    const line = raw.trim()
    if (!line || busy) return
    setText('')
    stopSpeaking()
    addLog('me', line)
    setBusy(true)
    setMood('thinking')
    try {
      const reply = await handleUserText(line, history.current, hooks)
      history.current = [...history.current, { role: 'user' as const, content: line }, { role: 'assistant' as const, content: reply.say }].slice(-MAX_HISTORY)
      // Unless she lives on the PC now, she ends up on the phone
      if (getPresence() === 'phone') setPhase((p) => (p === 'here' ? p : 'arriving'))
      if (reply.image) addLog('her', '', { uri: `data:image/jpeg;base64,${reply.image.data}`, width: reply.image.width, height: reply.image.height })
      if (reply.file) addLog('her', '', undefined, reply.file)
      void sayLine(reply.say, reply.mood === 'sleep' ? 'sleep' : reply.mood === 'happy' ? 'happy' : reply.mood === 'curious' ? 'curious' : 'standing', reply.lang)
    } finally {
      setBusy(false)
    }
  }

  const mic = useMic(settings.lang, (heard) => void send(heard))

  // "Try" in Help: what it suggested is said as soon as the chat is back
  useEffect(() => {
    const run = (): void => {
      const text = takePending()
      if (text) setTimeout(() => void send(text), 400)
    }
    run()
    return onPending(run)
  }, [])

  useEffect(() => {
    if (mic.problem) void sayLine(t(mic.problem === 'denied' ? 'mic_denied' : 'mic_unavailable'), 'curious')
  }, [mic.problem])

  useEffect(() => {
    const id = setTimeout(() => logScroll.current?.scrollToEnd({ animated: true }), 60)
    return () => clearTimeout(id)
  }, [log.length, busy, mic.listening])

  const away = phase === 'gone' || phase === 'leaving'
  const livesOnPc = presence === 'pc'
  const pcName = link.pcName || 'PC'

  return (
    <Screen
      tag={away ? 'remote' : 'online'}
      right={
        <View style={styles.barRight}>
          <LinkChip state={linkState} label={t(LINK_LABEL[linkState])} />
          <Pressable onPress={onSettings} hitSlop={10} accessibilityLabel={t('set_title')}>
            <GearIcon />
          </Pressable>
        </View>
      }
    >
      <View style={styles.stage}>
        <View style={{ width: capriSize, height: capriSize, alignItems: 'center', justifyContent: 'center' }}>
          <GlitchCapri mood={busy && phase === 'here' && mood !== 'talking' ? 'thinking' : mood} phase={phase} size={capriSize} onPhaseDone={onPhaseDone} />
          {phase === 'gone' && !livesOnPc && <AwayPanel title={t('pc_away', { pc: pcName.toUpperCase() })} task={pcTask} lines={pcLines} working={t('pc_working')} />}
          {phase === 'gone' && livesOnPc && (
            <PresencePanel
              title={t('pres_onPc', { pc: pcName.toUpperCase() })}
              sub={busy ? pcLines[pcLines.length - 1] || t('pc_working') : say || t('pres_onPcSub')}
              button={t('pres_bring')}
              disabled={busy}
              onBring={() => void bringBack()}
            />
          )}
        </View>

      </View>

      {/* The chat: her messages on the left in red, yours on the right in cyan */}
      <ScrollView ref={logScroll} style={styles.log} contentContainerStyle={styles.chat}>
        {log.length <= 1 && <Text style={styles.tip}>{t(link.isPaired() ? 'tip_pc' : 'tip_phone')}</Text>}
        {log.map((l) => (
          <View key={l.id} style={[styles.row, l.who === 'me' ? styles.rowMe : styles.rowHer]}>
            <CpFrame tone={l.who === 'me' ? 'user' : 'active'} cut={9} style={[styles.msg, l.image && styles.msgImage]}>
              <CpLabel style={{ color: l.who === 'me' ? cp.cyan : cp.redDim }}>{l.who === 'me' ? '// you' : '// capri'}</CpLabel>
              {l.file ? (
                <Pressable
                  onPress={() =>
                    void openFile(l.file as SavedFile).then((ok) => {
                      if (!ok) void sayLine(t('file_openFail'), 'curious')
                    })
                  }
                  style={({ pressed }) => [styles.fileRow, { opacity: pressed ? 0.7 : 1 }]}
                >
                  <FileIcon />
                  <View style={{ flexShrink: 1 }}>
                    <Text style={styles.fileName} numberOfLines={2}>
                      {l.file.name}
                    </Text>
                    <Text style={styles.fileMeta}>{sizeLabel(l.file.size)}</Text>
                  </View>
                </Pressable>
              ) : l.image ? (
                <Pressable onPress={() => setViewing(l.image)}>
                  <Image source={{ uri: l.image.uri }} style={[styles.shot, { aspectRatio: l.image.width / Math.max(1, l.image.height) }]} contentFit="contain" />
                </Pressable>
              ) : (
                <Text style={[styles.msgText, l.who === 'me' && styles.msgTextMe]}>{l.text}</Text>
              )}
            </CpFrame>
          </View>
        ))}
        {mic.listening && (
          <View style={[styles.row, styles.rowMe]}>
            <CpFrame tone="user" cut={9} style={styles.msg}>
              <CpLabel style={{ color: cp.yellow }}>// mic</CpLabel>
              <Text style={[styles.msgText, { color: cp.muted }]}>{mic.partial || t('home_listening')}</Text>
            </CpFrame>
          </View>
        )}
        {busy && !mic.listening && (
          <View style={[styles.row, styles.rowHer]}>
            <CpFrame tone="idle" cut={9} style={styles.msg}>
              <CpLabel>// capri</CpLabel>
              <ActivityIndicator color={cp.red} size="small" style={{ alignSelf: 'flex-start', marginTop: 4 }} />
            </CpFrame>
          </View>
        )}
      </ScrollView>

      <View style={styles.inputRow}>
        <View style={{ flex: 1 }}>
          <CpInput
            value={text}
            onChangeText={setText}
            placeholder={mic.listening ? t('home_listening') : t('home_placeholder')}
            returnKeyType="send"
            onSubmitEditing={() => void send(text)}
            editable={!mic.listening}
            blurOnSubmit={false}
            // On a computer (the browser preview) the keyboard is the main way in: ready to type
            autoFocus={Platform.OS === 'web'}
          />
        </View>
        {text.trim() ? (
          <Pressable onPress={() => void send(text)} disabled={busy} style={({ pressed }) => ({ opacity: busy ? 0.4 : pressed ? 0.7 : 1 })}>
            <CpFrame tone="solid" cut={9} style={styles.roundBtn}>
              {busy ? <ActivityIndicator color="#140808" size="small" /> : <SendIcon />}
            </CpFrame>
          </Pressable>
        ) : (
          <MicButton
            listening={mic.listening}
            disabled={busy || (away && !livesOnPc)}
            label={t('home_hold')}
            onDown={() => {
              stopSpeaking()
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
              void mic.start()
            }}
            onUp={mic.stop}
          />
        )}
      </View>
      {live && <LiveScreen onClose={() => setLive(false)} />}
      {!!viewing && (
        <Pressable style={styles.viewer} onPress={() => setViewing(null)}>
          <Image source={{ uri: viewing.uri }} style={{ width: '100%', aspectRatio: viewing.width / Math.max(1, viewing.height) }} contentFit="contain" />
        </Pressable>
      )}
    </Screen>
  )
}

/** She lives on the PC: what's left on the phone, and the way to call her back */
function PresencePanel({ title, sub, button, disabled, onBring }: { title: string; sub: string; button: string; disabled: boolean; onBring: () => void }): React.JSX.Element {
  return (
    <View style={StyleSheet.absoluteFill}>
      <View style={styles.awayWrap}>
        <CpFrame tone="warn" style={styles.away}>
          <CpLabel style={{ color: cp.yellow }}>// remote</CpLabel>
          <Text style={styles.awayTitle}>{title}</Text>
          <Text style={styles.presSub} numberOfLines={5}>
            {sub}
          </Text>
          <Pressable onPress={onBring} disabled={disabled} style={({ pressed }) => ({ opacity: disabled ? 0.4 : pressed ? 0.7 : 1, marginTop: 6 })}>
            <CpFrame tone="solid" cut={8} style={styles.bringBtn}>
              <Text style={styles.bringText}>{button}</Text>
            </CpFrame>
          </Pressable>
        </CpFrame>
      </View>
    </View>
  )
}

function LinkChip({ state, label }: { state: LinkState; label: string }): React.JSX.Element {
  const color = state === 'online' ? cp.cyan : state === 'connecting' ? cp.yellow : state === 'offline' ? cp.red : cp.redDim
  return (
    <View style={styles.chip}>
      <View style={[styles.chipDot, { backgroundColor: color }]} />
      <Text style={[styles.chipText, { color }]}>{label}</Text>
    </View>
  )
}

/** What's left on the phone while she's on the PC: where she went, what she was asked, what she's doing */
function AwayPanel({ title, task, lines, working }: { title: string; task: string; lines: string[]; working: string }): React.JSX.Element {
  const sweep = useRef(new Animated.Value(0)).current
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(sweep, { toValue: 1, duration: 1400, easing: Easing.inOut(Easing.quad), useNativeDriver: true }))
    loop.start()
    return () => loop.stop()
  }, [])
  const x = sweep.interpolate({ inputRange: [0, 1], outputRange: [-80, 240] })
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <View style={styles.awayWrap}>
        <CpFrame tone="warn" style={styles.away}>
          <CpLabel style={{ color: cp.yellow }}>// remote session</CpLabel>
          <Text style={styles.awayTitle}>{title}</Text>
          {!!task && (
            <Text style={styles.awayTask} numberOfLines={2}>
              {'> '}
              {task}
            </Text>
          )}
          <View style={styles.busyTrack}>
            <Animated.View style={[styles.busyBar, { transform: [{ translateX: x }] }]} />
          </View>
          {(lines.length ? lines : [working]).map((l, i) => (
            <Text key={`${i}-${l}`} style={styles.awayLine} numberOfLines={1}>
              {l}
            </Text>
          ))}
        </CpFrame>
      </View>
    </View>
  )
}

function MicButton({ listening, disabled, label, onDown, onUp }: { listening: boolean; disabled: boolean; label: string; onDown: () => void; onUp: () => void }): React.JSX.Element {
  const pulse = useRef(new Animated.Value(0)).current
  useEffect(() => {
    if (!listening) {
      pulse.setValue(0)
      return
    }
    const loop = Animated.loop(Animated.timing(pulse, { toValue: 1, duration: 900, easing: Easing.out(Easing.quad), useNativeDriver: true }))
    loop.start()
    return () => loop.stop()
  }, [listening])
  return (
    <Pressable onPressIn={onDown} onPressOut={onUp} disabled={disabled} accessibilityLabel={label} style={{ opacity: disabled ? 0.4 : 1 }}>
      {listening && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.micRing,
            { opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.7, 0] }), transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.6] }) }] }
          ]}
        />
      )}
      <CpFrame tone={listening ? 'solid' : 'active'} cut={9} style={styles.roundBtn}>
        <MicIcon color={listening ? '#140808' : cp.red} />
      </CpFrame>
    </Pressable>
  )
}

/** Icons sit in a View: on the web a bare svg would be painted under the frame's absolute background */
function MicIcon({ color }: { color: string }): React.JSX.Element {
  return (
    <View>
      <Svg width={22} height={22} viewBox="0 0 24 24">
        <Rect x={9} y={3} width={6} height={11} rx={3} fill={color} />
        <Path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7" stroke={color} strokeWidth={2} fill="none" strokeLinecap="square" />
      </Svg>
    </View>
  )
}

function SendIcon(): React.JSX.Element {
  return (
    <View>
      <Svg width={20} height={20} viewBox="0 0 24 24">
        <Path d="M3 4l18 8-18 8 3-8-3-8zM6 12h8" stroke="#140808" strokeWidth={2.2} fill="none" strokeLinejoin="miter" />
      </Svg>
    </View>
  )
}

function FileIcon(): React.JSX.Element {
  return (
    <View>
      <Svg width={28} height={32} viewBox="0 0 24 28">
        <Path d="M3 1h12l6 6v20H3z" stroke={cp.red} strokeWidth={1.6} fill="none" />
        <Path d="M15 1v6h6M7 14h10M7 18h10M7 22h6" stroke={cp.red} strokeWidth={1.6} fill="none" />
      </Svg>
    </View>
  )
}

function GearIcon(): React.JSX.Element {
  return (
    <Svg width={22} height={22} viewBox="0 0 24 24">
      <Path
        d="M12 2.5l2 2.2 2.9-.6.9 2.8 2.8.9-.6 2.9 2.2 2-2.2 2 .6 2.9-2.8.9-.9 2.8-2.9-.6-2 2.2-2-2.2-2.9.6-.9-2.8-2.8-.9.6-2.9L1.8 12 4 10l-.6-2.9 2.8-.9.9-2.8 2.9.6z"
        stroke={cp.red}
        strokeWidth={1.5}
        fill="none"
      />
      <Circle cx={12} cy={12} r={3.2} stroke={cp.red} strokeWidth={1.5} fill="none" />
    </Svg>
  )
}

const styles = StyleSheet.create({
  barRight: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  chipDot: { width: 6, height: 6 },
  chipText: { fontFamily: fonts.mono, fontSize: 10, letterSpacing: 1.6 },
  stage: { alignItems: 'center', paddingTop: 10, paddingHorizontal: 20, gap: 10 },
  bubble: { alignSelf: 'stretch', paddingVertical: 10, paddingLeft: 18, paddingRight: 14, gap: 4 },
  bubbleText: { fontFamily: fonts.ui, fontSize: 18, lineHeight: 23, color: cp.text },
  log: { flex: 1, marginTop: 6 },
  chat: { paddingHorizontal: 14, paddingVertical: 8, gap: 10 },
  row: { flexDirection: 'row' },
  rowHer: { justifyContent: 'flex-start', paddingRight: 44 },
  rowMe: { justifyContent: 'flex-end', paddingLeft: 44 },
  msg: { paddingVertical: 8, paddingHorizontal: 12, gap: 3, maxWidth: '100%' },
  msgImage: { width: '100%' },
  msgText: { fontFamily: fonts.ui, fontSize: 16, lineHeight: 21, color: cp.text },
  msgTextMe: { color: '#d7fbff' },
  fileRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
  fileName: { fontFamily: fonts.uiBold, fontSize: 15, color: cp.text },
  fileMeta: { fontFamily: fonts.mono, fontSize: 11, color: cp.muted, marginTop: 2 },
  tip: { fontFamily: fonts.mono, fontSize: 12, color: cp.redDim, letterSpacing: 0.6, textAlign: 'center', marginTop: 4 },
  logLine: { fontFamily: fonts.uiMedium, fontSize: 15, lineHeight: 19 },
  logMe: { color: cp.muted },
  logHer: { color: cp.redHi },
  logWho: { fontFamily: fonts.mono, fontSize: 12, color: cp.redDim },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 20, paddingTop: 8, paddingBottom: 12 },
  roundBtn: { width: 52, height: 52, alignItems: 'center', justifyContent: 'center' },
  micRing: { position: 'absolute', left: 0, top: 0, width: 52, height: 52, borderWidth: 2, borderColor: cp.red },
  awayWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  away: { alignSelf: 'stretch', paddingVertical: 14, paddingHorizontal: 16, gap: 6, overflow: 'hidden' },
  awayTitle: { fontFamily: fonts.uiBold, fontSize: 26, letterSpacing: 2, color: cp.yellow },
  awayTask: { fontFamily: fonts.mono, fontSize: 12, color: cp.text },
  busyTrack: { height: 3, backgroundColor: 'rgba(252, 238, 10, 0.15)', overflow: 'hidden', marginVertical: 4 },
  busyBar: { width: 80, height: 3, backgroundColor: cp.yellow },
  awayLine: { fontFamily: fonts.mono, fontSize: 11, color: cp.muted },
  presSub: { fontFamily: fonts.uiMedium, fontSize: 15, lineHeight: 19, color: cp.text },
  bringBtn: { paddingVertical: 10, alignItems: 'center' },
  bringText: { fontFamily: fonts.uiBold, fontSize: 14, letterSpacing: 2, textTransform: 'uppercase', color: '#140808' },
  shot: { width: '100%', borderWidth: 1, borderColor: cp.redLine, backgroundColor: '#000' },
  viewer: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.94)', justifyContent: 'center', padding: 8 }
})
