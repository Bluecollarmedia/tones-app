/**
 * Voice recording: hold the big button to record, let go to finish.
 * The recording loops right away; save it to Custom Tones as a sound button.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { engine } from '../audio/engine';
import { Btn, Eyebrow, fmtTime, Icon } from '../components/ui';
import { buzz } from '../haptics';
import { addRecordedTone } from '../store';
import { INSET, R, T } from '../theme';

const BARS = 44;

type Phase = 'idle' | 'starting' | 'recording';

export function RecordScreen({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const insets = useSafeAreaInsets();
  const [phase, setPhase] = useState<Phase>('idle');
  const [loopState, setLoopState] = useState(engine.voiceLoopState());
  const [secs, setSecs] = useState(0);
  const [live, setLive] = useState<number[]>([]);
  const [saved, setSaved] = useState(false);
  const startedAt = useRef(0);
  const releasedEarly = useRef(false);

  useEffect(() => engine.subscribe(() => setLoopState(engine.voiceLoopState())), []);

  // Live meter + timer while recording.
  useEffect(() => {
    if (phase !== 'recording') return;
    const t = setInterval(() => {
      setSecs((Date.now() - startedAt.current) / 1000);
      setLive((l) => [...l.slice(-(BARS - 1)), engine.recordLevel]);
    }, 70);
    return () => clearInterval(t);
  }, [phase]);

  const hasTake = loopState !== 'none' && phase === 'idle';
  const takeBars = useMemo(() => {
    if (!hasTake) return null;
    const rec = engine.voiceLoopSamples();
    if (!rec) return null;
    const { samples } = rec;
    const per = Math.max(1, Math.floor(samples.length / BARS));
    const out: number[] = [];
    let max = 0.0001;
    for (let b = 0; b < BARS; b++) {
      let p = 0;
      for (let i = b * per; i < Math.min(samples.length, (b + 1) * per); i++) p = Math.max(p, Math.abs(samples[i]));
      out.push(p);
      max = Math.max(max, p);
    }
    return out.map((p) => p / max);
  }, [hasTake]);

  const finish = async () => {
    setPhase('idle');
    const len = await engine.stopRecordingAndLoop();
    if (len > 0) {
      setSecs(len);
      buzz('heavy');
    } else setSecs(0);
  };

  const onIn = async () => {
    releasedEarly.current = false;
    setSaved(false);
    setPhase('starting');
    buzz('rigid');
    const ok = await engine.startRecording();
    if (!ok) {
      setPhase('idle');
      Alert.alert('Microphone needed', 'Tones uses the microphone only while you hold this button. Allow it in the iPhone Settings app. Recordings stay on this phone.');
      return;
    }
    startedAt.current = Date.now();
    setSecs(0);
    setLive([]);
    if (releasedEarly.current) finish();
    else setPhase('recording');
  };

  const onOut = () => {
    if (phase === 'starting') releasedEarly.current = true;
    else if (phase === 'recording') finish();
  };

  const save = () => {
    const rec = engine.voiceLoopSamples();
    if (!rec) return;
    Alert.prompt(
      'Name this sound',
      undefined,
      async (name) => {
        try {
          await addRecordedTone(rec.samples, rec.sampleRate, (name || 'Voice clip').trim().slice(0, 40) || 'Voice clip');
          setSaved(true);
          buzz('medium');
          onSaved();
        } catch {
          Alert.alert("Couldn't save the recording");
        }
      },
      'plain-text',
      'Voice clip',
    );
  };

  const recording = phase === 'recording';
  const bars = recording ? live : (takeBars ?? []);
  const status = recording ? 'RECORDING' : hasTake ? (loopState === 'playing' ? 'LOOPING' : 'PAUSED') : 'READY';
  const statusColor = recording || loopState === 'playing' ? T.red : T.muted;

  return (
    <View style={[styles.root, { paddingTop: insets.top + 10, paddingBottom: insets.bottom + 16 }]}>
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>Voice recording</Text>
          <Eyebrow style={{ marginTop: 2 }}>CAPTURE A SOUND</Eyebrow>
        </View>
        <Pressable onPress={onClose} hitSlop={10} style={styles.close}>
          <Icon name="close" size={16} color={T.muted} />
        </Pressable>
      </View>

      <View style={styles.meter}>
        <View style={styles.bars}>
          {Array.from({ length: BARS }, (_, i) => {
            const v = bars[i - (BARS - bars.length)] ?? 0;
            const on = i >= BARS - bars.length;
            return <View key={i} style={[styles.bar, { height: 4 + v * 56, backgroundColor: on ? (recording || hasTake ? T.red : '#2A3446') : '#1D2532' }]} />;
          })}
        </View>
        <Text style={styles.time}>{fmtTime(secs)}</Text>
        <Eyebrow color={statusColor}>{status}</Eyebrow>
      </View>

      <View style={styles.recWrap}>
        <Pressable onPressIn={onIn} onPressOut={onOut} style={({ pressed }) => [styles.recBtn, (pressed || recording) && styles.recBtnOn]}>
          <Icon name={recording ? 'stop' : 'record'} size={recording ? 24 : 30} color="#fff" />
        </Pressable>
        <Text style={styles.recHint}>{recording ? 'Release to finish' : hasTake ? 'Hold to record again' : 'Hold to record'}</Text>
      </View>

      <View style={styles.actions}>
        <Btn
          icon={loopState === 'playing' ? 'pause' : 'loop'}
          label={loopState === 'playing' ? 'Pause loop' : 'Loop playback'}
          disabled={!hasTake}
          onPress={() => engine.toggleVoiceLoop()}
        />
        <Btn
          icon={saved ? 'check' : 'plus'}
          label={saved ? 'Saved to Custom Tones' : 'Save to Custom Tones'}
          color={hasTake && !saved ? T.violet : T.elevated}
          disabled={!hasTake || saved}
          onPress={save}
        />
        <Btn
          icon="trash"
          label="Delete recording"
          textColor={T.muted}
          disabled={!hasTake}
          onPress={() => {
            engine.discardVoiceLoop();
            setSecs(0);
            setSaved(false);
          }}
        />
      </View>
      <Text style={styles.privacy}>Recordings stay on this phone unless you share them.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: T.bg, paddingHorizontal: INSET },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 26 },
  title: { color: T.text, fontSize: 30, fontWeight: '700', letterSpacing: -0.5 },
  close: { width: 36, height: 36, borderRadius: 18, backgroundColor: T.elevated, borderWidth: 1, borderColor: T.border, alignItems: 'center', justifyContent: 'center' },
  meter: { backgroundColor: T.surface, borderRadius: R.player, borderWidth: 1, borderColor: T.border, paddingVertical: 28, alignItems: 'center' },
  bars: { flexDirection: 'row', alignItems: 'center', height: 64, gap: 3 },
  bar: { width: 3, borderRadius: 1.5 },
  time: { color: T.text, fontSize: 34, fontWeight: '700', marginTop: 16, marginBottom: 4, fontVariant: ['tabular-nums'] },
  recWrap: { alignItems: 'center', marginVertical: 26 },
  recBtn: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: T.red,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 4,
    borderColor: 'rgba(255,59,82,0.25)',
  },
  recBtnOn: { transform: [{ scale: 1.08 }], shadowColor: T.red, shadowOpacity: 0.6, shadowRadius: 20, shadowOffset: { width: 0, height: 0 } },
  recHint: { color: T.muted, fontSize: 13, marginTop: 12, fontWeight: '500' },
  actions: { gap: 10 },
  privacy: { color: T.muted, fontSize: 12, textAlign: 'center', marginTop: 'auto' },
});
