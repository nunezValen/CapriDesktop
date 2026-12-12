import React, { useEffect, useState } from 'react'
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { useSettings } from '../store/settings'
import { useT } from '../i18n'
import { cp, fonts } from '../theme'
import { CpBody, CpButton, CpFrame, CpLabel } from '../ui/Cp'
import { speakLine } from '../voice/voice'

/** The same list Capri Desktop's Supporters tab shows, read from its public repository */
const SUPPORTERS_URL = 'https://raw.githubusercontent.com/nunezValen/CapriDesktop/main/src/renderer/src/data/supporters.json'
const KOFI_URL = 'https://ko-fi.com/capridesktop'
const CACHE_ITEM = 'capri.supporters.v1'

interface Supporter {
  name: string
  message: string
  version: string
}

type Raw = { name?: string; nombre?: string; message?: string; mensaje?: string; version?: string; versión?: string }

function parse(list: unknown): Supporter[] {
  if (!Array.isArray(list)) return []
  return (list as Raw[])
    .map((s) => ({ name: String(s?.name ?? s?.nombre ?? '').trim(), message: String(s?.message ?? s?.mensaje ?? '').trim(), version: String(s?.version ?? s?.versión ?? '').trim() }))
    .filter((s) => s.name)
}

/** What the voice shouldn't spell out: emoticons like (＾▽＾) and emojis */
const speakable = (text: string): string =>
  text
    .replace(/\([^()]*[^\p{L}\p{N}\s.,!?¡¿'"()-][^()]*\)/gu, '')
    .replace(/<3/g, '')
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()

export function SupportersPanel(): React.JSX.Element {
  const t = useT()
  const { settings } = useSettings()
  const [people, setPeople] = useState<Supporter[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [thanked, setThanked] = useState<Record<string, string>>({})

  useEffect(() => {
    let cancelled = false
    void (async () => {
      // What was seen last time shows right away; the fresh list replaces it
      try {
        const cached = await AsyncStorage.getItem(CACHE_ITEM)
        if (cached && !cancelled) setPeople(parse(JSON.parse(cached)))
      } catch {}
      try {
        const res = await fetch(SUPPORTERS_URL, { headers: { 'Cache-Control': 'no-cache' } })
        if (!res.ok) throw new Error(String(res.status))
        const json = (await res.json()) as unknown
        if (cancelled) return
        setPeople(parse(json))
        void AsyncStorage.setItem(CACHE_ITEM, JSON.stringify(json))
      } catch {
        if (!cancelled) setFailed(true)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const thank = (s: Supporter): void => {
    const message = speakable(s.message)
    const line = message ? t('sup_thanksMsg', { name: s.name, message }) : t('sup_thanks', { name: s.name })
    setThanked((m) => ({ ...m, [s.name]: line }))
    if (settings.voice) void speakLine(line, settings.lang)
  }

  // Grouped by the update they came in, newest first; the ones without one go at the end
  const groups: { version: string; people: Supporter[] }[] = []
  for (const s of people || []) {
    let group = groups.find((g) => g.version === s.version)
    if (!group) groups.push((group = { version: s.version, people: [] }))
    group.people.push(s)
  }
  groups.sort((a, b) => (!a.version ? 1 : !b.version ? -1 : b.version.localeCompare(a.version, undefined, { numeric: true })))

  return (
    <View style={{ gap: 14 }}>
      <CpBody>{t('sup_intro')}</CpBody>
      <CpButton label={t('sup_kofi')} onPress={() => void Linking.openURL(KOFI_URL)} />
      {!people && !failed && (
        <View style={styles.center}>
          <ActivityIndicator color={cp.yellow} />
          <Text style={styles.note}>{t('sup_loading')}</Text>
        </View>
      )}
      {!people && failed && <Text style={styles.note}>{t('sup_offline')}</Text>}
      {groups.map((g) => (
        <View key={g.version || 'early'} style={{ gap: 8 }}>
          <CpLabel style={{ color: cp.red }}>// {g.version ? `v${g.version.replace(/^v/i, '')}` : t('sup_early')}</CpLabel>
          <View style={styles.wrap}>
            {g.people.map((s) => (
              <Pressable key={`${g.version}-${s.name}`} onPress={() => thank(s)} style={({ pressed }) => [styles.person, { opacity: pressed ? 0.7 : 1 }]}>
                <CpFrame tone={thanked[s.name] ? 'active' : 'idle'} cut={7} style={styles.personInner}>
                  <Text style={styles.name}>{s.name}</Text>
                  {!!thanked[s.name] && <Text style={styles.thanks}>{thanked[s.name]}</Text>}
                </CpFrame>
              </Pressable>
            ))}
          </View>
        </View>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', gap: 10, paddingVertical: 16 },
  note: { fontFamily: fonts.mono, fontSize: 12, color: cp.muted, textAlign: 'center' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  person: { maxWidth: '100%' },
  personInner: { paddingVertical: 8, paddingHorizontal: 12, gap: 4 },
  name: { fontFamily: fonts.uiBold, fontSize: 15, color: cp.text },
  thanks: { fontFamily: fonts.uiMedium, fontSize: 13, lineHeight: 17, color: cp.cyan }
})
