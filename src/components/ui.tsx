/** Shared UI pieces: glyphs, icons, glass surfaces, glow, slider, pill buttons. */
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { type ReactNode, useMemo, useRef } from 'react';
import { Pressable, StyleSheet, Text, View, type GestureResponderEvent, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, Defs, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import type { SirenDef } from '../audio/sirens';
import { shapeOf } from '../audio/synth';
import { T } from '../theme';

// ---- Sound-shape glyph (drawn from the siren's real pitch curve) ------------

export function Glyph({ def, color, width = 42, height = 18 }: { def?: SirenDef; color: string; width?: number; height?: number }) {
  const d = useMemo(() => {
    if (!def) {
      // Custom tone: a little waveform.
      const bars = [0.4, 0.8, 0.55, 1, 0.65, 0.9, 0.45, 0.7];
      return bars.map((b, i) => `M${3 + i * 5} ${height / 2 - (b * height) / 2.4} V${height / 2 + (b * height) / 2.4}`).join(' ');
    }
    const pts = shapeOf(def, 40);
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
      <Path d={d} stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </Svg>
  );
}

// ---- Icons -----------------------------------------------------------------

type IconName = 'gear' | 'chevron' | 'mic' | 'stop' | 'play' | 'pause' | 'trash' | 'sparkle' | 'alert' | 'speaker' | 'plus' | 'bolt' | 'haptic' | 'more' | 'close' | 'horn';

const ICONS: Record<IconName, string> = {
  gear: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z M12 2v3 M12 19v3 M4.9 4.9l2.1 2.1 M17 17l2.1 2.1 M2 12h3 M19 12h3 M4.9 19.1L7 17 M17 7l2.1-2.1',
  chevron: 'M9 6l6 6-6 6',
  mic: 'M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3z M6 11a6 6 0 0 0 12 0 M12 17v4',
  stop: 'M7 7h10v10H7z',
  play: 'M8 5l11 7-11 7z',
  pause: 'M8 5v14 M16 5v14',
  trash: 'M5 7h14 M10 7V5h4v2 M7 7l1 13h8l1-13',
  sparkle: 'M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z M19 3v4 M17 5h4',
  alert: 'M12 3L2 20h20z M12 10v4 M12 17v.5',
  speaker: 'M4 9h4l5-4v14l-5-4H4z M16 9a4 4 0 0 1 0 6 M18.5 6.5a8 8 0 0 1 0 11',
  plus: 'M12 5v14 M5 12h14',
  bolt: 'M13 2L4 14h7l-1 8 9-12h-7z',
  haptic: 'M8 4h8v16H8z M4 8v8 M20 8v8',
  more: 'M6 12h.5 M12 12h.5 M18 12h.5',
  close: 'M6 6l12 12 M18 6L6 18',
  horn: 'M3 10v4h3l9 5V5L6 10z M18 9a5 5 0 0 1 0 6',
};

export function Icon({ name, size = 20, color = T.text, stroke = 2 }: { name: IconName; size?: number; color?: string; stroke?: number }) {
  const fillShapes = name === 'stop' || name === 'play';
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d={ICONS[name]} stroke={color} strokeWidth={name === 'more' ? 3.5 : stroke} strokeLinecap="round" strokeLinejoin="round" fill={fillShapes ? color : 'none'} />
    </Svg>
  );
}

// ---- Glow background (neon) --------------------------------------------------

/** Soft neon glows behind the content. `intensity` 0..1 brightens them (e.g. while playing). */
export function GlowBackground({ intensity = 0.5, colors = [T.red, T.blue] }: { intensity?: number; colors?: [string, string] }) {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg width="100%" height="100%">
        <Defs>
          <RadialGradient id="g1" cx="20%" cy="12%" r="60%">
            <Stop offset="0" stopColor={colors[0]} stopOpacity={0.22 + 0.25 * intensity} />
            <Stop offset="1" stopColor={colors[0]} stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id="g2" cx="90%" cy="38%" r="55%">
            <Stop offset="0" stopColor={colors[1]} stopOpacity={0.16 + 0.22 * intensity} />
            <Stop offset="1" stopColor={colors[1]} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#g1)" />
        <Rect width="100%" height="100%" fill="url(#g2)" />
      </Svg>
    </View>
  );
}

// ---- Glass surface -----------------------------------------------------------

export function Glass({ children, style, radius = 26 }: { children: ReactNode; style?: StyleProp<ViewStyle>; radius?: number }) {
  return (
    <View style={[{ borderRadius: radius, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.14)' }, style]}>
      <BlurView intensity={60} tint="dark" style={StyleSheet.absoluteFill} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(30,30,34,0.55)' }]} />
      {children}
    </View>
  );
}

// ---- Pill button -------------------------------------------------------------

interface PillProps {
  label?: string;
  icon?: IconName;
  grad?: readonly [string, string, ...string[]];
  glow?: string;
  active?: boolean;
  style?: StyleProp<ViewStyle>;
  height?: number;
  onPress?: () => void;
  onPressIn?: () => void;
  onPressOut?: () => void;
  onLongPress?: () => void;
  delayLongPress?: number;
  textColor?: string;
}

export function Pill({ label, icon, grad, glow, active = true, style, height = 48, textColor = '#fff', ...press }: PillProps) {
  const lit = grad && active;
  return (
    <Pressable {...press} style={({ pressed }) => [{ transform: [{ scale: pressed ? 0.96 : 1 }] }, style]}>
      <View
        style={[
          styles.pill,
          { height, borderRadius: height / 2.6 },
          !lit && { backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.14)' },
          lit && glow ? { shadowColor: glow, shadowOpacity: 0.75, shadowRadius: 16, shadowOffset: { width: 0, height: 4 } } : null,
        ]}
      >
        {lit && <LinearGradient colors={grad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFill, { borderRadius: height / 2.6 }]} />}
        <View style={styles.pillContent}>
          {icon && <Icon name={icon} size={18} color={textColor} />}
          {label ? <Text style={[styles.pillText, { color: textColor }]}>{label}</Text> : null}
        </View>
      </View>
    </Pressable>
  );
}

// ---- Slider ------------------------------------------------------------------

export function Slider({ value, onChange, color = '#fff' }: { value: number; onChange: (v: number) => void; color?: string }) {
  const width = useRef(1);
  const set = (e: GestureResponderEvent) => onChange(Math.max(0, Math.min(1, e.nativeEvent.locationX / width.current)));
  return (
    <View
      style={styles.sliderHit}
      onLayout={(e) => (width.current = e.nativeEvent.layout.width)}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderGrant={set}
      onResponderMove={set}
    >
      <View style={styles.sliderTrack} pointerEvents="none">
        <View style={[styles.sliderFill, { width: `${value * 100}%`, backgroundColor: color }]} />
      </View>
    </View>
  );
}

export function Dot({ color, size = 8 }: { color: string; size?: number }) {
  return (
    <Svg width={size * 2} height={size * 2}>
      <Circle cx={size} cy={size} r={size / 2} fill={color} />
    </Svg>
  );
}

const styles = StyleSheet.create({
  pill: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, paddingHorizontal: 16 },
  pillContent: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  pillText: { fontSize: 15, fontWeight: '700', letterSpacing: 0.2 },
  sliderHit: { flex: 1, height: 28, justifyContent: 'center' },
  sliderTrack: { height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.18)', overflow: 'hidden' },
  sliderFill: { height: 6, borderRadius: 3 },
});
