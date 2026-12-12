import React, { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { bestModel, cancelDownload, customModel, deleteModel, downloadModel, fitsPhone, isDownloaded, LOCAL_MODELS, neededRamGb, phoneRamMb, testLocal, type LocalModel } from '../brain/local'
import { useSettings } from '../store/settings'
import { useT, type MessageKey } from '../i18n'
import { cp, fonts } from '../theme'
import { CpButton, CpFrame, CpInput, CpLabel } from '../ui/Cp'

const NOTE: Record<LocalModel['note'], MessageKey> = {
  light: 'local_noteLight',
  mid: 'local_noteMid',
  tiny: 'local_noteTiny',
  better: 'local_noteBetter',
  alt: 'local_noteAlt',
  custom: 'local_noteCustom'
}

/** The models that can run on the phone: download one, pick it, delete it, or add any .gguf link */
export function LocalModels(): React.JSX.Element {
  const t = useT()
  const { settings, update } = useSettings()
  const [progress, setProgress] = useState<{ id: string; p: number } | null>(null)
  const [error, setError] = useState('')
  const [customUrl, setCustomUrl] = useState('')
  const [, refresh] = useState(0)
  const [test, setTest] = useState<{ id: string; busy: boolean; ok: boolean; text: string } | null>(null)

  const runTest = async (m: LocalModel): Promise<void> => {
    setTest({ id: m.id, busy: true, ok: false, text: '' })
    const r = await testLocal(m)
    setTest({ id: m.id, busy: false, ok: r.ok, text: r.text })
  }

  const models = [...LOCAL_MODELS, ...settings.local.custom.map(customModel)]
  // Picked by the phone's RAM: the smartest model that fits
  const ramMb = phoneRamMb()
  const best = bestModel()

  const download = async (m: LocalModel): Promise<void> => {
    setError('')
    setProgress({ id: m.id, p: 0 })
    try {
      await downloadModel(m, (p) => setProgress({ id: m.id, p }))
      update({ local: { ...settings.local, model: m.id }, brain: 'local' })
    } catch (err) {
      setError(t('local_error', { error: err instanceof Error ? err.message : String(err) }))
    } finally {
      setProgress(null)
      refresh((n) => n + 1)
    }
  }

  const addCustom = (): void => {
    const url = customUrl.trim()
    if (!/^https?:\/\/.+\.gguf(\?.*)?$/i.test(url)) {
      setError(t('local_customBad'))
      return
    }
    setCustomUrl('')
    setError('')
    if (!settings.local.custom.includes(url)) update({ local: { ...settings.local, custom: [...settings.local.custom, url] } })
  }

  return (
    <View style={{ gap: 8 }}>
      <CpLabel>{t('local_title')}</CpLabel>
      {!!ramMb && <Text style={styles.hint}>{t('local_ram', { gb: Math.max(1, Math.round(ramMb / 1024)) })}</Text>}
      {models.map((m) => {
        const ready = isDownloaded(m.url)
        const inUse = settings.local.model === m.id && ready
        const busy = progress?.id === m.id
        return (
          <CpFrame key={m.id} tone={inUse ? 'active' : 'idle'} marker={inUse} style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.name, { color: inUse ? cp.redHi : cp.text }]}>{m.name}</Text>
              <Text style={styles.meta}>
                {m.sizeMb ? `~${m.sizeMb >= 1000 ? `${(m.sizeMb / 1000).toFixed(1)} GB` : `${m.sizeMb} MB`} · ` : ''}
                {t(NOTE[m.note])}
              </Text>
              {!!ramMb && m.id === best.id && <Text style={styles.best}>{t('local_best')}</Text>}
              {fitsPhone(m) === false && <Text style={styles.tooBig}>{t('local_tooBig', { gb: neededRamGb(m) })}</Text>}
              {test?.id === m.id && (
                <Text style={[styles.test, { color: test.busy ? cp.yellow : test.ok ? cp.cyan : cp.red }]}>
                  {test.busy ? t('local_testing') : test.ok ? t('local_testOk', { text: test.text }) : t('local_testFail', { error: test.text })}
                </Text>
              )}
              {busy && (
                <View style={styles.track}>
                  <View style={[styles.bar, { width: `${Math.round((progress?.p || 0) * 100)}%` }]} />
                </View>
              )}
            </View>
            {busy ? (
              <Pressable onPress={cancelDownload} hitSlop={8}>
                <Text style={styles.pct}>{Math.round((progress?.p || 0) * 100)}% ✕</Text>
              </Pressable>
            ) : ready ? (
              inUse ? (
                <View style={{ alignItems: 'flex-end', gap: 6 }}>
                  <Text style={styles.ok}>{t('local_inUse')}</Text>
                  <CpButton small ghost label={t('local_test')} disabled={!!test?.busy} onPress={() => void runTest(m)} />
                </View>
              ) : (
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  <CpButton small label={t('local_use')} onPress={() => update({ local: { ...settings.local, model: m.id }, brain: 'local' })} />
                  <CpButton
                    small
                    ghost
                    label="✕"
                    onPress={() =>
                      void deleteModel(m).then(() => {
                        if (m.note === 'custom') update({ local: { ...settings.local, custom: settings.local.custom.filter((u) => u !== m.url) } })
                        refresh((n) => n + 1)
                      })
                    }
                  />
                </View>
              )
            ) : (
              <CpButton small ghost label={t('local_download')} disabled={!!progress} onPress={() => void download(m)} />
            )}
          </CpFrame>
        )
      })}
      <Text style={styles.hint}>{t('local_wifi')}</Text>
      <CpLabel style={{ marginTop: 6 }}>{t('local_custom')}</CpLabel>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <View style={{ flex: 1 }}>
          <CpInput value={customUrl} onChangeText={setCustomUrl} placeholder="https://huggingface.co/.../model.gguf" autoCapitalize="none" autoCorrect={false} keyboardType="url" style={styles.mono} />
        </View>
        <CpButton small label="+" onPress={addCustom} />
      </View>
      {!!error && <Text style={styles.error}>{error}</Text>}
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11, paddingLeft: 16, paddingRight: 12 },
  name: { fontFamily: fonts.uiBold, fontSize: 16, letterSpacing: 0.6 },
  meta: { fontFamily: fonts.uiMedium, fontSize: 13, color: cp.muted, marginTop: 1 },
  track: { height: 3, backgroundColor: 'rgba(252, 238, 10, 0.15)', marginTop: 6 },
  bar: { height: 3, backgroundColor: cp.yellow },
  pct: { fontFamily: fonts.mono, fontSize: 12, color: cp.yellow },
  ok: { fontFamily: fonts.mono, fontSize: 11, letterSpacing: 1.4, color: cp.cyan },
  hint: { fontFamily: fonts.uiMedium, fontSize: 13, color: cp.muted },
  mono: { fontFamily: fonts.mono, fontSize: 13 },
  error: { fontFamily: fonts.ui, fontSize: 14, color: cp.red },
  test: { fontFamily: fonts.uiMedium, fontSize: 13, marginTop: 4 },
  best: { fontFamily: fonts.mono, fontSize: 11, letterSpacing: 1.2, color: cp.cyan, marginTop: 3 },
  tooBig: { fontFamily: fonts.uiMedium, fontSize: 13, color: cp.red, marginTop: 2 }
})
