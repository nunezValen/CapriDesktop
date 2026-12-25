import React from 'react'
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native'
import { KeyboardAvoidingView } from 'react-native-keyboard-controller'
import { SafeAreaView } from 'react-native-safe-area-context'
import { cp, fonts } from '../theme'
import { CpLabel, CpRule, Scanlines } from './Cp'

interface Props {
  tag: string
  right?: React.ReactNode
  onBack?: () => void
  children: React.ReactNode
}

/** Dark page with the setup window's top bar: "CAPRI // tag", something on the right, the rule */
export function Screen({ tag, right, onBack, children }: Props): React.JSX.Element {
  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <Scanlines />
      {/* Android draws edge to edge, so the window no longer shrinks for the keyboard: the chat bar is lifted here */}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" enabled={Platform.OS !== 'web'}>
        <View style={styles.bar}>
          <Pressable onPress={onBack} disabled={!onBack} hitSlop={12} style={styles.barLeft}>
            {onBack && <Text style={styles.back}>{'<'}</Text>}
            <Text style={styles.brand}>CAPRI</Text>
            <CpLabel>// {tag}</CpLabel>
          </Pressable>
          {right}
        </View>
        <CpRule style={{ marginHorizontal: 20 }} />
        <View style={{ flex: 1 }}>{children}</View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: cp.bg },
  bar: { height: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20 },
  barLeft: { flexDirection: 'row', alignItems: 'baseline', gap: 10 },
  back: { fontFamily: fonts.mono, color: cp.red, fontSize: 18, marginRight: 2 },
  brand: { fontFamily: fonts.uiBold, fontSize: 18, letterSpacing: 1.2, color: cp.red, textTransform: 'uppercase' }
})
