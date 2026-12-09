/**
 * Disco mode: a generated disco beat with a siren hook. The screen changes
 * color and flashes on every beat, the flashlight blips, the phone thumps on
 * the kick, and you can drop sirens on top of the beat.
 */
import { useKeepAwake } from 'expo-keep-awake';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StatusBar, StyleSheet, Text, View } from 'react-native';
import { engine } from '../audio/engine';
import { findSiren } from '../audio/sirens';
import { renderDiscoLoop } from '../audio/synth';
import { Torch } from '../components/Torch';
import { buzz } from '../haptics';
import { useAudioClock } from '../useAudioClock';

const COLORS = ['#ff2e88', '#ffcc00', '#00e5ff', '#7c4dff', '#00ff85', '#ff6d00', '#ff00e6', '#3dff00'];
const PADS = ['wail', 'yelp', 'airhorn', 'whoop', 'hyper-yelp', 'chirp'];

export function DiscoMode({ onExit }: { onExit: () => void }) {
  useKeepAwake();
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
    // Flash is bright on the beat and decays over ~40% of the beat.
    const f = Math.max(0, 1 - since / (beatLen * 0.4));
    setBeatIdx((p) => (p === idx ? p : idx));
    setFlash((p) => (Math.abs(p - f) < 0.04 ? p : f));
  });

  const color = COLORS[beatIdx % COLORS.length];
  const ballScale = 1 + flash * 0.25;

  return (
    <View style={[styles.root, { backgroundColor: color }]}>
      <StatusBar hidden />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: '#fff', opacity: flash * 0.55 }]} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: '#000', opacity: 0.35 * (1 - flash) }]} />
      <Torch on={flash > 0.7} />

      <View style={styles.top}>
        <Text style={styles.title}>DISCO</Text>
        <View style={styles.bpmRow}>
          <Pressable style={styles.bpmBtn} onPress={() => setBpm((b) => Math.max(90, b - 4))}>
            <Text style={styles.bpmBtnText}>−</Text>
          </Pressable>
          <Text style={styles.bpm}>{bpm} BPM</Text>
          <Pressable style={styles.bpmBtn} onPress={() => setBpm((b) => Math.min(160, b + 4))}>
            <Text style={styles.bpmBtnText}>+</Text>
          </Pressable>
        </View>
      </View>

      <Text style={[styles.ball, { transform: [{ scale: ballScale }, { rotate: `${beatIdx * 45}deg` }] }]}>🪩</Text>

      <View style={styles.pads}>
        {PADS.map((id) => {
          const def = findSiren(id)!;
          const on = active.includes(id);
          return (
            <Pressable
              key={id}
              style={[styles.pad, on && styles.padOn]}
              onPressIn={() => {
                if (on) engine.stop(id);
                else engine.trigger(def);
                buzz('medium');
              }}
            >
              <Text style={styles.padIcon}>{def.icon}</Text>
              <Text style={styles.padText}>{def.name}</Text>
            </Pressable>
          );
        })}
      </View>

      <Pressable style={styles.exit} onPress={onExit}>
        <Text style={styles.exitText}>✕ Exit disco</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'space-between', paddingVertical: 60 },
  top: { alignItems: 'center' },
  title: { color: '#fff', fontSize: 46, fontWeight: '900', letterSpacing: 8, textShadowColor: 'rgba(0,0,0,0.5)', textShadowRadius: 10 },
  bpmRow: { flexDirection: 'row', alignItems: 'center', marginTop: 10 },
  bpm: { color: '#fff', fontSize: 18, fontWeight: '800', marginHorizontal: 14, minWidth: 90, textAlign: 'center' },
  bpmBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(0,0,0,0.35)', alignItems: 'center', justifyContent: 'center' },
  bpmBtnText: { color: '#fff', fontSize: 26, fontWeight: '900' },
  ball: { fontSize: 130 },
  pads: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', paddingHorizontal: 12 },
  pad: { width: 104, margin: 6, paddingVertical: 12, borderRadius: 16, backgroundColor: 'rgba(0,0,0,0.4)', alignItems: 'center', borderWidth: 2, borderColor: 'transparent' },
  padOn: { borderColor: '#fff', backgroundColor: 'rgba(0,0,0,0.65)' },
  padIcon: { fontSize: 24 },
  padText: { color: '#fff', fontWeight: '800', fontSize: 12, marginTop: 2 },
  exit: { backgroundColor: 'rgba(0,0,0,0.5)', borderRadius: 30, paddingVertical: 12, paddingHorizontal: 28 },
  exitText: { color: '#fff', fontWeight: '800', fontSize: 16 },
});
