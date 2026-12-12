import React, { useState } from 'react'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSettings } from '../store/settings'
import { LANG_NAMES, LANGS as LANG_LIST, useT, type Lang } from '../i18n'
import { link } from '../link/client'
import { cp, fonts } from '../theme'
import { CpButton, CpInput, CpLabel, CpOption, CpSegs, PageHead } from '../ui/Cp'
import { Screen } from '../ui/Screen'
import { BrainForm } from './BrainForm'
import { PairPanel } from './PairPanel'

type Page = 'lang' | 'name' | 'link' | 'pair' | 'brain'
const ORDER: Page[] = ['lang', 'name', 'link', 'brain']

const LANGS: { code: Lang; label: string }[] = LANG_LIST.map((code) => ({ code, label: LANG_NAMES[code] }))

/** First run, in the setup window's style: language, name, PC or phone only, brain */
export function Setup({ onDone }: { onDone: () => void }): React.JSX.Element {
  const t = useT()
  const { settings, update } = useSettings()
  const [page, setPage] = useState<Page>('lang')
  const [name, setName] = useState(settings.name)
  const index = page === 'pair' ? 2 : ORDER.indexOf(page)

  const finish = (): void => {
    update({ setupDone: true })
    onDone()
  }

  const back = (): void => {
    if (page === 'pair') setPage('link')
    else if (index > 0) setPage(ORDER[index - 1])
  }

  return (
    <Screen
      tag="setup"
      onBack={index > 0 ? back : undefined}
      right={
        <View style={styles.progress}>
          <CpLabel>
            {String(index + 1).padStart(2, '0')}/{String(ORDER.length).padStart(2, '0')}
          </CpLabel>
          <CpSegs total={ORDER.length} on={index + 1} />
        </View>
      }
    >
      <ScrollView key={page} contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        {page === 'lang' && (
          <>
            <PageHead index={1} tag={t('setup_tag1')} title={t('setup_helloTitle')} sub={t('setup_helloSub')} />
            <View style={{ gap: 8 }}>
              {LANGS.map((l) => (
                <CpOption
                  key={l.code}
                  title={l.label}
                  active={settings.lang === l.code}
                  onPress={() => update({ lang: l.code })}
                  right={settings.lang === l.code ? <Text style={styles.check}>✓</Text> : null}
                />
              ))}
            </View>
            <View style={styles.footer}>
              <CpButton label={t('next')} onPress={() => setPage('name')} />
            </View>
          </>
        )}

        {page === 'name' && (
          <>
            <PageHead index={2} tag={t('setup_tag2')} title={t('setup_nameTitle')} />
            <CpInput
              autoFocus
              value={name}
              onChangeText={(v) => setName(v.slice(0, 40))}
              placeholder={t('setup_namePlaceholder')}
              returnKeyType="next"
              onSubmitEditing={() => name.trim() && (update({ name: name.trim() }), setPage('link'))}
              style={{ fontSize: 22, fontFamily: fonts.uiBold }}
            />
            <Text style={styles.hint}>{t('setup_nameHint')}</Text>
            <View style={styles.footer}>
              <CpButton
                label={t('next')}
                disabled={!name.trim()}
                onPress={() => {
                  update({ name: name.trim() })
                  setPage('link')
                }}
              />
            </View>
          </>
        )}

        {page === 'link' && (
          <>
            <PageHead index={3} tag={t('setup_tag3')} title={t('setup_linkTitle')} sub={t('setup_linkSub')} />
            <View style={{ gap: 10 }}>
              <CpOption index={1} title={t('setup_linkPair')} sub={t('setup_linkPairSub')} onPress={() => setPage('pair')} />
              <CpOption index={2} title={t('setup_linkSolo')} sub={t('setup_linkSoloSub')} onPress={() => setPage('brain')} />
            </View>
          </>
        )}

        {page === 'pair' && (
          <>
            <PageHead index={3} tag={t('setup_tag3')} title={t('pair_title')} sub={t('pair_sub')} />
            <PairPanel
              onPaired={() => {
                update({ brain: 'pc' })
                setPage('brain')
              }}
            />
          </>
        )}

        {page === 'brain' && (
          <>
            <PageHead index={4} tag={t('setup_tag4')} title={t('setup_brainTitle')} sub={t('setup_brainSub')} />
            {!link.isPaired() && <Text style={styles.offer}>{t('setup_localOffer')}</Text>}
            <BrainForm onSaved={finish} saveLabel={t('done')} />
            <View style={{ marginTop: 10 }}>
              <CpButton ghost label={t('setup_skip')} onPress={finish} />
            </View>
          </>
        )}
      </ScrollView>
    </Screen>
  )
}

const styles = StyleSheet.create({
  page: { padding: 24, paddingTop: 28, paddingBottom: 48 },
  progress: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  footer: { marginTop: 28 },
  hint: { fontFamily: 'Rajdhani_500Medium', fontSize: 15, color: cp.muted, marginTop: 12 },
  check: { color: cp.cyan, fontSize: 18, fontFamily: fonts.uiBold },
  offer: { fontFamily: fonts.ui, fontSize: 15, lineHeight: 20, color: cp.yellow, marginBottom: 14 }
})
