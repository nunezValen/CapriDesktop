import { useCallback, useRef, useState } from 'react'
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition'
import { LANG_LOCALES, type Lang } from '../i18n'

export type MicProblem = 'denied' | 'unavailable' | null

/**
 * Hold-to-talk: start() when the button goes down, stop() when it's released; onFinal gets what
 * was heard. Recognition runs on the phone's own engine (Google on Android, Apple on iOS).
 */
export function useMic(lang: Lang, onFinal: (text: string) => void) {
  const [listening, setListening] = useState(false)
  const [partial, setPartial] = useState('')
  const [problem, setProblem] = useState<MicProblem>(null)
  const heard = useRef('')
  /** Segments already final (continuous mode cuts long sentences into several) */
  const settled = useRef('')
  const finished = useRef(false)

  const finish = useCallback(() => {
    if (finished.current) return
    finished.current = true
    const text = heard.current.trim()
    heard.current = ''
    setPartial('')
    if (text) onFinal(text)
  }, [onFinal])

  useSpeechRecognitionEvent('start', () => setListening(true))
  useSpeechRecognitionEvent('end', () => {
    setListening(false)
    finish()
  })
  useSpeechRecognitionEvent('result', (ev) => {
    const text = (ev.results?.[0]?.transcript || '').trim()
    const all = `${settled.current} ${text}`.trim()
    if (ev.isFinal) settled.current = all
    heard.current = all
    setPartial(all)
  })
  useSpeechRecognitionEvent('error', (ev) => {
    setListening(false)
    if (ev.error === 'not-allowed') setProblem('denied')
    else if (ev.error === 'service-not-allowed' || ev.error === 'language-not-supported') setProblem('unavailable')
  })

  const start = useCallback(async () => {
    setProblem(null)
    try {
      const perm = await ExpoSpeechRecognitionModule.requestPermissionsAsync()
      if (!perm.granted) {
        setProblem('denied')
        return
      }
      if (!ExpoSpeechRecognitionModule.isRecognitionAvailable()) {
        setProblem('unavailable')
        return
      }
      heard.current = ''
      settled.current = ''
      finished.current = false
      ExpoSpeechRecognitionModule.start({
        lang: LANG_LOCALES[lang],
        interimResults: true,
        continuous: true,
        addsPunctuation: true
      })
    } catch {
      setProblem('unavailable')
    }
  }, [lang])

  const stop = useCallback(() => {
    try {
      ExpoSpeechRecognitionModule.stop()
    } catch {
      finish()
    }
  }, [finish])

  return { listening, partial, problem, start, stop }
}
