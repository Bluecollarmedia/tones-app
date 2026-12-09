/**
 * Emergency mode: the whole screen flashes red/blue like a light bar, in sync
 * with a non-stop siren sequence. Max brightness, flashlight strobe, heavy
 * haptics. A control panel at the bottom has the horn and a hold-to-exit key.
 */
import * as Brightness from 'expo-brightness';
import { useKeepAwake } from 'expo-keep-awake';
import { useEffect, useMemo, useRef, useState } from 'react';
import { StatusBar, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { engine } from '../audio/engine';
import { EMERGENCY_SIREN, findSiren } from '../audio/sirens';
import { renderSiren, type Rendered } from '../audio/synth';
import { Hazard, Key, Lcd, Led } from '../components/hw';
import { Torch } from '../components/Torch';
import { buzz } from '../haptics';
import { HW } from '../theme';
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
        <View style={[styles.half, { backgroundColor: white ? '#fff' : l ? '#ff1022' : '#140003' }]} />
        <View style={[styles.half, { backgroundColor: white ? '#fff' : r ? '#1450ff' : '#00041a' }]} />
      </View>
      <Torch on={l || white} />

      <View style={[styles.panel, { paddingBottom: insets.bottom + 12 }]}>
        <View style={styles.leds}>
          {[0, 1, 2, 3].map((i) => (
            <Led key={`l${i}`} on={l || white} color={HW.red} size={10} bar />
          ))}
          <View style={{ width: 18 }} />
          {[0, 1, 2, 3].map((i) => (
            <Led key={`r${i}`} on={r || white} color={HW.blue} size={10} bar />
          ))}
        </View>
        <Lcd lines={['EMERGENCY  CODE 3', `SIREN SEQ   LIGHTS ON   ${time}`]} />
        <View style={styles.row}>
          <Key
            label="Horn"
            sub="hold"
            led={HW.amber}
            height={64}
            size={16}
            style={{ flex: 1 }}
            onPressIn={() => {
              engine.trigger(horn);
              buzz('heavy');
            }}
            onPressOut={() => engine.stop('airhorn')}
          />
          <Hazard style={{ flex: 1 }}>
            <Key label="Exit" sub="hold 1 sec" danger height={56} size={16} delayLongPress={700} onLongPress={onExit} />
          </Hazard>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000', justifyContent: 'flex-end' },
  bar: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, flexDirection: 'row' },
  half: { flex: 1 },
  panel: { backgroundColor: HW.panel, borderTopLeftRadius: 18, borderTopRightRadius: 18, padding: 14, borderWidth: 1, borderColor: HW.panelEdge, gap: 10 },
  leds: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginBottom: 2 },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center' },
});
