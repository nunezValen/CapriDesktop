import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Platform, ScrollView, Share, StyleSheet, Text, View, type ScrollViewInstance } from 'react-native'
import appJson from '../../app.json'
import { activeBrain } from '../brain/llm'
import { clearLogs, getLogs, logsText, onLogs, type LogLine } from '../debug/logs'
import { link } from '../link/client'
import { useT } from '../i18n'
import { useSettings } from '../store/settings'
import { cp, fonts } from '../theme'
import { CpButton, CpFrame } from '../ui/Cp'

type Filter = 'all' | 'problems'

const COLOR: Record<LogLine['level'], string> = { debug: cp.muted, info: cp.text, warn: cp.yellow, error: cp.red }

const time = (t: number): string => {
  const d = new Date(t)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`
}

/** Settings > Logs: what happened inside the app, to look at or send to whoever is helping */
export function LogsPanel(): React.JSX.Element {
  const t = useT()
  const { settings } = useSettings()
  const [, bump] = useState(0)
  const [filter, setFilter] = useState<Filter>('all')
  const scroll = useRef<ScrollViewInstance>(null)

  useEffect(() => onLogs(() => bump((n) => n + 1)), [])

  const all = getLogs()
  const shown = useMemo(() => (filter === 'all' ? all : all.filter((l) => l.level === 'warn' || l.level === 'error')).slice(-400), [all, all.length, filter])

  const header = (): string => {
    const c = (Platform.constants || {}) as { Brand?: string; Model?: string; Release?: string }
    return [
      `Capri Mobile ${appJson.expo.version}`,
      `${Platform.OS} ${c.Release || Platform.Version}${c.Brand ? ` · ${c.Brand} ${c.Model || ''}` : ''}`,
      `brain: ${settings.brain} (answering now: ${activeBrain()})${settings.brain === 'local' ? ` · model ${settings.local.model}` : ''}`,
      `link: ${link.getState()} · language ${settings.lang}`
    ].join('\n')
  }

  return (
    <View style={{ gap: 10 }}>
      <Text style={styles.intro}>{t('logs_intro')}</Text>
      <View style={styles.row}>
        <CpButton small ghost={filter !== 'all'} label={t('logs_all')} onPress={() => setFilter('all')} style={{ flex: 1 }} />
        <CpButton small ghost={filter !== 'problems'} label={t('logs_problems')} onPress={() => setFilter('problems')} style={{ flex: 1 }} />
      </View>
      <CpFrame tone="idle" style={styles.box}>
        <ScrollView ref={scroll} nestedScrollEnabled style={{ maxHeight: 460 }} onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}>
          {shown.length === 0 ? (
            <Text style={styles.empty}>{t('logs_empty')}</Text>
          ) : (
            shown.map((l, i) => (
              <Text key={`${l.t}-${i}`} selectable style={[styles.line, { color: COLOR[l.level], opacity: l.old ? 0.6 : 1 }]}>
                <Text style={styles.time}>{time(l.t)} </Text>
                {l.text}
              </Text>
            ))
          )}
        </ScrollView>
      </CpFrame>
      <View style={styles.row}>
        <CpButton small label={t('logs_share')} onPress={() => void Share.share({ message: logsText(header()) }).catch(() => undefined)} style={{ flex: 1 }} />
        <CpButton small ghost label={t('logs_clear')} onPress={clearLogs} style={{ flex: 1 }} />
      </View>
      <Text style={styles.hint}>{t('logs_private')}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  intro: { fontFamily: fonts.uiMedium, fontSize: 14, color: cp.muted },
  row: { flexDirection: 'row', gap: 8 },
  box: { padding: 10 },
  line: { fontFamily: fonts.mono, fontSize: 11, lineHeight: 15, marginBottom: 3 },
  time: { color: cp.muted },
  empty: { fontFamily: fonts.mono, fontSize: 12, color: cp.muted },
  hint: { fontFamily: fonts.uiMedium, fontSize: 12, color: cp.muted }
})
