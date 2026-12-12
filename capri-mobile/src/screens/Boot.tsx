import React, { useEffect, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { useT } from '../i18n'
import { cp, fonts } from '../theme'
import { CpLabel, CpSegs, Scanlines } from '../ui/Cp'

/** A second of terminal boot while her data loads */
export function Boot({ onDone }: { onDone: () => void }): React.JSX.Element {
  const t = useT()
  const lines = [t('boot_line1'), t('boot_line2'), t('boot_line3')]
  const [step, setStep] = useState(0)

  useEffect(() => {
    if (step >= lines.length + 1) {
      const done = setTimeout(onDone, 200)
      return () => clearTimeout(done)
    }
    const timer = setTimeout(() => setStep((s) => s + 1), 340)
    return () => clearTimeout(timer)
  }, [step])

  return (
    <View style={styles.root}>
      <Scanlines />
      <View style={{ gap: 10, width: '78%' }}>
        <Text style={styles.brand}>CAPRI</Text>
        <CpLabel>// project capricorn · mobile</CpLabel>
        <View style={{ height: 14 }} />
        {lines.slice(0, step).map((l, i) => (
          <Text key={l} style={styles.line}>
            {'> '}
            {l}
            <Text style={{ color: i < step - 1 || step > lines.length ? cp.cyan : cp.yellow }}>{i < step - 1 || step > lines.length ? '  OK' : '  ...'}</Text>
          </Text>
        ))}
        <View style={{ height: 10 }} />
        <CpSegs total={8} on={Math.round((step / (lines.length + 1)) * 8)} />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: cp.bg, alignItems: 'center', justifyContent: 'center' },
  brand: { fontFamily: fonts.uiBold, fontSize: 54, letterSpacing: 6, color: cp.red },
  line: { fontFamily: fonts.mono, fontSize: 13, color: cp.redDim, letterSpacing: 1 }
})
