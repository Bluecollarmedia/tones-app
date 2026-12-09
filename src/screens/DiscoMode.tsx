/**
 * Disco mode: a generated disco beat with a siren hook. The screen flashes a
 * new color on every beat, the flashlight blips, the phone thumps on the kick,
 * and a pad panel lets you drop sirens on top of the beat.
 */
import { useKeepAwake } from 'expo-keep-awake';
import { useEffect, useMemo, useRef, useState } from 'react';
import { StatusBar, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { engine } from '../audio/engine';
import { findSiren } from '../audio/sirens';
import { renderDiscoLoop } from '../audio/synth';
import { Key, Lcd, Led, MONO } from '../components/hw';
import { Torch } from '../components/Torch';
import { buzz } from '../haptics';
import { HW } from '../theme';
import { useAudioClock } from '../useAudioClock';

const COLORS = ['#ff1f6d', '#ffc400', '#00d9ff', '#7a3cff', '#00f07a', '#ff6a00', '#ff1fd2', '#b6ff00'];
const PADS = ['wail', 'yelp', 'airhorn', 'whoop', 'hyper-yelp', 'chirp'];

export function DiscoMode({ onExit }: { onExit: () => void }) {
  useKeepAwake();
  const insets = useSafeAreaInsets();
  const [bpm, setBpm] = useState(124);
  const loop = useMemo(() => renderDiscoLoop(bpm), [bpm]);
  const startRef = useRef(0);
  const [beatIdx, setBeatIdx] = useState(0);
  const [flash, setFlash] = useState(0);
  const [active, setActive] = useState<string[]>([]);

  useEffect(() => {
    startRef.current = engine.startMode(`disco-${bpm}`, loop, 0.9).startedAt;
  }, [loop, bpm]);

  useEffect(() => {
    const unsub = engine.subscribe(() => setActive(engine.activeIds()));
    return () => {
      unsub();
      engine.stopMode();
      PADS.forEach((id) => engine.stop(id));
    };
  }, []);

  useAudioClock((t) => {
    const pos = (t - startRef.current) % loop.duration;
    if (pos < 0) return;
    const beatLen = loop.duration / loop.beats.length;
    const idx = Math.floor(pos / beatLen);
    const since = pos - idx * beatLen;
    // Bright on the beat, decaying over ~40% of the beat.
    const f = Math.max(0, 1 - since / (beatLen * 0.4));
    setBeatIdx((p) => (p === idx ? p : idx));
    setFlash((p) => (Math.abs(p - f) < 0.04 ? p : f));
  });

  const color = COLORS[beatIdx % COLORS.length];
  const beatInBar = beatIdx % 4;

  return (
    <View style={[styles.root, { backgroundColor: color }]}>
      <StatusBar hidden />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: '#fff', opacity: flash * 0.5 }]} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: '#000', opacity: 0.55 * (1 - flash) }]} />
      <Torch on={flash > 0.7} />

      <View style={styles.beatRow}>
        {[0, 1, 2, 3].map((i) => (
          <View key={i} style={[styles.beat, i === beatInBar && { backgroundColor: '#fff' }]}>
            <Text style={[styles.beatNum, i === beatInBar && { color: '#000' }]}>{i + 1}</Text>
          </View>
        ))}
      </View>

      <View style={[styles.panel, { paddingBottom: insets.bottom + 12 }]}>
        <View style={styles.row}>
          <Lcd style={{ flex: 1 }} lines={[`DISCO  ${bpm} BPM`, `BAR ${Math.floor(beatIdx / 4) + 1}  BEAT ${beatInBar + 1}`]} />
          <View style={styles.tempo}>
            <Key label="+" height={30} size={14} style={{ width: 48 }} onPress={() => setBpm((b) => Math.min(160, b + 4))} />
            <Key label="−" height={30} size={14} style={{ width: 48 }} onPress={() => setBpm((b) => Math.max(90, b - 4))} />
          </View>
        </View>

        <View style={styles.labelRow}>
          <Text style={styles.label}>PADS</Text>
          <Led on={flash > 0.5} color={HW.magenta} size={6} />
        </View>
        <View style={styles.pads}>
          {PADS.map((id) => {
            const def = findSiren(id)!;
            const on = active.includes(id);
            return (
              <View key={id} style={styles.pad}>
              <Key
                label={def.name}
                led={HW.magenta}
                lit={on}
                height={52}
                size={11}
                onPressIn={() => {
                  if (on) engine.stop(id);
                  else engine.trigger(def);
                  buzz('medium');
                }}
              />
              </View>
            );
          })}
        </View>
        <Key label="Exit disco" height={46} size={12} onPress={onExit} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'space-between' },
  beatRow: { flexDirection: 'row', justifyContent: 'center', gap: 10, marginTop: 90 },
  beat: { width: 62, height: 62, borderRadius: 8, borderWidth: 2, borderColor: '#fff', alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.35)' },
  beatNum: { color: '#fff', fontFamily: MONO, fontSize: 22, fontWeight: '700' },
  panel: { backgroundColor: HW.panel, borderTopLeftRadius: 18, borderTopRightRadius: 18, padding: 14, borderWidth: 1, borderColor: HW.panelEdge },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  tempo: { gap: 4 },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12, marginBottom: 4, marginLeft: 4 },
  label: { color: HW.stencil, fontFamily: MONO, fontSize: 9, letterSpacing: 2.5 },
  pads: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -3, marginBottom: 8 },
  pad: { width: '33.33%', padding: 3 },
});
