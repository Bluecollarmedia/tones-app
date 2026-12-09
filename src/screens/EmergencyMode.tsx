/**
 * Emergency mode: the WHOLE screen is the light bar, flashing in the pattern picked
 * in Studio (tap the pattern name to switch live), over a non-stop siren sequence.
 * Max brightness, flashlight strobe, heavy haptics. Horn and exit float on top.
 */
import * as Brightness from 'expo-brightness';
import { useKeepAwake } from 'expo-keep-awake';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Pressable, StatusBar, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { engine } from '../audio/engine';
import { EMERGENCY_SIREN, findSiren } from '../audio/sirens';
import { renderSiren, type Rendered } from '../audio/synth';
import { Torch } from '../components/Torch';
import { fmtTime, Icon } from '../components/ui';
import { buzz } from '../haptics';
import { EMERGENCY_LIGHTS, getSettings, updateSettings, useSettings, type EmergencyLights } from '../settings';

const RED = '#FF1A2E';
const BLUE = '#1F5BFF';
const WHITE = '#FFFFFF';
const OFF_L = '#140306';
const OFF_R = '#03081A';

type Frame = { l: string; r: string; torch: boolean };

// Step patterns: L = left red, R = right blue, A = whole screen red, B = whole screen blue, W = white, 0 = dark.
const STEPS: Record<Exclude<EmergencyLights, 'pulse'>, { step: number; seq: string }> = {
  police: { step: 0.07, seq: 'L0L0L0L0R0R0R0W0' },
  hyper: { step: 0.04, seq: 'L0R0L0R0L0R0W0' },
  strobe: { step: 0.06, seq: 'A0A0A0B0B0B0W0' },
  wigwag: { step: 0.32, seq: 'LR' },
};

function mix(a: string, b: string, t: number) {
  const p = (h: string, i: number) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  const c = [0, 1, 2].map((i) => Math.round(p(a, i) + (p(b, i) - p(a, i)) * t));
  return `rgb(${c.join(',')})`;
}

function frameAt(pattern: EmergencyLights, t: number): { key: string; frame: Frame } {
  if (pattern === 'pulse') {
    const a = (Math.sin(t * Math.PI * 2 * 0.8) + 1) / 2;
    const q = Math.round(a * 24) / 24; // 24 shades is smooth enough, and limits re-renders
    return { key: `p${q}`, frame: { l: mix(OFF_L, RED, q), r: mix(OFF_R, BLUE, 1 - q), torch: q > 0.85 } };
  }
  const { step, seq } = STEPS[pattern];
  const i = Math.floor(t / step) % seq.length;
  const c = seq[i];
  const frame: Frame =
    c === 'L' ? { l: RED, r: OFF_R, torch: true }
    : c === 'R' ? { l: OFF_L, r: BLUE, torch: false }
    : c === 'A' ? { l: RED, r: RED, torch: true }
    : c === 'B' ? { l: BLUE, r: BLUE, torch: false }
    : c === 'W' ? { l: WHITE, r: WHITE, torch: true }
    : { l: OFF_L, r: OFF_R, torch: false };
  return { key: `${pattern}${i}`, frame };
}

let emergencyLoop: Rendered | null = null;

export function EmergencyMode({ onExit }: { onExit: () => void }) {
  useKeepAwake();
  const insets = useSafeAreaInsets();
  const { emergencyLights } = useSettings();
  const [frame, setFrame] = useState<Frame>({ l: OFF_L, r: OFF_R, torch: false });
  const [elapsed, setElapsed] = useState(0);
  const lastKey = useRef('');
  const startRef = useRef(0);
  const exitFill = useRef(new Animated.Value(0)).current;
  const info = useMemo(() => (emergencyLoop ??= renderSiren(EMERGENCY_SIREN, 1)), []);

  useEffect(() => {
    let restore: number | null = null;
    if (getSettings().emergencyBrightness)
      Brightness.getBrightnessAsync()
        .then((b) => {
          restore = b;
          return Brightness.setBrightnessAsync(1);
        })
        .catch(() => {});
    engine.stopAll();
    startRef.current = engine.startMode('emergency', info).startedAt;
    buzz('heavy');
    return () => {
      engine.stopMode();
      engine.stop('airhorn');
      if (restore !== null) Brightness.setBrightnessAsync(restore).catch(() => {});
    };
  }, [info]);

  // Lights run on the audio clock so they stay locked to the sirens.
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      const e = Math.max(0, engine.currentTime - startRef.current);
      const { key, frame: f } = frameAt(emergencyLights, e);
      if (key !== lastKey.current) {
        lastKey.current = key;
        setFrame(f);
      }
      const sec = Math.floor(e);
      setElapsed((p) => (p === sec ? p : sec));
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [emergencyLights]);

  const horn = findSiren('airhorn')!;
  const idx = EMERGENCY_LIGHTS.findIndex((p) => p.key === emergencyLights);
  const label = EMERGENCY_LIGHTS[idx]?.label ?? 'Police';
  const nextPattern = () => {
    updateSettings({ emergencyLights: EMERGENCY_LIGHTS[(idx + 1) % EMERGENCY_LIGHTS.length].key });
    buzz('medium');
  };

  const startExit = () => {
    buzz('light');
    Animated.timing(exitFill, { toValue: 1, duration: 800, useNativeDriver: false }).start(({ finished }) => {
      if (finished) {
        buzz('heavy');
        onExit();
      }
    });
  };
  const cancelExit = () => {
    exitFill.stopAnimation();
    Animated.timing(exitFill, { toValue: 0, duration: 150, useNativeDriver: false }).start();
  };

  return (
    <View style={styles.root}>
      <StatusBar hidden />
      <View style={styles.lights}>
        <View style={[styles.half, { backgroundColor: frame.l }]} />
        <View style={[styles.half, { backgroundColor: frame.r }]} />
      </View>
      <Torch on={frame.torch} />

      <View style={[styles.top, { paddingTop: insets.top + 12 }]}>
        <View style={styles.tag}>
          <View style={[styles.live, { backgroundColor: RED }]} />
          <Text style={styles.tagText}>EMERGENCY · {fmtTime(elapsed)}</Text>
        </View>
        <Pressable onPress={nextPattern} hitSlop={8} style={styles.tag}>
          <Text style={styles.tagText}>{label.toUpperCase()}</Text>
          <Icon name="chevron" size={14} color="#fff" />
        </Pressable>
      </View>

      <View style={[styles.bottom, { paddingBottom: insets.bottom + 14 }]}>
        <Pressable
          onPressIn={() => {
            engine.trigger(horn);
            buzz('heavy');
          }}
          onPressOut={() => engine.stop('airhorn')}
          style={({ pressed }) => [styles.btn, styles.horn, pressed && { backgroundColor: 'rgba(255,59,82,0.75)', transform: [{ scale: 0.98 }] }]}
        >
          <View style={styles.btnInner}>
            <Icon name="horn" size={20} color="#fff" />
            <Text style={styles.btnText}>HOLD FOR HORN</Text>
          </View>
        </Pressable>
        <Pressable onPressIn={startExit} onPressOut={cancelExit} style={[styles.btn, styles.exit]} accessibilityLabel="Exit emergency" accessibilityHint="Press and hold">
          <Animated.View style={[styles.fill, { width: exitFill.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }]} />
          <Text style={styles.exitText}>HOLD TO EXIT</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000', justifyContent: 'space-between' },
  lights: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, flexDirection: 'row' },
  half: { flex: 1 },
  top: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 16 },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    height: 32,
    paddingHorizontal: 12,
    borderRadius: 16,
    backgroundColor: 'rgba(0,0,0,0.5)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
  },
  live: { width: 8, height: 8, borderRadius: 4 },
  tagText: { color: '#fff', fontSize: 12, fontWeight: '700', letterSpacing: 1 },
  bottom: { paddingHorizontal: 16, gap: 10 },
  btn: { borderRadius: 18, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderWidth: 1 },
  horn: { height: 68, backgroundColor: 'rgba(0,0,0,0.5)', borderColor: 'rgba(255,255,255,0.28)' },
  btnInner: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  btnText: { color: '#fff', fontSize: 16, fontWeight: '800', letterSpacing: 1.2 },
  exit: { height: 50, backgroundColor: 'rgba(0,0,0,0.5)', borderColor: 'rgba(255,255,255,0.18)' },
  fill: { position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: 'rgba(255,255,255,0.3)' },
  exitText: { color: '#fff', fontSize: 13, fontWeight: '700', letterSpacing: 1.2 },
});
