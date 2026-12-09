/** Shared UI: sound glyphs, icons, buttons, toggles, chips, slider. */
import { type ReactNode, useMemo, useRef } from 'react';
import { Pressable, StyleSheet, Text, View, type GestureResponderEvent, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import type { SirenDef } from '../audio/sirens';
import { shapeOf } from '../audio/synth';
import { R, T } from '../theme';

// ---- Sound-shape glyph (drawn from the siren's real pitch curve) ------------

export function Glyph({ def, color, width = 44, height = 18 }: { def?: SirenDef; color: string; width?: number; height?: number }) {
  const d = useMemo(() => {
    if (!def) {
      // Custom tone: a little waveform.
      const bars = [0.35, 0.8, 0.5, 1, 0.6, 0.9, 0.4, 0.7];
      return bars.map((b, i) => `M${3 + i * 5} ${height / 2 - (b * height) / 2.4} V${height / 2 + (b * height) / 2.4}`).join(' ');
    }
    const pts = shapeOf(def, 72);
    const pad = 2;
    let path = '';
    let drawing = false;
    for (const p of pts) {
      const x = pad + p.x * (width - pad * 2);
      const y = height - pad - p.y * (height - pad * 2);
      if (!p.on) {
        drawing = false;
        continue;
      }
      path += `${drawing ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)} `;
      drawing = true;
    }
    return path;
  }, [def, width, height]);
  return (
    <Svg width={width} height={height}>
      <Path d={d} stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </Svg>
  );
}

// ---- Icons -----------------------------------------------------------------

export type IconName =
  | 'gear' | 'chevron' | 'back' | 'mic' | 'stop' | 'play' | 'pause' | 'trash' | 'sparkle' | 'alert' | 'speaker' | 'plus' | 'minus'
  | 'bolt' | 'more' | 'close' | 'horn' | 'record' | 'handle' | 'search' | 'loop' | 'check' | 'disco' | 'siren';

const ICONS: Record<IconName, string> = {
  gear: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z M12 2v3 M12 19v3 M4.9 4.9l2.1 2.1 M17 17l2.1 2.1 M2 12h3 M19 12h3 M4.9 19.1L7 17 M17 7l2.1-2.1',
  chevron: 'M9 6l6 6-6 6',
  back: 'M15 6l-6 6 6 6',
  mic: 'M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3z M6 11a6 6 0 0 0 12 0 M12 17v4',
  stop: 'M7 7h10v10H7z',
  play: 'M8 5l11 7-11 7z',
  pause: 'M8 5v14 M16 5v14',
  trash: 'M5 7h14 M10 7V5h4v2 M7 7l1 13h8l1-13',
  sparkle: 'M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z',
  alert: 'M12 3L2 20h20z M12 10v4 M12 17v.5',
  speaker: 'M4 9h4l5-4v14l-5-4H4z M16 9a4 4 0 0 1 0 6',
  plus: 'M12 5v14 M5 12h14',
  minus: 'M5 12h14',
  bolt: 'M13 2L4 14h7l-1 8 9-12h-7z',
  more: 'M6 12h.5 M12 12h.5 M18 12h.5',
  close: 'M6 6l12 12 M18 6L6 18',
  horn: 'M3 10v4h3l9 5V5L6 10z M18 9a5 5 0 0 1 0 6',
  record: 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10z',
  handle: 'M5 9h14 M5 15h14',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z M16 16l4 4',
  loop: 'M17 2l3 3-3 3 M4 11V9a4 4 0 0 1 4-4h12 M7 22l-3-3 3-3 M20 13v2a4 4 0 0 1-4 4H4',
  check: 'M5 12l5 5 9-10',
  disco: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M3 12h18 M12 3c3 3 3 15 0 18 M12 3c-3 3-3 15 0 18',
  siren: 'M6 18v-6a6 6 0 0 1 12 0v6 M4 18h16v3H4z M12 3v2 M4.5 6.5l1.4 1.4 M19.5 6.5l-1.4 1.4',
};

const FILLED: IconName[] = ['stop', 'play', 'record'];

export function Icon({ name, size = 20, color = T.text, stroke = 2 }: { name: IconName; size?: number; color?: string; stroke?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d={ICONS[name]}
        stroke={color}
        strokeWidth={name === 'more' ? 3.5 : stroke}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill={FILLED.includes(name) ? color : 'none'}
      />
    </Svg>
  );
}

// ---- Buttons ---------------------------------------------------------------

interface BtnProps {
  label?: string;
  icon?: IconName;
  color?: string; // background
  textColor?: string;
  height?: number;
  style?: StyleProp<ViewStyle>;
  disabled?: boolean;
  onPress?: () => void;
  onPressIn?: () => void;
  onPressOut?: () => void;
  onLongPress?: () => void;
  delayLongPress?: number;
  children?: ReactNode;
}

/** Solid, flat button. No gradients. */
export function Btn({ label, icon, color = T.elevated, textColor = T.text, height = 48, style, children, disabled, ...press }: BtnProps) {
  return (
    <Pressable
      {...press}
      disabled={disabled}
      style={({ pressed }) => [
        styles.btn,
        { height, backgroundColor: color, opacity: disabled ? 0.4 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] },
        color === T.elevated && styles.btnBorder,
        style,
      ]}
    >
      {children}
      <View style={styles.btnContent}>
        {icon && <Icon name={icon} size={17} color={textColor} />}
        {label ? <Text style={[styles.btnText, { color: textColor }]}>{label}</Text> : null}
      </View>
    </Pressable>
  );
}

/** Round icon button (header actions). */
export function RoundBtn({ icon, label, on, onPress, color = T.blue }: { icon: IconName; label?: string; on?: boolean; onPress: () => void; color?: string }) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [
        styles.round,
        on && { backgroundColor: color, borderColor: color },
        pressed && { transform: [{ scale: 0.92 }] },
      ]}
    >
      <View style={styles.btnContent}>
        <Icon name={icon} size={16} color={on ? '#fff' : T.muted} />
        {label ? <Text style={[styles.roundLabel, { color: on ? '#fff' : T.muted }]}>{label}</Text> : null}
      </View>
    </Pressable>
  );
}

// ---- Toggle & chips ----------------------------------------------------------

export function Toggle({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <Pressable onPress={() => onChange(!value)} hitSlop={8} style={[styles.toggle, value && { backgroundColor: T.blue, borderColor: T.blue }]}>
      <View style={[styles.knob, value && { transform: [{ translateX: 18 }], backgroundColor: '#fff' }]} />
    </Pressable>
  );
}

/** A row of choices; the selected one is filled. */
export function Chips<K extends string | number>({
  options,
  value,
  onChange,
  accent = T.blue,
  stretch,
}: {
  options: { key: K; label: string }[];
  value: K;
  onChange: (k: K) => void;
  accent?: string;
  stretch?: boolean;
}) {
  return (
    <View style={[styles.chips, stretch && { alignSelf: 'stretch' }]}>
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable
            key={String(o.key)}
            onPress={() => onChange(o.key)}
            style={[styles.chip, stretch && { flex: 1 }, on && { backgroundColor: accent }]}
          >
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={[styles.chipText, on && { color: '#fff' }]}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

// ---- Slider ------------------------------------------------------------------

export function Slider({ value, onChange, color = T.text }: { value: number; onChange: (v: number) => void; color?: string }) {
  const width = useRef(1);
  const set = (e: GestureResponderEvent) => onChange(Math.max(0, Math.min(1, e.nativeEvent.locationX / width.current)));
  return (
    <View
      style={styles.sliderHit}
      onLayout={(e) => (width.current = e.nativeEvent.layout.width)}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={set}
      onResponderMove={set}
    >
      <View style={styles.sliderTrack} pointerEvents="none">
        <View style={[styles.sliderFill, { width: `${value * 100}%`, backgroundColor: color }]} />
      </View>
    </View>
  );
}

// ---- Text helpers --------------------------------------------------------------

export function Eyebrow({ children, color = T.muted, style }: { children: ReactNode; color?: string; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={style}>
      <Text style={[styles.eyebrow, { color }]}>{children}</Text>
    </View>
  );
}

export const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

const styles = StyleSheet.create({
  btn: { borderRadius: R.control + 2, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, overflow: 'hidden' },
  btnBorder: { borderWidth: 1, borderColor: T.border },
  btnContent: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  btnText: { fontSize: 15, fontWeight: '600', letterSpacing: 0.1 },
  round: {
    height: 36,
    minWidth: 36,
    paddingHorizontal: 10,
    borderRadius: 18,
    backgroundColor: T.elevated,
    borderWidth: 1,
    borderColor: T.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roundLabel: { fontSize: 13, fontWeight: '700' },
  toggle: { width: 44, height: 26, borderRadius: 13, backgroundColor: T.elevated, borderWidth: 1, borderColor: T.border, padding: 2 },
  knob: { width: 20, height: 20, borderRadius: 10, backgroundColor: T.muted },
  chips: { flexDirection: 'row', backgroundColor: T.bg, borderRadius: 10, padding: 3, gap: 2, borderWidth: 1, borderColor: T.border },
  chip: { minWidth: 30, height: 28, paddingHorizontal: 6, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  chipText: { color: T.muted, fontSize: 12.5, fontWeight: '600' },
  sliderHit: { flex: 1, height: 28, justifyContent: 'center' },
  sliderTrack: { height: 4, borderRadius: 2, backgroundColor: T.border, overflow: 'hidden' },
  sliderFill: { height: 4, borderRadius: 2 },
  eyebrow: { fontSize: 11, fontWeight: '700', letterSpacing: 0.9 },
});
