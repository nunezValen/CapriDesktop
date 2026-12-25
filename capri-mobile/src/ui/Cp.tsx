import React, { useState } from 'react'
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle
} from 'react-native'
import Svg, { Defs, Pattern, Polygon, Rect } from 'react-native-svg'
import { cp, fonts } from '../theme'

const pad2 = (n: number): string => String(n).padStart(2, '0')

/** The chamfered outline (top-right and bottom-left corners cut) the whole desktop UI uses */
function chamfer(w: number, h: number, c: number, inset = 0): string {
  const i = inset
  return [
    [i, i],
    [w - c - i, i],
    [w - i, c + i],
    [w - i, h - i],
    [c + i, h - i],
    [i, h - c - i]
  ]
    .map(([x, y]) => `${x},${y}`)
    .join(' ')
}

export type FrameTone = 'idle' | 'active' | 'warn' | 'solid' | 'user'

const TONES: Record<FrameTone, { line: string; fill: string }> = {
  idle: { line: cp.redLine, fill: cp.panel },
  active: { line: cp.red, fill: cp.redFill },
  warn: { line: cp.warnLine, fill: cp.warnFill },
  solid: { line: cp.red, fill: cp.red },
  /** The user's messages: the cyan of "link online" */
  user: { line: cp.cyan, fill: '#0a1a1d' }
}

interface FrameProps {
  tone?: FrameTone
  cut?: number
  style?: StyleProp<ViewStyle>
  children?: React.ReactNode
  marker?: boolean
}

/** cp-frame: 1px border, chamfered corners, flat fill */
export function CpFrame({ tone = 'idle', cut = 10, style, children, marker }: FrameProps): React.JSX.Element {
  const [size, setSize] = useState({ w: 0, h: 0 })
  const onLayout = (e: LayoutChangeEvent): void => {
    const { width, height } = e.nativeEvent.layout
    if (width !== size.w || height !== size.h) setSize({ w: width, h: height })
  }
  const { line, fill } = TONES[tone]
  return (
    // zIndex 0 makes the frame its own layer and -1 keeps the outline behind what's inside: on the web
    // an absolute svg would otherwise paint over a text field and hide what's typed
    <View style={[{ zIndex: 0 }, style]} onLayout={onLayout}>
      {size.w > 0 && (
        <Svg style={[StyleSheet.absoluteFill, { zIndex: -1 }]} width={size.w} height={size.h} pointerEvents="none">
          <Polygon points={chamfer(size.w, size.h, cut)} fill={line} />
          <Polygon points={chamfer(size.w, size.h, cut - 0.4, 1)} fill={fill} />
        </Svg>
      )}
      {marker && <View style={s.marker} />}
      {children}
    </View>
  )
}

interface ButtonProps {
  label: string
  onPress: () => void
  ghost?: boolean
  disabled?: boolean
  style?: StyleProp<ViewStyle>
  small?: boolean
  icon?: React.ReactNode
}

/** cp-btn (solid red, dark text) or cp-btn-ghost (outlined) */
export function CpButton({ label, onPress, ghost, disabled, style, small, icon }: ButtonProps): React.JSX.Element {
  return (
    <Pressable onPress={onPress} disabled={disabled} style={({ pressed }) => [{ opacity: disabled ? 0.35 : pressed ? 0.75 : 1 }, style]}>
      <CpFrame tone={ghost ? 'idle' : 'solid'} cut={9} style={[s.btn, small && s.btnSmall]}>
        {icon}
        <Text style={[s.btnText, small && s.btnTextSmall, { color: ghost ? cp.red : '#140808' }]}>{label}</Text>
      </CpFrame>
    </Pressable>
  )
}

interface OptionProps {
  title: string
  sub?: string
  active?: boolean
  onPress: () => void
  right?: React.ReactNode
  index?: number
}

/** A menu row like the game's: marker bar on the left when chosen */
export function CpOption({ title, sub, active, onPress, right, index }: OptionProps): React.JSX.Element {
  return (
    <Pressable onPress={onPress}>
      <CpFrame tone={active ? 'active' : 'idle'} marker={active} style={s.option}>
        {index !== undefined && <Text style={s.optionIndex}>{pad2(index)}</Text>}
        <View style={{ flex: 1 }}>
          <Text style={[s.optionTitle, { color: active ? cp.redHi : cp.redDim }]}>{title}</Text>
          {!!sub && <Text style={s.optionSub}>{sub}</Text>}
        </View>
        {right}
      </CpFrame>
    </Pressable>
  )
}

export function CpLabel({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }): React.JSX.Element {
  return <Text style={[s.label, style]}>{children}</Text>
}

export function CpTitle({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }): React.JSX.Element {
  return <Text style={[s.title, style]}>{children}</Text>
}

export function CpBody({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }): React.JSX.Element {
  return <Text style={[s.body, style]}>{children}</Text>
}

/** Header rule with a solid block at the start */
export function CpRule({ style }: { style?: StyleProp<ViewStyle> }): React.JSX.Element {
  return (
    <View style={[s.rule, style]}>
      <View style={s.ruleBlock} />
    </View>
  )
}

/** Progress segments: on (red), ok (cyan), busy (yellow) */
export function CpSegs({ total, on, tone = 'on' }: { total: number; on: number; tone?: 'on' | 'ok' }): React.JSX.Element {
  return (
    <View style={{ flexDirection: 'row', gap: 4 }}>
      {Array.from({ length: total }, (_, i) => (
        <View key={i} style={[s.seg, i < on && { backgroundColor: tone === 'ok' ? cp.cyan : cp.red }]} />
      ))}
    </View>
  )
}

/** Small mono tag + big condensed title at the top of every page */
export function PageHead({ index, tag, title, sub }: { index: number; tag: string; title: string; sub?: string }): React.JSX.Element {
  return (
    <View style={{ marginBottom: 22 }}>
      <CpLabel>
        {pad2(index)} // {tag}
      </CpLabel>
      <CpTitle style={{ marginTop: 8 }}>{title}</CpTitle>
      {!!sub && <CpBody style={{ marginTop: 10 }}>{sub}</CpBody>}
    </View>
  )
}

/** "> " prompt input in an active frame */
export function CpInput(props: TextInputProps & { prompt?: boolean; frameStyle?: StyleProp<ViewStyle> }): React.JSX.Element {
  const { prompt = true, frameStyle, style, ...rest } = props
  return (
    <CpFrame tone="active" style={[s.inputFrame, frameStyle]}>
      {prompt && <Text style={s.inputPrompt}>&gt;</Text>}
      <TextInput placeholderTextColor={cp.placeholder} selectionColor={cp.red} cursorColor={cp.red} style={[s.input, style]} {...rest} />
    </CpFrame>
  )
}

/** Very faint scanlines over everything */
export function Scanlines(): React.JSX.Element {
  return (
    <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <Pattern id="scan" width="4" height="4" patternUnits="userSpaceOnUse">
          <Rect x="0" y="3" width="4" height="1" fill="rgba(255,95,87,0.035)" />
        </Pattern>
      </Defs>
      <Rect width="100%" height="100%" fill="url(#scan)" />
    </Svg>
  )
}

const s = StyleSheet.create({
  marker: { position: 'absolute', left: 0, top: 8, bottom: 8, width: 3, backgroundColor: cp.red },
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 13, paddingHorizontal: 20 },
  btnSmall: { paddingVertical: 8, paddingHorizontal: 14 },
  btnText: { fontFamily: fonts.uiBold, fontSize: 16, letterSpacing: 2.2, textTransform: 'uppercase' },
  btnTextSmall: { fontSize: 13, letterSpacing: 1.6 },
  option: { flexDirection: 'row', alignItems: 'center', paddingLeft: 18, paddingRight: 14, paddingVertical: 13, gap: 12 },
  optionIndex: { fontFamily: fonts.mono, fontSize: 11, color: cp.redDim, width: 20 },
  optionTitle: { fontFamily: fonts.uiBold, fontSize: 17, letterSpacing: 1, textTransform: 'uppercase' },
  optionSub: { fontFamily: fonts.uiMedium, fontSize: 14, color: cp.muted, marginTop: 2, lineHeight: 18 },
  label: { fontFamily: fonts.mono, fontSize: 11, letterSpacing: 2, textTransform: 'uppercase', color: cp.redDim },
  title: { fontFamily: fonts.uiBold, fontSize: 32, lineHeight: 34, letterSpacing: 1.8, textTransform: 'uppercase', color: cp.red },
  body: { fontFamily: fonts.uiMedium, fontSize: 16, lineHeight: 21, color: cp.muted },
  rule: { height: 1, backgroundColor: cp.redLine },
  ruleBlock: { position: 'absolute', left: 0, top: -1, width: 64, height: 3, backgroundColor: cp.red },
  seg: { height: 4, width: 22, backgroundColor: 'rgba(255, 95, 87, 0.18)' },
  inputFrame: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 4, gap: 10 },
  inputPrompt: { fontFamily: fonts.mono, color: cp.red, fontSize: 18 },
  // No browser focus ring in the web preview: the red frame already shows the field
  input: { flex: 1, fontFamily: fonts.ui, fontSize: 18, color: cp.text, paddingVertical: 10, ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : {}) }
})
