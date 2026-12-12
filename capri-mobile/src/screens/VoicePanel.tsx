import React, { useState } from 'react'
import { Linking, StyleSheet, Text, View } from 'react-native'
import { link } from '../link/client'
import { useT } from '../i18n'
import { useSettings } from '../store/settings'
import { cp, fonts } from '../theme'
import { CpButton, CpInput, CpLabel, CpOption } from '../ui/Cp'
import { DEFAULT_FISH_VOICE, getFishVoice, setFishVoice, testVoice } from '../voice/voice'

/**
 * Settings > Voice: the voice she uses on the phone when Capri Desktop is off. Fish Audio with a key
 * (copied from the PC when it pairs, or typed here) or Edge's free voices.
 */
export function VoicePanel({ onSaved }: { onSaved: () => void }): React.JSX.Element {
  const t = useT()
  const { settings } = useSettings()
  const saved = getFishVoice()
  const [engine, setEngine] = useState<'fish' | 'edge'>(saved?.apiKey && saved.use ? 'fish' : 'edge')
  const [apiKey, setApiKey] = useState(saved?.apiKey || '')
  const [voiceId, setVoiceId] = useState(saved?.referenceId && saved.referenceId !== DEFAULT_FISH_VOICE ? saved.referenceId : '')
  const [showKey, setShowKey] = useState(false)
  const [status, setStatus] = useState<{ busy: boolean; ok: boolean; text: string } | null>(null)

  const fromPc = saved?.from === 'pc' && saved.apiKey === apiKey.trim()

  const test = async (): Promise<void> => {
    if (engine === 'fish' && !apiKey.trim()) return setStatus({ busy: false, ok: false, text: t('voice_needKey') })
    setStatus({ busy: true, ok: false, text: '' })
    const line = t('voice_testLine', { name: settings.name || 'choom' })
    const r = await testVoice(line, settings.lang, engine === 'fish' ? { fish: { apiKey, referenceId: voiceId } } : {})
    setStatus({ busy: false, ok: r.ok, text: r.ok ? t('voice_testOk') : t('local_testFail', { error: r.error || '' }) })
  }

  const save = async (): Promise<void> => {
    if (engine === 'fish' && !apiKey.trim()) return setStatus({ busy: false, ok: false, text: t('voice_needKey') })
    await setFishVoice({ apiKey, referenceId: voiceId, use: engine === 'fish' })
    onSaved()
  }

  return (
    <View style={{ gap: 10 }}>
      <Text style={styles.intro}>{t('voice_intro')}</Text>
      <CpOption title={t('voice_fish')} sub={t('voice_fishSub')} active={engine === 'fish'} onPress={() => setEngine('fish')} />
      <CpOption title={t('voice_edge')} sub={t('voice_edgeSub')} active={engine === 'edge'} onPress={() => setEngine('edge')} />

      {engine === 'fish' && (
        <>
          <CpLabel style={{ marginTop: 8 }}>{t('voice_key')}</CpLabel>
          <View style={styles.row}>
            <CpInput
              value={apiKey}
              onChangeText={setApiKey}
              secureTextEntry={!showKey}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="fish.audio API key"
              frameStyle={{ flex: 1 }}
            />
            <CpButton small ghost label={showKey ? '***' : 'abc'} onPress={() => setShowKey(!showKey)} />
          </View>
          {fromPc && <Text style={styles.note}>{t('voice_fromPc', { pc: link.pcName || 'Capri Desktop' })}</Text>}
          <Text style={styles.link} onPress={() => void Linking.openURL('https://fish.audio/app/api-keys/')}>
            {t('voice_getKey')}
          </Text>
          <CpLabel style={{ marginTop: 8 }}>{t('voice_id')}</CpLabel>
          <CpInput value={voiceId} onChangeText={setVoiceId} autoCapitalize="none" autoCorrect={false} placeholder={t('voice_idDefault')} />
          <Text style={styles.note}>{t('voice_idHelp')}</Text>
        </>
      )}

      <View style={[styles.row, { marginTop: 8 }]}>
        <CpButton small ghost label={status?.busy ? t('local_testing') : t('local_test')} disabled={!!status?.busy} onPress={() => void test()} style={{ flex: 1 }} />
        <CpButton small label={t('save')} onPress={() => void save()} style={{ flex: 1 }} />
      </View>
      {!!status && !status.busy && <Text style={[styles.note, { color: status.ok ? cp.cyan : cp.red }]}>{status.text}</Text>}
    </View>
  )
}

const styles = StyleSheet.create({
  intro: { fontFamily: fonts.uiMedium, fontSize: 14, color: cp.muted },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  note: { fontFamily: fonts.uiMedium, fontSize: 13, color: cp.muted, lineHeight: 17 },
  link: { fontFamily: fonts.mono, fontSize: 12, color: cp.cyan, letterSpacing: 1 }
})
