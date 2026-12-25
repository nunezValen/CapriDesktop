import React, { useEffect, useState } from 'react'
import { findModel } from '../brain/local'
import { LogsPanel } from './LogsPanel'
import { VoicePanel } from './VoicePanel'
import { DEFAULT_FISH_VOICE, getFishVoice } from '../voice/voice'
import { Alert, AppState, BackHandler, Platform, ScrollView, StyleSheet, Text, View } from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { canDrawOverlays, hasUsageAccess, openOverlaySettings, openUsageSettings, overlaySupported, stopOverlay } from '../../modules/capri-apps'
import { link, type LinkState } from '../link/client'
import { getPresence, onPresenceChange, setPresence } from '../store/presence'
import { checkForUpdate, currentVersion, installUpdate } from '../update/updater'
import { useSettings } from '../store/settings'
import { LANG_NAMES, LANGS as LANG_LIST, useT, type Lang } from '../i18n'
import { cp, fonts } from '../theme'
import { CpBody, CpButton, CpFrame, CpInput, CpLabel, CpOption, PageHead } from '../ui/Cp'
import { Screen } from '../ui/Screen'
import { BrainForm } from './BrainForm'
import { HelpPanel } from './HelpPanel'
import { SupportersPanel } from './SupportersPanel'
import { PairPanel } from './PairPanel'

const appJson = require('../../app.json') as { expo: { version: string } }

type Sub = 'main' | 'pair' | 'brain' | 'help' | 'supporters' | 'logs' | 'voice'

const LANGS: { code: Lang; label: string }[] = LANG_LIST.map((code) => ({ code, label: LANG_NAMES[code] }))

export function SettingsScreen({ onClose, onReset }: { onClose: () => void; onReset: () => void }): React.JSX.Element {
  const t = useT()
  const { settings, update, reset } = useSettings()
  const [sub, setSub] = useState<Sub>('main')
  const [name, setName] = useState(settings.name)
  const [linkState, setLinkState] = useState<LinkState>(link.getState())
  useEffect(() => link.onState(setLinkState), [])
  const [presence, setPresenceState] = useState(getPresence())
  useEffect(() => onPresenceChange(setPresenceState), [])
  // The permissions are granted in Android's settings: read them again when the user comes back
  const [perms, setPerms] = useState({ overlay: canDrawOverlays(), usage: hasUsageAccess() })
  useEffect(() => {
    if (!overlaySupported) return
    const sub = AppState.addEventListener('change', (s) => s === 'active' && setPerms({ overlay: canDrawOverlays(), usage: hasUsageAccess() }))
    return () => sub.remove()
  }, [])

  const [upd, setUpd] = useState<string>('')
  const checkUpdates = async (): Promise<void> => {
    setUpd('checking')
    const { release, error } = await checkForUpdate()
    if (release) {
      const ios = Platform.OS === 'ios'
      setUpd(t(ios ? 'upd_foundIos' : 'upd_found', { v: release.version }))
      try {
        await installUpdate(release)
        setUpd(t(ios ? 'upd_installingIos' : 'upd_installing'))
      } catch (err) {
        setUpd(t('upd_error', { error: err instanceof Error ? err.message : String(err) }))
      }
    } else if (error && error !== 'no-releases') setUpd(t('upd_error', { error }))
    else setUpd(t('upd_none', { v: currentVersion() }))
  }

  /** Capri off on the phone: no floating Capri, the PC gets her back, the app closes */
  const closeCapri = (): void => {
    stopOverlay()
    try {
      // Only the PC is told: opening the app again brings her back here
      if (link.getState() === 'online') link.setPresence('pc', settings.lang)
    } catch {}
    setTimeout(() => {
      link.stop()
      if (Platform.OS === 'android') BackHandler.exitApp()
      else onClose()
    }, 400)
  }

  const saveName = (): void => {
    const clean = name.trim().slice(0, 40)
    if (clean && clean !== settings.name) update({ name: clean })
  }

  const confirmUnpair = (): void => {
    Alert.alert(t('set_unpair'), t('set_pairedWith', { pc: link.pcName }), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('set_unpair'),
        style: 'destructive',
        onPress: () => {
          void link.unpair()
          if (settings.brain === 'pc') update({ brain: 'none' })
        }
      }
    ])
  }

  const confirmReset = (): void => {
    Alert.alert(t('set_reset'), '', [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('set_reset'),
        style: 'destructive',
        onPress: () => {
          void (async () => {
            await link.unpair().catch(() => undefined)
            await AsyncStorage.removeItem('capri.greeted')
            await reset()
            onReset()
          })()
        }
      }
    ])
  }

  const back = (): void => {
    if (sub !== 'main') setSub('main')
    else {
      saveName()
      onClose()
    }
  }

  const paired = linkState !== 'unpaired'
  const fish = getFishVoice()
  const localName = findModel(settings.local.model)?.name || ''
  const brainLabel =
    settings.brain === 'pc'
      ? t('brain_usePc')
      : settings.brain === 'cloud'
        ? `${t('brain_useCloud')} · ${settings.cloud.model}`
        : settings.brain === 'local' && localName
          ? `${t('brain_useLocal')} · ${localName}`
          : t('brain_none')

  return (
    <Screen tag={sub === 'main' ? 'settings' : sub} onBack={back}>
      <ScrollView key={sub} contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        {sub === 'pair' && (
          <>
            <PageHead index={2} tag={t('set_link')} title={t('pair_title')} sub={t('pair_sub')} />
            <PairPanel
              onPaired={() => {
                if (settings.brain === 'none') update({ brain: 'pc' })
                link.start()
                setSub('main')
              }}
            />
          </>
        )}

        {sub === 'help' && (
          <>
            <PageHead index={6} tag={t('set_help')} title={t('help_title')} />
            <HelpPanel onTry={onClose} />
          </>
        )}

        {sub === 'supporters' && (
          <>
            <PageHead index={7} tag="ko-fi" title={t('sup_title')} />
            <SupportersPanel />
          </>
        )}

        {sub === 'voice' && (
          <>
            <PageHead index={1} tag={t('set_voice')} title={t('voice_title')} />
            <VoicePanel onSaved={() => setSub('main')} />
          </>
        )}

        {sub === 'logs' && (
          <>
            <PageHead index={8} tag="logs" title={t('logs_title')} />
            <LogsPanel />
          </>
        )}

        {sub === 'brain' && (
          <>
            <PageHead index={3} tag={t('set_brain')} title={t('setup_brainTitle')} sub={t('setup_brainSub')} />
            <BrainForm onSaved={() => setSub('main')} />
          </>
        )}

        {sub === 'main' && (
          <>
            <PageHead index={0} tag="config" title={t('set_title')} />

            <Section label={`01 // ${t('set_profile')}`}>
              <CpLabel>{t('set_name')}</CpLabel>
              <CpInput value={name} onChangeText={setName} onEndEditing={saveName} onSubmitEditing={saveName} returnKeyType="done" />
              <CpLabel style={{ marginTop: 6 }}>{t('set_lang')}</CpLabel>
              <View style={[styles.row, { flexWrap: 'wrap' }]}>
                {LANGS.map((l) => (
                  <View key={l.code} style={{ width: '48.5%' }}>
                    <CpOption title={l.label} active={settings.lang === l.code} onPress={() => update({ lang: l.code })} />
                  </View>
                ))}
              </View>
              <CpLabel style={{ marginTop: 6 }}>{t('set_voice')}</CpLabel>
              <View style={styles.row}>
                <View style={{ flex: 1 }}>
                  <CpOption title={t('set_voiceOn')} active={settings.voice} onPress={() => update({ voice: true })} />
                </View>
                <View style={{ flex: 1 }}>
                  <CpOption title={t('set_voiceOff')} active={!settings.voice} onPress={() => update({ voice: false })} />
                </View>
              </View>
              {settings.voice && (
                <CpOption
                  title={fish?.apiKey && fish.use ? `${t('voice_fish')}${fish.referenceId && fish.referenceId !== DEFAULT_FISH_VOICE ? '' : ' · Capri'}` : t('voice_edge')}
                  sub={t('voice_rowSub')}
                  onPress={() => setSub('voice')}
                  right={<Text style={styles.chev}>{'>'}</Text>}
                />
              )}
            </Section>

            <Section label={`02 // ${t('set_link')}`}>
              <CpFrame tone={linkState === 'online' ? 'active' : 'idle'} marker={linkState === 'online'} style={styles.status}>
                <Text style={[styles.statusTitle, { color: paired ? cp.redHi : cp.redDim }]}>
                  {paired ? t('set_pairedWith', { pc: link.pcName }) : t('set_notPaired')}
                </Text>
                {paired && (
                  <Text style={[styles.statusSub, { color: linkState === 'online' ? cp.cyan : linkState === 'connecting' ? cp.yellow : cp.red }]}>
                    {t(linkState === 'online' ? 'link_online' : linkState === 'connecting' ? 'link_connecting' : 'link_offline')}
                  </Text>
                )}
              </CpFrame>
              {linkState === 'online' && (
                <CpButton
                  small
                  label={presence === 'pc' ? t('set_bringPhone') : t('set_sendPc')}
                  onPress={() => {
                    const where = presence === 'pc' ? 'phone' : 'pc'
                    try {
                      link.setPresence(where, settings.lang)
                    } catch {}
                    setPresence(where)
                  }}
                />
              )}
              <View style={styles.row}>
                <CpButton small ghost={paired} label={t('set_pairNew')} onPress={() => setSub('pair')} style={{ flex: 1 }} />
                {paired && <CpButton small ghost label={t('set_unpair')} onPress={confirmUnpair} style={{ flex: 1 }} />}
              </View>
            </Section>

            {overlaySupported && (
              <Section label={`03 // ${t('set_overlay')}`}>
                <CpBody>{t('set_overlaySub')}</CpBody>
                <View style={styles.row}>
                  <View style={{ flex: 1 }}>
                    <CpOption
                      title={t('set_overlayOn')}
                      active={settings.overlay}
                      onPress={() => {
                        update({ overlay: true })
                        if (!perms.overlay) openOverlaySettings()
                      }}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <CpOption title={t('set_overlayOff')} active={!settings.overlay} onPress={() => update({ overlay: false })} />
                  </View>
                </View>
                <PermRow label={t('set_permOverlay')} granted={perms.overlay} onGrant={openOverlaySettings} grantedText={t('set_permGranted')} grantText={t('set_permGrant')} />
                <PermRow label={t('set_permUsage')} granted={perms.usage} onGrant={openUsageSettings} grantedText={t('set_permGranted')} grantText={t('set_permGrant')} />
                <Text style={styles.note}>{t('set_overlayNote')}</Text>
              </Section>
            )}

            <Section label={`${overlaySupported ? '04' : '03'} // ${t('set_brain')}`}>
              <CpOption title={brainLabel} sub={t('setup_brainSub')} onPress={() => setSub('brain')} right={<Text style={styles.chev}>{'>'}</Text>} />
            </Section>

            <Section label={`${overlaySupported ? '05' : '04'} // ${t('set_help')}`}>
              <CpOption title={t('help_title')} sub={t('help_intro')} onPress={() => setSub('help')} right={<Text style={styles.chev}>{'>'}</Text>} />
              <CpOption title={t('set_supporters')} sub={t('sup_intro')} onPress={() => setSub('supporters')} right={<Text style={styles.chev}>{'>'}</Text>} />
              <CpOption title={t('logs_title')} sub={t('logs_sub')} onPress={() => setSub('logs')} right={<Text style={styles.chev}>{'>'}</Text>} />
            </Section>

            <Section label={`${overlaySupported ? '06' : '05'} // ${t('set_about')}`}>
              <CpBody>{t('set_aboutText', { version: appJson.expo.version })}</CpBody>
              {/* Android updates itself; the iPhone opens the new .ipa's download */}
              {(overlaySupported || Platform.OS === 'ios') && (
                <>
                  <CpButton small label={upd === 'checking' ? t('upd_checking') : t('upd_check')} disabled={upd === 'checking'} onPress={() => void checkUpdates()} style={{ marginTop: 8 }} />
                  {!!upd && upd !== 'checking' && <Text style={styles.note}>{upd}</Text>}
                </>
              )}
              <CpButton small ghost label={t('set_reset')} onPress={confirmReset} style={{ marginTop: 8 }} />
            </Section>

            <Section label={`// ${t('set_close')}`}>
              <CpBody>{t('set_closeSub')}</CpBody>
              <CpButton label={t('set_close')} onPress={closeCapri} />
            </Section>
          </>
        )}
      </ScrollView>
    </Screen>
  )
}

function PermRow({ label, granted, onGrant, grantedText, grantText }: { label: string; granted: boolean; onGrant: () => void; grantedText: string; grantText: string }): React.JSX.Element {
  return (
    <CpFrame tone={granted ? 'idle' : 'warn'} style={styles.perm}>
      <Text style={styles.permLabel}>{label}</Text>
      {granted ? <Text style={styles.permOk}>{grantedText}</Text> : <CpButton small label={grantText} onPress={onGrant} />}
    </CpFrame>
  )
}

function Section({ label, children }: { label: string; children: React.ReactNode }): React.JSX.Element {
  return (
    <View style={styles.section}>
      <CpLabel style={{ color: cp.red }}>{label}</CpLabel>
      <View style={{ gap: 8 }}>{children}</View>
    </View>
  )
}

const styles = StyleSheet.create({
  page: { padding: 24, paddingTop: 28, paddingBottom: 48 },
  section: { gap: 12, marginBottom: 28 },
  row: { flexDirection: 'row', gap: 8 },
  status: { paddingVertical: 12, paddingLeft: 18, paddingRight: 14, gap: 2 },
  statusTitle: { fontFamily: fonts.uiBold, fontSize: 17, letterSpacing: 1, textTransform: 'uppercase' },
  statusSub: { fontFamily: fonts.mono, fontSize: 11, letterSpacing: 1.6 },
  chev: { fontFamily: fonts.mono, color: cp.red, fontSize: 16 },
  perm: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 14 },
  permLabel: { flex: 1, fontFamily: fonts.uiMedium, fontSize: 15, color: cp.text },
  permOk: { fontFamily: fonts.mono, fontSize: 11, letterSpacing: 1.4, color: cp.cyan },
  note: { fontFamily: fonts.uiMedium, fontSize: 13, color: cp.muted, lineHeight: 17 }
})
