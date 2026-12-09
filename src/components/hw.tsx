/**
 * Hardware-style building blocks: the app is designed to look and feel like a
 * vehicle siren control head. Rubber keys with LED indicators, an amber
 * display window, stenciled panel labels, screws, hazard striping.
 */
import { type ReactNode, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, type GestureResponderEvent, type StyleProp, type ViewStyle } from 'react-native';
import { HW } from '../theme';

export const MONO = Platform.select({ ios: 'Menlo', default: 'monospace' });

// ---- LED -------------------------------------------------------------------

export function Led({ on, color = HW.red, size = 7, bar = false }: { on: boolean; color?: string; size?: number; bar?: boolean }) {
  return (
    <View
      style={[
        bar ? { width: size * 3.2, height: size * 0.75, borderRadius: size } : { width: size, height: size, borderRadius: size },
        { backgroundColor: on ? color : HW.ledOff, borderWidth: 1, borderColor: on ? color : '#000' },
        on && { shadowColor: color, shadowOpacity: 1, shadowRadius: size, shadowOffset: { width: 0, height: 0 } },
      ]}
    />
  );
}

// ---- Key ---------------------------------------------------------------------

export interface KeyProps {
  label: string;
  sub?: string;
  lit?: boolean;
  led?: string; // LED color; omit for no LED
  danger?: boolean; // red cap
  height?: number;
  size?: number; // label font size
  fit?: boolean; // one line, shrink to fit
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  onPressIn?: () => void;
  onPressOut?: () => void;
  onLongPress?: () => void;
  delayLongPress?: number;
  children?: ReactNode;
}

export function Key({ label, sub, lit = false, led, danger, height = 58, size = 13, fit, style, children, ...press }: KeyProps) {
  const glow = led ?? HW.red;
  return (
    <View style={[styles.bezel, style]}>
      <Pressable
        {...press}
        style={({ pressed }) => [
          styles.cap,
          { height },
          danger && styles.capDanger,
          pressed && styles.capPressed,
          pressed && danger && { backgroundColor: '#6e0a12' },
        ]}
      >
        {lit && <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: glow, opacity: 0.1, borderRadius: 7 }]} />}
        {led && (
          <View style={styles.ledSlot}>
            <Led on={lit} color={glow} bar />
          </View>
        )}
        <Text numberOfLines={fit ? 1 : 2} adjustsFontSizeToFit={fit} minimumFontScale={0.7} style={[styles.label, { fontSize: size }, fit && { letterSpacing: 0.6 }, lit && { color: tint(glow) }, danger && { color: '#fff' }]}>
          {label}
        </Text>
        {sub ? <Text style={styles.sub}>{sub}</Text> : null}
        {children}
      </Pressable>
    </View>
  );
}

/** Backlit label color for a lit key: the LED color, lightened. */
function tint(c: string): string {
  const map: Record<string, string> = { [HW.red]: '#ff6b74', [HW.amber]: '#ffc560', [HW.blue]: '#7fb2ff', [HW.green]: '#6dffb0', [HW.magenta]: '#ff8af0' };
  return map[c] ?? '#fff';
}

// ---- Display window ----------------------------------------------------------

export function Lcd({ lines, style }: { lines: string[]; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.lcdBezel, style]}>
      <View style={styles.lcd}>
        {lines.map((l, i) => (
          <Text key={i} numberOfLines={1} style={[styles.lcdText, i === 0 && styles.lcdMain]}>
            {l}
          </Text>
        ))}
      </View>
    </View>
  );
}

// ---- Panel pieces ------------------------------------------------------------

export function PanelLabel({ text, right }: { text: string; right?: string }) {
  return (
    <View style={styles.panelLabelRow}>
      <Text style={styles.panelLabel}>{text}</Text>
      <View style={styles.rule} />
      {right ? <Text style={styles.panelHint}>{right}</Text> : null}
    </View>
  );
}

export function Screw({ style }: { style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.screw, style]}>
      <View style={styles.screwSlot} />
    </View>
  );
}

export function Screws() {
  return (
    <>
      <Screw style={{ position: 'absolute', top: 8, left: 8 }} />
      <Screw style={{ position: 'absolute', top: 8, right: 8 }} />
      <Screw style={{ position: 'absolute', bottom: 8, left: 8 }} />
      <Screw style={{ position: 'absolute', bottom: 8, right: 8 }} />
    </>
  );
}

/** Yellow/black diagonal hazard striping around a guarded control. */
export function Hazard({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.hazard, style]}>
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        {Array.from({ length: 80 }, (_, i) => (
          <View key={i} style={[styles.stripe, { left: i * 18 - 500, backgroundColor: i % 2 ? '#111' : HW.hazard }]} />
        ))}
      </View>
      <View style={{ margin: 5 }}>{children}</View>
    </View>
  );
}

// ---- Segmented level meter (volume) -----------------------------------------

export function LevelBar({ value, onChange, segments = 12 }: { value: number; onChange: (v: number) => void; segments?: number }) {
  const width = useRef(1);
  const [, force] = useState(0);
  const set = (e: GestureResponderEvent) => {
    const v = Math.max(0, Math.min(1, e.nativeEvent.locationX / width.current));
    onChange(Math.round(v * segments) / segments);
    force((n) => n + 1);
  };
  const lit = Math.round(value * segments);
  return (
    <View
      style={styles.levelWrap}
      onLayout={(e) => (width.current = e.nativeEvent.layout.width)}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderGrant={set}
      onResponderMove={set}
    >
      {Array.from({ length: segments }, (_, i) => {
        const on = i < lit;
        const c = i >= segments - 2 ? HW.red : i >= segments - 5 ? HW.amber : HW.green;
        return <View key={i} pointerEvents="none" style={[styles.seg, { backgroundColor: on ? c : HW.ledOff }, on && { shadowColor: c, shadowOpacity: 0.9, shadowRadius: 4, shadowOffset: { width: 0, height: 0 } }]} />;
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bezel: { backgroundColor: '#030304', borderRadius: 10, padding: 3 },
  cap: {
    borderRadius: 7,
    backgroundColor: HW.key,
    borderWidth: 1,
    borderTopColor: '#3a3c43',
    borderLeftColor: '#2a2c31',
    borderRightColor: '#16171a',
    borderBottomColor: '#0a0a0b',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.8,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 2 },
  },
  capDanger: { backgroundColor: '#8e0d18', borderTopColor: '#c22433', borderBottomColor: '#3a0308' },
  capPressed: { backgroundColor: '#141518', transform: [{ translateY: 1.5 }], borderTopColor: '#1d1e22', shadowOpacity: 0 },
  ledSlot: { position: 'absolute', top: 7 },
  label: { color: HW.label, fontWeight: '800', letterSpacing: 1.2, textAlign: 'center', textTransform: 'uppercase', marginTop: 6 },
  sub: { color: HW.dim, fontSize: 8, letterSpacing: 1.2, marginTop: 3, fontFamily: MONO, textTransform: 'uppercase' },
  lcdBezel: { backgroundColor: '#000', borderRadius: 8, padding: 4, borderWidth: 1, borderColor: '#26272c' },
  lcd: { backgroundColor: HW.lcdBg, borderRadius: 4, paddingHorizontal: 10, paddingVertical: 7 },
  lcdText: { fontFamily: MONO, color: HW.lcdDim, fontSize: 11, letterSpacing: 1 },
  lcdMain: { color: HW.lcd, fontSize: 16, fontWeight: '700', textShadowColor: HW.lcd, textShadowRadius: 6, marginBottom: 2 },
  panelLabelRow: { flexDirection: 'row', alignItems: 'center', marginTop: 12, marginBottom: 6, paddingHorizontal: 4 },
  panelLabel: { color: HW.stencil, fontFamily: MONO, fontSize: 10, fontWeight: '700', letterSpacing: 2.5 },
  rule: { flex: 1, height: 1, backgroundColor: '#25272d', marginHorizontal: 8 },
  panelHint: { color: HW.dim, fontFamily: MONO, fontSize: 9, letterSpacing: 1 },
  screw: { width: 11, height: 11, borderRadius: 6, backgroundColor: '#2c2e33', borderWidth: 1, borderColor: '#0b0b0c', alignItems: 'center', justifyContent: 'center' },
  screwSlot: { width: 7, height: 1.5, backgroundColor: '#0d0d0f', transform: [{ rotate: '35deg' }] },
  hazard: { borderRadius: 10, overflow: 'hidden', backgroundColor: HW.hazard },
  stripe: { position: 'absolute', top: -400, width: 9, height: 1200, transform: [{ rotate: '35deg' }] },
  levelWrap: { flex: 1, flexDirection: 'row', height: 30, alignItems: 'center', gap: 3, backgroundColor: '#000', borderRadius: 6, paddingHorizontal: 6, borderWidth: 1, borderColor: '#26272c' },
  seg: { flex: 1, height: 14, borderRadius: 2 },
});
