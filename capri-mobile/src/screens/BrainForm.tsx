import React, { useEffect, useState } from 'react'
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { CLOUD_PRESETS, listCloudModels, testCloud, type BrainError } from '../brain/llm'
import { link } from '../link/client'
import { useSettings, type BrainMode } from '../store/settings'
import { useT, type MessageKey } from '../i18n'
import { cp, fonts } from '../theme'
import { CpButton, CpFrame, CpInput, CpLabel, CpOption } from '../ui/Cp'
import { LocalModels } from './LocalModels'
import { findModel, isDownloaded } from '../brain/local'

const ERROR_KEYS: Record<BrainError, MessageKey> = {
  'no-brain': 'brain_none',
  'pc-offline': 'brain_pcOffline',
  auth: 'brain_auth',
  quota: 'brain_quota',
  model: 'brain_model',
  network: 'brain_network',
  local: 'brain_local',
  'local-load': 'brain_localLoad',
  other: 'brain_other'
}

/** Where she thinks: the paired PC's brain or a cloud API key (the same providers as on the desktop) */
export function BrainForm({ onSaved, saveLabel }: { onSaved?: () => void; saveLabel?: string }): React.JSX.Element {
  const t = useT()
  const { settings, update, getKey, setKey } = useSettings()
  const paired = link.isPaired()
  const [mode, setMode] = useState<BrainMode>(settings.brain === 'none' ? (paired ? 'pc' : 'local') : settings.brain)
  const [preset, setPreset] = useState(settings.cloud.preset)
  const [baseUrl, setBaseUrl] = useState(settings.cloud.baseUrl)
  const [model, setModel] = useState(settings.cloud.model)
  const [key, setKeyText] = useState('')
  const [hasKey, setHasKey] = useState(false)
  const [models, setModels] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    void getKey().then((k) => setHasKey(!!k))
  }, [])

  const usedKey = async (): Promise<string> => key.trim() || (await getKey())

  const choosePreset = (id: string): void => {
    setPreset(id)
    const found = CLOUD_PRESETS.find((p) => p.id === id)
    if (found && id !== 'custom') setBaseUrl(found.baseUrl)
    setModels([])
    setNote(null)
  }

  const fetchModels = async (): Promise<void> => {
    setBusy(true)
    setNote(null)
    try {
      const list = await listCloudModels(baseUrl, await usedKey())
      setModels(list)
      if (list.length && !model) setModel(list[0])
    } catch (err) {
      const code = (err as { code?: BrainError }).code || 'network'
      setNote({ ok: false, text: t(ERROR_KEYS[code]) })
    } finally {
      setBusy(false)
    }
  }

  const test = async (): Promise<void> => {
    setBusy(true)
    const err = await testCloud(baseUrl, model.trim(), await usedKey())
    setNote(err ? { ok: false, text: t(ERROR_KEYS[err]) } : { ok: true, text: t('brain_testOk') })
    setBusy(false)
  }

  const save = async (): Promise<void> => {
    if (key.trim()) await setKey(key.trim())
    update({ brain: mode, cloud: { preset, baseUrl: baseUrl.trim(), model: model.trim() } })
    onSaved?.()
  }

  const cloudVisible = mode === 'cloud'
  const localModel = findModel(settings.local.model)
  const localReady = !!localModel && isDownloaded(localModel.url)
  return (
    <View style={{ gap: 12 }}>
      {paired && <CpOption title={t('brain_usePc')} sub={t('brain_usePcSub')} active={mode === 'pc'} onPress={() => setMode('pc')} />}
      <CpOption title={t('brain_useLocal')} sub={t('brain_useLocalSub')} active={mode === 'local'} onPress={() => setMode('local')} />
      <CpOption title={t('brain_useCloud')} sub={t('brain_useCloudSub')} active={mode === 'cloud'} onPress={() => setMode('cloud')} />

      {mode === 'local' && (
        <View style={{ marginTop: 8 }}>
          <LocalModels />
        </View>
      )}

      {cloudVisible && (
        <View style={{ gap: 10, marginTop: 8 }}>
          <CpLabel>{t('brain_preset')}</CpLabel>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {CLOUD_PRESETS.map((p) => (
              <Pressable key={p.id} onPress={() => choosePreset(p.id)}>
                <CpFrame tone={preset === p.id ? 'active' : 'idle'} cut={7} style={styles.chip}>
                  <Text style={[styles.chipText, { color: preset === p.id ? cp.redHi : cp.redDim }]}>{p.label}</Text>
                </CpFrame>
              </Pressable>
            ))}
          </ScrollView>

          {preset === 'custom' && (
            <>
              <CpLabel>{t('brain_baseUrl')}</CpLabel>
              <CpInput value={baseUrl} onChangeText={setBaseUrl} placeholder="http://192.168.1.20:11434/v1" autoCapitalize="none" autoCorrect={false} keyboardType="url" style={styles.mono} />
            </>
          )}

          <CpLabel>{t('brain_key')}</CpLabel>
          <CpInput value={key} onChangeText={setKeyText} placeholder={hasKey ? t('brain_keySaved') : 'sk-...'} secureTextEntry autoCapitalize="none" autoCorrect={false} style={styles.mono} />

          <CpLabel>{t('brain_modelLabel')}</CpLabel>
          <CpInput value={model} onChangeText={setModel} placeholder="gpt-4o-mini, gemini-2.5-flash..." autoCapitalize="none" autoCorrect={false} style={styles.mono} />
          {models.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {models.slice(0, 60).map((m) => (
                <Pressable key={m} onPress={() => setModel(m)}>
                  <CpFrame tone={model === m ? 'active' : 'idle'} cut={6} style={styles.chip}>
                    <Text style={[styles.modelText, { color: model === m ? cp.text : cp.muted }]}>{m}</Text>
                  </CpFrame>
                </Pressable>
              ))}
            </ScrollView>
          )}

          <View style={{ flexDirection: 'row', gap: 8 }}>
            <CpButton ghost small label={t('brain_listModels')} disabled={busy || !baseUrl.trim()} onPress={() => void fetchModels()} style={{ flex: 1 }} />
            <CpButton ghost small label={t('brain_test')} disabled={busy || !model.trim()} onPress={() => void test()} style={{ flex: 1 }} />
          </View>
          <View style={{ minHeight: 22 }}>
            {busy && <ActivityIndicator color={cp.yellow} size="small" style={{ alignSelf: 'flex-start' }} />}
            {!busy && note && <Text style={[styles.note, { color: note.ok ? cp.cyan : cp.red }]}>{note.text}</Text>}
          </View>
        </View>
      )}

      <CpButton label={saveLabel || t('save')} onPress={() => void save()} disabled={(mode === 'cloud' && (!model.trim() || !baseUrl.trim())) || (mode === 'local' && !localReady)} />
    </View>
  )
}

const styles = StyleSheet.create({
  chip: { paddingHorizontal: 12, paddingVertical: 8 },
  chipText: { fontFamily: fonts.uiBold, fontSize: 14, letterSpacing: 1, textTransform: 'uppercase' },
  modelText: { fontFamily: fonts.mono, fontSize: 12 },
  mono: { fontFamily: fonts.mono, fontSize: 15 },
  note: { fontFamily: fonts.ui, fontSize: 15 }
})
