/** Main screen: Apple-style layout with neon glow on whatever is playing. */
import * as DocumentPicker from 'expo-document-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActionSheetIOS, Alert, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { engine } from '../audio/engine';
import { DISPATCH_SIRENS, findSiren, REGULAR_SIRENS, type SirenDef } from '../audio/sirens';
import { Tile } from '../components/Tile';
import { Glass, GlowBackground, Icon, Pill, Slider } from '../components/ui';
import { buzz } from '../haptics';
import { useSettings } from '../settings';
import { shareFile, shareSiren } from '../share';
import {
  addCustomTone,
  applyOrder,
  customToneUri,
  deleteCustomTone,
  loadCustomTones,
  loadOrder,
  saveOrder,
  type CustomTone,
} from '../store';
import { ACCENT, T } from '../theme';
import { useAudioClock } from '../useAudioClock';

type Tab = 'regular' | 'dispatcher' | 'custom';

const TABS: { key: Tab; label: string }[] = [
  { key: 'regular', label: 'Sirens' },
  { key: 'dispatcher', label: 'Dispatch' },
  { key: 'custom', label: 'Mine' },
];

interface Props {
  onDisco: () => void;
  onEmergency: () => void;
  onSettings: () => void;
}

type Item = { id: string; name: string; isNew?: boolean; def?: SirenDef; tone?: CustomTone };

export function Board({ onDisco, onEmergency, onSettings }: Props) {
  const settings = useSettings();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [tab, setTab] = useState<Tab>('regular');
  const [active, setActive] = useState<string[]>([]);
  const [speed2x, setSpeed2x] = useState(false);
  const [volume, setVolume] = useState(0.9);
  const [orders, setOrders] = useState<Record<Tab, string[]>>({ regular: [], dispatcher: [], custom: [] });
  const [custom, setCustom] = useState<CustomTone[]>([]);

  useEffect(() => engine.subscribe(() => setActive(engine.activeIds())), []);
  useEffect(() => {
    (async () => {
      const [r, d, c, tones] = await Promise.all([loadOrder('regular'), loadOrder('dispatcher'), loadOrder('custom'), loadCustomTones()]);
      setOrders({ regular: r, dispatcher: d, custom: c });
      setCustom(tones);
    })();
  }, []);

  const cols = width > 700 ? 5 : 3;
  const tileW = (width - 26) / cols;
  const nameOf = (id: string) => findSiren(id)?.name ?? custom.find((c) => c.id === id)?.name ?? 'Custom';
  const accentOf = (it: Item) => (it.tone ? ACCENT.custom : ACCENT[it.def!.category]);

  const items: Item[] = useMemo(() => {
    if (tab === 'custom') return applyOrder(custom.map((t) => ({ id: t.id, name: t.name, tone: t })), orders.custom);
    const defs = tab === 'regular' ? REGULAR_SIRENS : DISPATCH_SIRENS;
    const visible = defs.filter((d) => !settings.hidden.includes(d.id));
    return applyOrder(visible.map((d) => ({ id: d.id, name: d.name, isNew: d.isNew, def: d })), orders[tab]);
  }, [tab, custom, orders, settings.hidden]);

  const trigger = useCallback((it: Item, fromHold = false) => {
    if (!fromHold && settings.tapPlaying === 'stop' && engine.isActive(it.id)) {
      engine.stop(it.id);
      buzz('light');
      return;
    }
    buzz('rigid');
    if (it.def) engine.trigger(it.def);
    else if (it.tone) engine.triggerCustom(it.id, customToneUri(it.tone)).catch(() => Alert.alert("Couldn't play that tone"));
  }, [settings.tapPlaying]);

  const move = (it: Item, dir: -1 | 1) => {
    const ids = items.map((x) => x.id);
    const i = ids.indexOf(it.id);
    const j = i + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    setOrders((o) => ({ ...o, [tab]: ids }));
    saveOrder(tab, ids);
  };

  const confirmDelete = (t: CustomTone) =>
    Alert.alert(`Delete "${t.name}"?`, 'This removes it from your phone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          engine.forgetCustom(t.id);
          await deleteCustomTone(t);
          setCustom(await loadCustomTones());
        },
      },
    ]);

  const openMenu = (it: Item) => {
    const options = ['Share', 'Move earlier', 'Move later', ...(it.tone ? ['Delete'] : []), 'Cancel'];
    ActionSheetIOS.showActionSheetWithOptions(
      { title: it.name, options, cancelButtonIndex: options.length - 1, destructiveButtonIndex: it.tone ? 3 : undefined, userInterfaceStyle: 'dark' },
      (i) => {
        if (i === 0) (it.def ? shareSiren(it.def) : shareFile(customToneUri(it.tone!), it.name)).catch(() => {});
        else if (i === 1) move(it, -1);
        else if (i === 2) move(it, 1);
        else if (i === 3 && it.tone) confirmDelete(it.tone);
      },
    );
  };

  const addCustom = async () => {
    const res = await DocumentPicker.getDocumentAsync({ type: ['audio/*', 'video/mp4'], copyToCacheDirectory: true });
    if (res.canceled || !res.assets?.[0]) return;
    const asset = res.assets[0];
    const suggested = asset.name.replace(/\.[^.]+$/, '');
    Alert.prompt(
      'Name this sound',
      undefined,
      async (name) => {
        const finalName = (name || suggested).trim().slice(0, 40) || 'Custom';
        try {
          const tone = await addCustomTone(asset.uri, asset.name, finalName);
          try {
            await engine.loadCustom(tone.id, customToneUri(tone));
          } catch {
            await deleteCustomTone(tone);
            Alert.alert("Couldn't read that file", 'Pick an audio file such as MP3, M4A or WAV.');
            return;
          }
          setCustom(await loadCustomTones());
          buzz('medium');
        } catch {
          Alert.alert("Couldn't save that file");
        }
      },
      'plain-text',
      suggested,
    );
  };

  const toggle2x = () => {
    const next = !speed2x;
    setSpeed2x(next);
    engine.setSpeed(next ? 2 : 1);
    buzz('medium');
  };


  const playing = active.length > 0;
  const subtitle = `${playing ? `${active.length} playing` : 'Ready'} · ${speed2x ? '2× on' : '2× off'}`;

  return (
    <View style={styles.root}>
      <GlowBackground intensity={playing ? 1 : 0.3} />

      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 12, paddingBottom: insets.bottom + 120 }} showsVerticalScrollIndicator={false}>
        <View style={styles.pad}>
          <View style={styles.header}>
            <View>
              <Text style={styles.title}>Tones</Text>
              <Text style={styles.subtitle}>{subtitle}</Text>
            </View>
            <View style={styles.headerBtns}>
              <RoundToggle icon="bolt" label="2×" on={speed2x} onPress={toggle2x} />
              <RoundToggle icon="gear" on={false} onPress={onSettings} />
            </View>
          </View>

          <NowPlaying
            names={active.map(nameOf)}
            volume={volume}
            onVolume={(v) => {
              setVolume(v);
              engine.setVolume(v);
            }}
            onStop={() => {
              engine.stopAll();
              buzz('heavy');
            }}
          />

          <View style={styles.seg}>
            {TABS.map((t) => (
              <Pressable
                key={t.key}
                style={[styles.segItem, tab === t.key && styles.segOn]}
                onPress={() => {
                  setTab(t.key);
                  buzz('light');
                }}
              >
                <Text style={[styles.segText, tab === t.key && { color: '#fff' }]}>{t.label}</Text>
              </Pressable>
            ))}
          </View>
        </View>

        <View style={styles.grid}>
          {tab === 'custom' && (
            <View style={{ width: tileW, padding: 5 }}>
              <Pressable style={styles.add} onPress={addCustom}>
                <Icon name="plus" size={26} color={T.blue} />
                <Text style={styles.addText}>Add sound</Text>
              </Pressable>
            </View>
          )}
          {items.map((it) => (
            <Tile
              key={it.id}
              name={it.name}
              def={it.def}
              isNew={it.isNew}
              active={active.includes(it.id)}
              accent={accentOf(it)}
              width={tileW}
              rapidMs={settings.rapidMs}
              onTrigger={() => trigger(it)}
              onRepeat={() => trigger(it, true)}
              onStop={() => engine.stop(it.id)}
              onMenu={() => openMenu(it)}
            />
          ))}
        </View>
        {tab === 'custom' && custom.length === 0 && <Text style={styles.empty}>Add your own sounds. They're saved on this phone and work offline.</Text>}
      </ScrollView>

      <Dock bottom={insets.bottom} onDisco={onDisco} onEmergency={onEmergency} />
    </View>
  );
}

function RoundToggle({ icon, label, on, onPress }: { icon: 'bolt' | 'gear'; label?: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.round, on && { shadowColor: T.purple, shadowOpacity: 0.8, shadowRadius: 12 }, pressed && { transform: [{ scale: 0.92 }] }]}>
      {on && <LinearGradient colors={[T.red, T.purple]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFill, { borderRadius: 22 }]} />}
      <View style={styles.roundContent}>
        <Icon name={icon} size={17} color={on ? '#fff' : T.dim2} />
        {label ? <Text style={[styles.roundLabel, { color: on ? '#fff' : T.dim2 }]}>{label}</Text> : null}
      </View>
    </Pressable>
  );
}

/** The "Now playing" card: names, a live wave, volume and stop. Glows when anything plays. */
function NowPlaying({ names, volume, onVolume, onStop }: { names: string[]; volume: number; onVolume: (v: number) => void; onStop: () => void }) {
  const playing = names.length > 0;
  return (
    <View style={[styles.now, playing && { shadowColor: T.red, shadowOpacity: 0.55, shadowRadius: 24, shadowOffset: { width: 0, height: 8 } }]}>
      {playing ? (
        <LinearGradient colors={['rgba(255,45,85,0.55)', 'rgba(94,92,230,0.45)', 'rgba(10,132,255,0.4)']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFill, { borderRadius: 24 }]} />
      ) : null}
      <View style={styles.nowTop}>
        <View style={{ flex: 1 }}>
          <Text style={styles.nowLabel}>{playing ? 'NOW PLAYING' : 'NOTHING PLAYING'}</Text>
          <Text numberOfLines={1} style={styles.nowTitle}>
            {playing ? names.join(' + ') : 'Tap a sound to start'}
          </Text>
        </View>
        <Pressable onPress={onStop} disabled={!playing} style={({ pressed }) => [styles.stopBtn, !playing && { opacity: 0.35 }, pressed && { transform: [{ scale: 0.9 }] }]}>
          <Icon name="stop" size={16} color="#000" />
        </Pressable>
      </View>
      <Wave active={playing} />
      <View style={styles.volRow}>
        <Icon name="speaker" size={18} color={T.dim2} />
        <Slider value={volume} onChange={onVolume} />
      </View>
    </View>
  );
}

function Wave({ active }: { active: boolean }) {
  const [phase, setPhase] = useState(0);
  const last = useRef(0);
  useAudioClock((t) => {
    if (t - last.current > 1 / 30) {
      last.current = t;
      setPhase(t * 4);
    }
  }, active);
  const w = 330;
  const h = 30;
  let d = '';
  for (let i = 0; i <= 60; i++) {
    const x = (i / 60) * w;
    const amp = active ? 9 + 3 * Math.sin(phase * 0.7) : 1.5;
    const y = h / 2 + amp * Math.sin((i / 60) * Math.PI * 6 - phase);
    d += `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)} `;
  }
  return (
    <Svg width="100%" height={h} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" style={{ marginVertical: 8 }}>
      <Path d={d} stroke={active ? '#fff' : 'rgba(255,255,255,0.25)'} strokeWidth={2.5} fill="none" strokeLinecap="round" />
    </Svg>
  );
}

/** Floating frosted dock: PA voice loop, Disco, Emergency. */
function Dock({ bottom, onDisco, onEmergency }: { bottom: number; onDisco: () => void; onEmergency: () => void }) {
  const [rec, setRec] = useState<'idle' | 'starting' | 'recording'>('idle');
  const [loopState, setLoopState] = useState(engine.voiceLoopState());
  const [secs, setSecs] = useState(0);
  const startedAt = useRef(0);
  const releasedEarly = useRef(false);

  useEffect(() => engine.subscribe(() => setLoopState(engine.voiceLoopState())), []);
  useEffect(() => {
    if (rec !== 'recording') return;
    const t = setInterval(() => setSecs(Math.floor((Date.now() - startedAt.current) / 1000)), 250);
    return () => clearInterval(t);
  }, [rec]);

  const finish = async () => {
    setRec('idle');
    const len = await engine.stopRecordingAndLoop();
    if (len > 0) buzz('heavy');
  };

  const onRecordIn = async () => {
    releasedEarly.current = false;
    setRec('starting');
    buzz('rigid');
    const ok = await engine.startRecording();
    if (!ok) {
      setRec('idle');
      Alert.alert('Microphone needed', 'Allow microphone access in Settings to record a voice loop.');
      return;
    }
    startedAt.current = Date.now();
    setSecs(0);
    if (releasedEarly.current) finish();
    else setRec('recording');
  };

  const onRecordOut = () => {
    if (rec === 'starting') releasedEarly.current = true;
    else if (rec === 'recording') finish();
  };

  const recording = rec === 'recording';
  const hasLoop = loopState !== 'none' && rec === 'idle';

  return (
    <Glass style={[styles.dock, { bottom: bottom + 8 }]}>
      <View style={styles.dockRow}>
        <Pill
          icon="mic"
          label={recording ? `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}` : hasLoop ? undefined : 'Hold'}
          grad={[T.red, '#ff6a3d']}
          glow={T.red}
          active={recording}
          onPressIn={onRecordIn}
          onPressOut={onRecordOut}
        />
        {hasLoop && (
          <>
            <Pill icon={loopState === 'playing' ? 'pause' : 'play'} onPress={() => engine.toggleVoiceLoop()} style={{ width: 48 }} />
            <Pill icon="trash" onPress={() => engine.discardVoiceLoop()} style={{ width: 48 }} />
          </>
        )}
        <Pill label="Disco" icon="sparkle" grad={[T.violet, T.purple]} glow={T.violet} style={{ flex: 1 }} onPress={onDisco} />
        <Pill label="Emergency" grad={[T.red, '#ff375f']} glow={T.red} style={{ flex: 1.3 }} onPress={onEmergency} />
      </View>
    </Glass>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: T.bg },
  pad: { paddingHorizontal: 16 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 14 },
  title: { color: T.text, fontSize: 34, fontWeight: '800', letterSpacing: -0.6 },
  subtitle: { color: T.dim, fontSize: 15, marginTop: 1 },
  headerBtns: { flexDirection: 'row', gap: 8, marginBottom: 4 },
  round: { height: 44, minWidth: 44, paddingHorizontal: 12, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.08)', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  roundContent: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  roundLabel: { fontSize: 14, fontWeight: '700' },
  now: { borderRadius: 24, padding: 16, backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.14)' },
  nowTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  nowLabel: { color: 'rgba(255,255,255,0.7)', fontSize: 12, fontWeight: '700', letterSpacing: 0.7 },
  nowTitle: { color: T.text, fontSize: 22, fontWeight: '700', marginTop: 3, letterSpacing: -0.3 },
  stopBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  volRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  seg: { flexDirection: 'row', backgroundColor: 'rgba(118,118,128,0.24)', borderRadius: 10, padding: 2, marginTop: 18, marginBottom: 8 },
  segItem: { flex: 1, alignItems: 'center', paddingVertical: 7, borderRadius: 8 },
  segOn: { backgroundColor: '#636366' },
  segText: { color: T.dim2, fontSize: 13, fontWeight: '600' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 8 },
  add: { height: 100, borderRadius: 18, borderWidth: 1.5, borderStyle: 'dashed', borderColor: 'rgba(10,132,255,0.6)', alignItems: 'center', justifyContent: 'center', gap: 4 },
  addText: { color: T.blue, fontWeight: '600', fontSize: 13 },
  empty: { color: T.dim, textAlign: 'center', marginTop: 16, paddingHorizontal: 40, fontSize: 14 },
  dock: { position: 'absolute', left: 12, right: 12, padding: 10 },
  dockRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
});
