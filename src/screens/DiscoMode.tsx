/**
 * Disco mode: a generated disco beat with a siren hook. The screen flashes a
 * new color on every beat, a neon ring pulses with the kick, the flashlight
 * blips, the phone thumps, and pads let you drop sirens on top of the beat.
 */
import { useKeepAwake } from 'expo-keep-awake';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StatusBar, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { engine } from '../audio/engine';
import { findSiren } from '../audio/sirens';
import { renderDiscoLoop } from '../audio/synth';
import { Torch } from '../components/Torch';
import { Glass, Glyph, Icon, Pill } from '../components/ui';
import { buzz } from '../haptics';
import { T } from '../theme';
import { useAudioClock } from '../useAudioClock';

const COLORS = ['#ff2d55', '#ffcc00', '#00d9ff', '#7a3cff', '#00f07a', '#ff6a00', '#ff1fd2', '#5e5ce6'];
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
    const f = Math.max(0, 1 - since / (beatLen * 0.4));
    setBeatIdx((p) => (p === idx ? p : idx));
    setFlash((p) => (Math.abs(p - f) < 0.04 ? p : f));
  });

  const color = COLORS[beatIdx % COLORS.length];
  const beatInBar = beatIdx % 4;

  return (
    <View style={[styles.root, { backgroundColor: color }]}>
      <StatusBar hidden />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: '#fff', opacity: flash * 0.45 }]} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: '#000', opacity: 0.6 * (1 - flash) }]} />
      <Torch on={flash > 0.7} />

      <View style={styles.center}>
        <View style={[styles.ringGlow, { transform: [{ scale: 1 + flash * 0.12 }], shadowColor: color }]}>
          <LinearGradient colors={[T.red, T.violet, T.blue]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.ring}>
            <View style={styles.ringInner}>
              <Text style={styles.bpm}>{bpm}</Text>
              <Text style={styles.bpmLabel}>BPM</Text>
              <View style={styles.beats}>
                {[0, 1, 2, 3].map((i) => (
                  <View key={i} style={[styles.beatDot, i === beatInBar && { backgroundColor: '#fff', shadowColor: '#fff', shadowOpacity: 1, shadowRadius: 6 }]} />
                ))}
              </View>
            </View>
          </LinearGradient>
        </View>
      </View>

      <Glass style={[styles.panel, { marginBottom: insets.bottom + 10 }]} radius={30}>
        <View style={styles.inner}>
          <View style={styles.headRow}>
            <Text style={styles.title}>Disco</Text>
            <View style={styles.tempo}>
              <Pressable style={styles.tempoBtn} onPress={() => setBpm((b) => Math.max(90, b - 4))}>
                <Text style={styles.tempoText}>−</Text>
              </Pressable>
              <Pressable style={styles.tempoBtn} onPress={() => setBpm((b) => Math.min(160, b + 4))}>
                <Icon name="plus" size={18} color="#fff" />
              </Pressable>
            </View>
          </View>
          <View style={styles.pads}>
            {PADS.map((id) => {
              const def = findSiren(id)!;
              const on = active.includes(id);
              return (
                <View key={id} style={styles.padWrap}>
                  <Pressable
                    style={[styles.pad, on && { shadowColor: T.violet, shadowOpacity: 0.9, shadowRadius: 14 }]}
                    onPressIn={() => {
                      if (on) engine.stop(id);
                      else engine.trigger(def);
                      buzz('medium');
                    }}
                  >
                    {on && <LinearGradient colors={[T.violet, T.purple]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFill, { borderRadius: 16 }]} />}
                    <Glyph def={def} color={on ? '#fff' : T.violet} width={36} height={14} />
                    <Text style={styles.padText}>{def.name}</Text>
                  </Pressable>
                </View>
              );
            })}
          </View>
          <Pill label="Exit" icon="close" height={50} onPress={onExit} />
        </View>
      </Glass>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  ringGlow: { borderRadius: 120, shadowOpacity: 0.9, shadowRadius: 40, shadowOffset: { width: 0, height: 0 } },
  ring: { width: 220, height: 220, borderRadius: 110, padding: 5 },
  ringInner: { flex: 1, borderRadius: 110, backgroundColor: '#07070b', alignItems: 'center', justifyContent: 'center' },
  bpm: { color: '#fff', fontSize: 56, fontWeight: '800', letterSpacing: -1 },
  bpmLabel: { color: T.dim, fontSize: 13, fontWeight: '700', letterSpacing: 3, marginTop: -2 },
  beats: { flexDirection: 'row', gap: 8, marginTop: 14 },
  beatDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: 'rgba(255,255,255,0.22)' },
  panel: { marginHorizontal: 12 },
  inner: { padding: 16, gap: 12 },
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { color: '#fff', fontSize: 28, fontWeight: '800', letterSpacing: -0.4 },
  tempo: { flexDirection: 'row', gap: 8 },
  tempoBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' },
  tempoText: { color: '#fff', fontSize: 24, fontWeight: '500', marginTop: -2 },
  pads: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -4 },
  padWrap: { width: '33.33%', padding: 4 },
  pad: { height: 72, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.08)', padding: 10, justifyContent: 'space-between' },
  padText: { color: '#fff', fontSize: 13, fontWeight: '600' },
});
