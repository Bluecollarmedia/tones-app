/**
 * Emergency mode: the whole screen flashes red/blue like a light bar, in sync
 * with a non-stop siren sequence. Max brightness, flashlight strobe, heavy
 * haptics. A frosted panel at the bottom has the horn and hold-to-exit.
 */
import * as Brightness from 'expo-brightness';
import { useKeepAwake } from 'expo-keep-awake';
import { useEffect, useMemo, useRef, useState } from 'react';
import { StatusBar, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { engine } from '../audio/engine';
import { EMERGENCY_SIREN, findSiren } from '../audio/sirens';
import { renderSiren, type Rendered } from '../audio/synth';
import { Torch } from '../components/Torch';
import { Glass, Pill } from '../components/ui';
import { buzz } from '../haptics';
import { getSettings } from '../settings';
import { T } from '../theme';
import { useAudioClock } from '../useAudioClock';

// 16 steps of 70ms: quad-flash left (red), quad-flash right (blue), then a white burst.
const STEP = 0.07;
const LEFT = [1, 0, 1, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0];
const RIGHT = [0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 0, 1, 0, 1, 0];
const WHITE = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0];

let emergencyLoop: Rendered | null = null;

export function EmergencyMode({ onExit }: { onExit: () => void }) {
  useKeepAwake();
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const startRef = useRef(0);
  const info = useMemo(() => (emergencyLoop ??= renderSiren(EMERGENCY_SIREN, 1)), []);

  useEffect(() => {
    let restore: number | null = null;
    if (getSettings().emergencyBrightness) Brightness.getBrightnessAsync()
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

  useAudioClock((t) => {
    const e = t - startRef.current;
    const s = Math.floor(e / STEP) % LEFT.length;
    if (s >= 0) setStep((prev) => (prev === s ? prev : s));
    const sec = Math.floor(e);
    setElapsed((p) => (p === sec ? p : sec));
  });

  const horn = findSiren('airhorn')!;
  const white = WHITE[step] === 1;
  const l = LEFT[step] === 1;
  const r = RIGHT[step] === 1;
  const time = `${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, '0')}`;

  return (
    <View style={styles.root}>
      <StatusBar hidden />
      <View style={styles.bar}>
        <View style={[styles.half, { backgroundColor: white ? '#fff' : l ? '#ff1030' : '#120006' }]} />
        <View style={[styles.half, { backgroundColor: white ? '#fff' : r ? '#1257ff' : '#00061a' }]} />
      </View>
      <Torch on={l || white} />

      <Glass style={[styles.panel, { marginBottom: insets.bottom + 10 }]} radius={30}>
        <View style={styles.inner}>
          <View style={styles.headRow}>
            <View>
              <Text style={styles.title}>Emergency</Text>
              <Text style={styles.sub}>Sirens and lights running · {time}</Text>
            </View>
            <View style={[styles.live, { backgroundColor: l ? T.red : r ? T.blue : '#333' }]} />
          </View>
          <View style={styles.row}>
            <Pill
              label="Hold for horn"
              icon="horn"
              grad={[T.amber, '#ff5e1a']}
              glow={T.amber}
              height={58}
              style={{ flex: 1.3 }}
              onPressIn={() => {
                engine.trigger(horn);
                buzz('heavy');
              }}
              onPressOut={() => engine.stop('airhorn')}
            />
            <Pill label="Hold to exit" height={58} style={{ flex: 1 }} delayLongPress={700} onLongPress={onExit} />
          </View>
        </View>
      </Glass>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000', justifyContent: 'flex-end' },
  bar: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, flexDirection: 'row' },
  half: { flex: 1 },
  panel: { marginHorizontal: 12 },
  inner: { padding: 18, gap: 16 },
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { color: '#fff', fontSize: 28, fontWeight: '800', letterSpacing: -0.4 },
  sub: { color: T.dim2, fontSize: 14, marginTop: 2 },
  live: { width: 14, height: 14, borderRadius: 7 },
  row: { flexDirection: 'row', gap: 10 },
});
