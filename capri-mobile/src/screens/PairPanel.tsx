import React, { useRef, useState } from 'react'
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native'
import { CameraView, useCameraPermissions } from 'expo-camera'
import * as Haptics from 'expo-haptics'
import { link, LinkError } from '../link/client'
import { decodeInvite, LINK_DEFAULT_PORT, LINK_VERSION, type PairInvite } from '../link/protocol'
import { useT } from '../i18n'
import { cp, fonts } from '../theme'
import { CpBody, CpButton, CpFrame, CpInput, CpLabel } from '../ui/Cp'

type Status = { kind: 'scan' } | { kind: 'busy'; pc: string } | { kind: 'ok'; pc: string } | { kind: 'error'; text: string }

/** Scan the QR Capri Desktop shows (or type its address and code) and pair */
export function PairPanel({ onPaired }: { onPaired: (pcName: string) => void }): React.JSX.Element {
  const t = useT()
  const [permission, requestPermission] = useCameraPermissions()
  const [status, setStatus] = useState<Status>({ kind: 'scan' })
  const [manual, setManual] = useState(false)
  const [address, setAddress] = useState('')
  const [code, setCode] = useState('')
  const handling = useRef(false)

  const errorText = (err: unknown): string => {
    const c = err instanceof LinkError ? err.code : ''
    if (c === 'unreachable' || c === 'timeout' || c === 'offline') return t('pair_errUnreachable')
    if (c === 'bad-code') return t('pair_errCode')
    if (c === 'code-expired') return t('pair_errExpired')
    if (c === 'too-many-tries') return t('pair_errTries')
    if (c === 'wrong-pc') return t('pair_errWrongPc')
    if (c === 'version') return t('pair_errVersion')
    return t('pair_errOther', { error: err instanceof Error ? err.message : String(err) })
  }

  const pair = async (invite: PairInvite, viaQr: boolean): Promise<void> => {
    setStatus({ kind: 'busy', pc: invite.name })
    try {
      const pc = await link.pair(invite, viaQr)
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      setStatus({ kind: 'ok', pc })
      setTimeout(() => onPaired(pc), 900)
    } catch (err) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)
      setStatus({ kind: 'error', text: errorText(err) })
    } finally {
      handling.current = false
    }
  }

  const onScanned = (data: string): void => {
    if (handling.current || status.kind === 'busy' || status.kind === 'ok') return
    const invite = decodeInvite(data)
    if (!invite) {
      setStatus({ kind: 'error', text: t('pair_badQr') })
      return
    }
    handling.current = true
    void pair(invite, true)
  }

  const connectManual = (): void => {
    const [host, portText] = address.trim().split(/:(?=\d+$)/)
    const invite: PairInvite = {
      v: LINK_VERSION,
      hosts: [host],
      port: Number(portText) || LINK_DEFAULT_PORT,
      key: '',
      code: code.trim(),
      name: host
    }
    void pair(invite, false)
  }

  const busy = status.kind === 'busy'
  return (
    <View style={{ gap: 14 }}>
      {!manual && (
        <CpFrame tone={status.kind === 'error' ? 'warn' : 'active'} style={styles.cameraFrame}>
          {permission?.granted ? (
            <View style={styles.cameraClip}>
              <CameraView
                style={StyleSheet.absoluteFill}
                facing="back"
                barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                onBarcodeScanned={busy || status.kind === 'ok' ? undefined : (r) => onScanned(r.data)}
              />
              <View style={styles.reticle} pointerEvents="none" />
            </View>
          ) : (
            <View style={styles.cameraAsk}>
              <CpBody style={{ textAlign: 'center' }}>{t('pair_camera')}</CpBody>
              <CpButton small label={t('pair_cameraBtn')} onPress={() => void requestPermission()} />
            </View>
          )}
        </CpFrame>
      )}

      {manual && (
        <View style={{ gap: 10 }}>
          <CpBody>{t('pair_manualSub')}</CpBody>
          <CpInput value={address} onChangeText={setAddress} placeholder={t('pair_address')} autoCapitalize="none" autoCorrect={false} keyboardType="url" />
          <CpInput value={code} onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))} placeholder={t('pair_code')} keyboardType="number-pad" />
          <CpButton label={t('pair_connect')} disabled={busy || !address.trim() || code.length !== 6} onPress={connectManual} />
        </View>
      )}

      <View style={styles.status} accessibilityLiveRegion="polite">
        {status.kind === 'scan' && !manual && <CpLabel>{t('pair_scanning')}</CpLabel>}
        {status.kind === 'busy' && (
          <View style={styles.row}>
            <ActivityIndicator color={cp.yellow} size="small" />
            <Text style={[styles.statusText, { color: cp.yellow }]}>{t('pair_connecting', { pc: status.pc })}</Text>
          </View>
        )}
        {status.kind === 'ok' && <Text style={[styles.statusText, { color: cp.cyan }]}>{t('pair_ok', { pc: status.pc })}</Text>}
        {status.kind === 'error' && <Text style={[styles.statusText, { color: cp.red }]}>{status.text}</Text>}
      </View>

      <CpButton
        ghost
        small
        label={manual ? t('pair_title') : t('pair_manual')}
        onPress={() => {
          setManual(!manual)
          setStatus({ kind: 'scan' })
        }}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  cameraFrame: { height: 290, padding: 6 },
  cameraClip: { flex: 1, overflow: 'hidden', backgroundColor: '#000' },
  reticle: { position: 'absolute', top: '18%', bottom: '18%', left: '22%', right: '22%', borderWidth: 1, borderColor: cp.red },
  cameraAsk: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, padding: 20 },
  status: { minHeight: 24, justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  statusText: { fontFamily: fonts.ui, fontSize: 16 }
})
