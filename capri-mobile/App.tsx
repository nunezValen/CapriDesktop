import React, { useEffect, useState } from 'react'
import { AppState, Platform, View } from 'react-native'
import { StatusBar } from 'expo-status-bar'
import * as SplashScreen from 'expo-splash-screen'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { KeyboardProvider } from 'react-native-keyboard-controller'
import { useFonts } from 'expo-font'
import { Rajdhani_500Medium, Rajdhani_600SemiBold, Rajdhani_700Bold } from '@expo-google-fonts/rajdhani'
import { ShareTechMono_400Regular } from '@expo-google-fonts/share-tech-mono'
import { canDrawOverlays, onOverlayLine, overlaySupported, startOverlay, stopOverlay } from './modules/capri-apps'
import { getPresence, loadPresence, onPresenceChange, setPresence } from './src/store/presence'
import { loadVoiceShare, saveVoiceShare, speakLine } from './src/voice/voice'
import { overlayLines } from './src/capri/overlayLines'
import { link } from './src/link/client'
import { settingsNow, SettingsProvider, useSettings } from './src/store/settings'
import { Boot } from './src/screens/Boot'
import { Home } from './src/screens/Home'
import { SettingsScreen } from './src/screens/SettingsScreen'
import { Setup } from './src/screens/Setup'
import { cp } from './src/theme'

void SplashScreen.preventAutoHideAsync().catch(() => undefined)

type Page = 'boot' | 'setup' | 'home' | 'settings'

function Root(): React.JSX.Element {
  const { settings, loaded } = useSettings()
  const [linkReady, setLinkReady] = useState(false)
  const [page, setPage] = useState<Page>('boot')
  const [booted, setBooted] = useState(false)

  useEffect(() => {
    void loadVoiceShare()
    // Where she lives is known before anything shows, and every connection keeps the PC in step
    const offWelcome = link.onWelcome((w) => {
      void saveVoiceShare(w.voice)
      // The phone says where she is: with the app open she's here unless she was sent to the PC
      if (w.presence !== getPresence()) {
        try {
          link.setPresence(getPresence(), settingsNow().lang)
        } catch {}
      }
    })
    const offPresence = link.onPresence((where) => setPresence(where))
    void loadPresence()
      .then(() => link.init())
      .catch(() => undefined)
      .finally(() => setLinkReady(true))
    return () => {
      offWelcome()
      offPresence()
    }
  }, [])

  const ready = loaded && linkReady
  useEffect(() => {
    if (ready) void SplashScreen.hideAsync().catch(() => undefined)
  }, [ready])

  // Keep the link to the PC up only while the app is in front
  useEffect(() => {
    if (!linkReady) return
    if (AppState.currentState === 'active') link.start()
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') link.start()
      // Floating over other apps she's still "in the phone": the link to the PC stays up (her voice, moving)
      else if (s === 'background' && !(settingsNow().overlay && overlaySupported && canDrawOverlays())) link.stop()
    })
    return () => sub.remove()
  }, [linkReady])

  // Floating Capri (Android): hidden while the app is open, over everything once it's left
  useEffect(() => {
    if (!overlaySupported || !ready) return
    const sync = (state: string): void => {
      if (!settings.overlay || !settings.setupDone || !canDrawOverlays()) {
        stopOverlay()
        return
      }
      // Only where she lives: when she's on the PC the phone has no Capri floating around
      startOverlay(settings.lang, settings.name, settings.voice, state !== 'active' && getPresence() === 'phone', overlayLines(settings.lang))
    }
    sync(AppState.currentState ?? 'active')
    const sub = AppState.addEventListener('change', sync)
    const offPresence = onPresenceChange(() => sync(AppState.currentState ?? 'active'))
    // What she says while floating, in her real voice
    const offLine = onOverlayLine((text) => {
      if (settingsNow().voice) void speakLine(text, settings.lang)
    })
    return () => {
      sub.remove()
      offPresence()
      offLine()
    }
  }, [ready, settings.overlay, settings.setupDone, settings.lang, settings.name, settings.voice])

  useEffect(() => {
    if (booted && ready && page === 'boot') setPage(settings.setupDone ? 'home' : 'setup')
  }, [booted, ready, page, settings.setupDone])

  if (!ready) return <View style={{ flex: 1, backgroundColor: cp.bg }} />
  if (page === 'boot') return <Boot onDone={() => setBooted(true)} />
  if (page === 'setup')
    return (
      <Setup
        onDone={() => {
          link.start()
          setPage('home')
        }}
      />
    )
  // The chat stays mounted under Settings: going there and back keeps the conversation
  return (
    <View style={{ flex: 1 }}>
      <Home onSettings={() => setPage('settings')} />
      {page === 'settings' && (
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: cp.bg }}>
          <SettingsScreen onClose={() => setPage('home')} onReset={() => setPage('setup')} />
        </View>
      )}
    </View>
  )
}

export default function App(): React.JSX.Element | null {
  const [fontsLoaded] = useFonts({ Rajdhani_500Medium, Rajdhani_600SemiBold, Rajdhani_700Bold, ShareTechMono_400Regular })
  if (!fontsLoaded) return null
  const app = (
    <SafeAreaProvider style={{ backgroundColor: cp.bg }}>
      <StatusBar style="light" />
      <SettingsProvider>
        <Root />
      </SettingsProvider>
    </SafeAreaProvider>
  )
  if (Platform.OS !== 'web') return <KeyboardProvider>{app}</KeyboardProvider>
  // Browser preview: the app in a phone-sized frame
  return (
    <View style={{ flex: 1, backgroundColor: '#050304', alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: 400, height: '100%', maxHeight: 860, borderWidth: 1, borderColor: cp.redLine, overflow: 'hidden' }}>{app}</View>
    </View>
  )
}
