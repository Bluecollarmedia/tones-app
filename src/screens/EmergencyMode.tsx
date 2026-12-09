/**
 * Emergency mode: the whole screen becomes a red/blue light bar flashing in
 * sync with a non-stop siren sequence, max brightness, flashlight strobing,
 * heavy haptics. Hold the exit button to leave (so it can't be closed by a
 * stray tap).
 */
import * as Brightness from 'expo-brightness';
import { useKeepAwake } from 'expo-keep-awake';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StatusBar, StyleSheet, Text, View } from 'react-native';
import { engine } from '../audio/engine';
import { EMERGENCY_SIREN, findSiren } from '../audio/sirens';
import { renderSiren, type Rendered } from '../audio/synth';
import { Torch } from '../components/Torch';
import { buzz } from '../haptics';
import { useAudioClock } from '../useAudioClock';

// 16 steps of 70ms: quad-flash left (red), quad-flash right (blue), then both + white.
const STEP = 0.07;
const LEFT = [1, 0, 1, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0];
const RIGHT = [0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 0, 1, 0, 1, 0];
let emergencyLoop: Rendered | null = null;

const WHITE = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0];

export function EmergencyMode({ onExit }: { onExit: () => void }) {
  useKeepAwake();
  const [step, setStep] = useState(0);
  const startRef = useRef(0);
  const info = useMemo(() => (emergencyLoop ??= renderSiren(EMERGENCY_SIREN, 1)), []);

  useEffect(() => {
    let restore: number | null = null;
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

  useAudioClock((t) => {
    const s = Math.floor((t - startRef.current) / STEP) % LEFT.length;
    if (s >= 0) setStep((prev) => (prev === s ? prev : s));
  });

  const horn = findSiren('airhorn')!;
  const white = WHITE[step] === 1;

  return (
    <View style={styles.root}>
      <StatusBar hidden />
      <View style={styles.bar}>
        <View style={[styles.half, { backgroundColor: white ? '#fff' : LEFT[step] ? '#ff1022' : '#1a0003' }]} />
        <View style={[styles.half, { backgroundColor: white ? '#fff' : RIGHT[step] ? '#1450ff' : '#00051a' }]} />
      </View>
      <Torch on={LEFT[step] === 1 || white} />

      <View style={styles.overlay} pointerEvents="box-none">
        <Text style={styles.title}>EMERGENCY</Text>
        <View style={styles.row}>
          <Pressable
            style={styles.horn}
            onPressIn={() => {
              engine.trigger(horn);
              buzz('heavy');
            }}
            onPressOut={() => engine.stop('airhorn')}
          >
            <Text style={styles.hornText}>📯 HOLD FOR HORN</Text>
          </Pressable>
        </View>
        <Pressable style={styles.exit} delayLongPress={700} onLongPress={onExit}>
          <Text style={styles.exitText}>Hold to exit</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  bar: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, flexDirection: 'row' },
  half: { flex: 1 },
  overlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'space-between', paddingVertical: 70 },
  title: { color: '#fff', fontSize: 44, fontWeight: '900', letterSpacing: 4, textShadowColor: '#000', textShadowRadius: 12 },
  row: { flexDirection: 'row' },
  horn: { backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: 100, paddingVertical: 26, paddingHorizontal: 34, borderWidth: 3, borderColor: '#fff' },
  hornText: { color: '#fff', fontSize: 20, fontWeight: '900' },
  exit: { backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: 30, paddingVertical: 14, paddingHorizontal: 30 },
  exitText: { color: '#fff', fontWeight: '800', fontSize: 16 },
});
