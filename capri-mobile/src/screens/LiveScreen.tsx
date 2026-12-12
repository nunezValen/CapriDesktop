import React, { useEffect, useState } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native'
import { Image } from 'expo-image'
import { SafeAreaView } from 'react-native-safe-area-context'
import { link } from '../link/client'
import { useT } from '../i18n'
import { cp, fonts } from '../theme'
import { CpFrame, CpLabel, Scanlines } from '../ui/Cp'

/** The PC's screen, live: Capri Desktop sends a frame every half second while this is open */
export function LiveScreen({ onClose }: { onClose: () => void }): React.JSX.Element {
  const t = useT()
  const [frame, setFrame] = useState<{ uri: string; ratio: number } | null>(null)
  const [fps, setFps] = useState(0)
  const pc = (link.pcName || 'PC').toUpperCase()

  useEffect(() => {
    let count = 0
    const off = link.onScreenFrame((f) => {
      count++
      setFrame({ uri: `data:image/jpeg;base64,${f.data}`, ratio: f.width / Math.max(1, f.height) })
    })
    const meter = setInterval(() => {
      setFps(count)
      count = 0
    }, 1000)
    try {
      link.startScreen(10)
    } catch {}
    return () => {
      off()
      clearInterval(meter)
      link.stopScreen()
    }
  }, [])

  return (
    <View style={styles.root}>
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        <Scanlines />
        <View style={styles.bar}>
          <View style={styles.liveDot} />
          <CpLabel style={{ color: cp.red, flex: 1 }}>{t('live_title', { pc })}</CpLabel>
          <CpLabel>{fps} fps</CpLabel>
        </View>
        <View style={styles.body}>
          {frame ? (
            <CpFrame tone="active" style={styles.frame}>
              <Image
                source={{ uri: frame.uri }}
                style={{ width: '100%', aspectRatio: frame.ratio }}
                contentFit="contain"
                transition={0}
                // Shown: the PC can send the next frame (one at a time, so the phone is never flooded)
                onDisplay={() => link.ackScreen()}
                onLoad={() => link.ackScreen()}
                onError={() => link.ackScreen()}
              />
            </CpFrame>
          ) : (
            <View style={styles.waiting}>
              <ActivityIndicator color={cp.yellow} />
              <Text style={styles.waitText}>{t('live_waiting', { pc })}</Text>
            </View>
          )}
        </View>
        <Pressable onPress={onClose} style={({ pressed }) => [styles.close, { opacity: pressed ? 0.7 : 1 }]}>
          <CpFrame tone="solid" cut={9} style={styles.closeInner}>
            <Text style={styles.closeText}>{t('live_close')}</Text>
          </CpFrame>
        </Pressable>
      </SafeAreaView>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: cp.bg, zIndex: 20 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 20, height: 48 },
  liveDot: { width: 8, height: 8, backgroundColor: cp.red },
  body: { flex: 1, justifyContent: 'center', paddingHorizontal: 8 },
  frame: { padding: 4 },
  waiting: { alignItems: 'center', gap: 12 },
  waitText: { fontFamily: fonts.mono, fontSize: 12, color: cp.muted },
  close: { margin: 20 },
  closeInner: { paddingVertical: 13, alignItems: 'center' },
  closeText: { fontFamily: fonts.uiBold, fontSize: 15, letterSpacing: 2.2, textTransform: 'uppercase', color: '#140808' }
})
