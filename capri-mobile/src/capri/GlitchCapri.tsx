import React, { useEffect, useRef, useState } from 'react'
import { Animated, Easing, StyleSheet, View } from 'react-native'
import { Image } from 'expo-image'
import { cp } from '../theme'
import { playSfx } from './sfx'

export type CapriMood = 'standing' | 'talking' | 'thinking' | 'happy' | 'curious' | 'sleep' | 'working' | 'idle'

const SPRITES: Record<CapriMood, number> = {
  standing: require('../../assets/capri/standing.webp'),
  talking: require('../../assets/capri/talking.webp'),
  thinking: require('../../assets/capri/thinking.webp'),
  happy: require('../../assets/capri/happy.webp'),
  curious: require('../../assets/capri/curious.webp'),
  sleep: require('../../assets/capri/sleep.webp'),
  working: require('../../assets/capri/working.webp'),
  idle: require('../../assets/capri/idle.webp')
}

/**
 * here: on the phone. leaving: tears into glitch slices and collapses like a CRT switching off (she's
 * jumping to the PC). gone: not on the phone. arriving: the same in reverse.
 * Mirrors Capri Desktop's razor-slice glitch and its Minecraft portal (cyberpunk.css).
 */
export type CapriPhase = 'here' | 'leaving' | 'gone' | 'arriving'

const SLICES = [
  { top: 0, h: 0.22 },
  { top: 0.22, h: 0.26 },
  { top: 0.48, h: 0.24 },
  { top: 0.72, h: 0.28 }
]

/** Fixed jumpy offsets per slice: steps(1) keyframes, like the CSS version */
const JUMPS = [
  [-26, 28, -16, 8, -30, 12, 0],
  [26, -28, 16, -8, 22, -14, 0],
  [-18, 22, -10, 30, -6, 4, 0],
  [20, -24, 12, -20, 8, -4, 0]
]

function stepped(values: number[]): { inputRange: number[]; outputRange: number[] } {
  const inputRange: number[] = []
  const outputRange: number[] = []
  values.forEach((v, i) => {
    const a = i / values.length
    const b = (i + 1) / values.length - 0.0001
    inputRange.push(a, b)
    outputRange.push(v, v)
  })
  return { inputRange, outputRange }
}

interface Props {
  mood: CapriMood
  phase: CapriPhase
  size: number
  /** Called when leaving/arriving finishes */
  onPhaseDone?: (phase: CapriPhase) => void
}

export function GlitchCapri({ mood, phase, size, onPhaseDone }: Props): React.JSX.Element {
  const burst = useRef(new Animated.Value(1)).current
  const crt = useRef(new Animated.Value(phase === 'gone' || phase === 'arriving' ? 0 : 1)).current
  const [glitching, setGlitching] = useState(false)
  const lastMood = useRef(mood)
  const doneRef = useRef(onPhaseDone)
  doneRef.current = onPhaseDone

  const runBurst = (ms: number): Promise<void> =>
    new Promise((resolve) => {
      setGlitching(true)
      burst.setValue(0)
      Animated.timing(burst, { toValue: 1, duration: ms, easing: Easing.linear, useNativeDriver: true }).start(() => {
        setGlitching(false)
        resolve()
      })
    })

  // Every avatar change glitches, like on the desktop
  useEffect(() => {
    if (lastMood.current === mood) return
    lastMood.current = mood
    if (phase !== 'here') return
    playSfx('glitch', 0.35)
    void runBurst(360)
  }, [mood])

  useEffect(() => {
    if (phase === 'leaving') {
      playSfx('glitch', 0.7)
      void runBurst(520).then(() => {
        Animated.timing(crt, { toValue: 0, duration: 420, easing: Easing.in(Easing.quad), useNativeDriver: true }).start(() => doneRef.current?.('leaving'))
      })
    } else if (phase === 'arriving') {
      playSfx('glitch', 0.7)
      crt.setValue(0)
      Animated.timing(crt, { toValue: 1, duration: 380, easing: Easing.out(Easing.quad), useNativeDriver: true }).start(() => {
        void runBurst(420).then(() => doneRef.current?.('arriving'))
      })
    } else if (phase === 'gone') {
      crt.setValue(0)
    } else {
      crt.setValue(1)
    }
  }, [phase])

  const scaleY = crt.interpolate({ inputRange: [0, 0.35, 0.6, 1], outputRange: [0.01, 0.05, 0.55, 1] })
  const scaleX = crt.interpolate({ inputRange: [0, 0.2, 0.35, 0.6, 1], outputRange: [0, 1.5, 1.4, 1.1, 1] })
  const opacity = crt.interpolate({ inputRange: [0, 0.1, 0.35, 1], outputRange: [0, 0.7, 0.85, 1] })
  const flash = crt.interpolate({ inputRange: [0, 0.2, 0.4, 1], outputRange: [0, 1, 0.4, 0] })

  const ghostRedX = burst.interpolate(stepped([-34, 36, -22, 12, -8, 0]))
  const ghostCyanX = burst.interpolate(stepped([34, -36, 22, -12, 8, 0]))
  const ghostOpacity = burst.interpolate({ inputRange: [0, 0.75, 1], outputRange: [0.9, 0.6, 0] })

  const source = SPRITES[mood] ?? SPRITES.standing
  return (
    <View style={{ width: size, height: size }}>
      <Animated.View style={[StyleSheet.absoluteFill, { opacity, transform: [{ scaleX }, { scaleY }] }]}>
        {glitching && (
          <>
            <Animated.View style={[StyleSheet.absoluteFill, { opacity: ghostOpacity, transform: [{ translateX: ghostRedX }] }]}>
              <Image source={source} style={StyleSheet.absoluteFill} contentFit="contain" tintColor={cp.ghostRed} />
            </Animated.View>
            <Animated.View style={[StyleSheet.absoluteFill, { opacity: ghostOpacity, transform: [{ translateX: ghostCyanX }] }]}>
              <Image source={source} style={StyleSheet.absoluteFill} contentFit="contain" tintColor={cp.ghostCyan} />
            </Animated.View>
          </>
        )}
        {glitching ? (
          SLICES.map((sl, i) => (
            <Animated.View
              key={i}
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                top: sl.top * size,
                height: sl.h * size + 1,
                overflow: 'hidden',
                transform: [{ translateX: burst.interpolate(stepped(JUMPS[i])) }, { skewX: i % 2 ? '6deg' : '-6deg' }]
              }}
            >
              <Image source={source} style={{ position: 'absolute', left: 0, top: -sl.top * size, width: size, height: size }} contentFit="contain" />
            </Animated.View>
          ))
        ) : (
          <Image source={source} style={StyleSheet.absoluteFill} contentFit="contain" />
        )}
      </Animated.View>
      {/* The bright line a CRT leaves when it switches off */}
      <Animated.View pointerEvents="none" style={[styles.crtLine, { top: size * 0.62, opacity: flash, transform: [{ scaleX }] }]} />
    </View>
  )
}

const styles = StyleSheet.create({
  crtLine: { position: 'absolute', left: '10%', right: '10%', height: 2, backgroundColor: '#ffffff', shadowColor: cp.red, shadowOpacity: 1, shadowRadius: 8 }
})
