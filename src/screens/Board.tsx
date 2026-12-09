/** The main siren board: tabs, tile grid, controls, and the bottom dock. */
import Slider from '@react-native-community/slider';
import * as DocumentPicker from 'expo-document-picker';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActionSheetIOS, Alert, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { engine } from '../audio/engine';
import { DISPATCH_SIRENS, REGULAR_SIRENS, type SirenDef } from '../audio/sirens';
import { Tile } from '../components/Tile';
import { buzz, hapticsEnabled, setHapticsEnabled } from '../haptics';
import { shareFile, shareSiren } from '../share';
import {
  addCustomTone,
  applyOrder,
  customToneUri,
  deleteCustomTone,
  loadCustomTones,
  loadOrder,
  saveHapticsOn,
  saveOrder,
  type CustomTone,
} from '../store';
import { C } from '../theme';

type Tab = 'regular' | 'dispatcher' | 'custom';

const TABS: { key: Tab; label: string; accent: string }[] = [
  { key: 'regular', label: 'Sirens', accent: C.red },
  { key: 'dispatcher', label: 'Dispatch', accent: C.amber },
  { key: 'custom', label: 'Custom', accent: C.blue },
];

interface Props {
  onDisco: () => void;
  onEmergency: () => void;
}

export function Board({ onDisco, onEmergency }: Props) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [tab, setTab] = useState<Tab>('regular');
  const [active, setActive] = useState<string[]>([]);
  const [speed2x, setSpeed2x] = useState(false);
  const [volume, setVolume] = useState(0.9);
  const [haptics, setHaptics] = useState(hapticsEnabled());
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

  const accent = TABS.find((t) => t.key === tab)!.accent;
  const cols = width > 700 ? 5 : 3;
  const tileW = (width - 20) / cols;

  type Item = { id: string; name: string; icon: string; isNew?: boolean; def?: SirenDef; tone?: CustomTone };
  const items: Item[] = useMemo(() => {
    if (tab === 'custom') {
      const list = custom.map((t) => ({ id: t.id, name: t.name, icon: '🎵', tone: t }));
      return applyOrder(list, orders.custom);
    }
    const defs = tab === 'regular' ? REGULAR_SIRENS : DISPATCH_SIRENS;
    return applyOrder(
      defs.map((d) => ({ id: d.id, name: d.name, icon: d.icon, isNew: d.isNew, def: d })),
      orders[tab],
    );
  }, [tab, custom, orders]);

  const trigger = useCallback((it: Item) => {
    buzz('rigid');
    if (it.def) engine.trigger(it.def);
    else if (it.tone) engine.triggerCustom(it.id, customToneUri(it.tone)).catch(() => Alert.alert("Couldn't play that tone"));
  }, []);

  const move = (it: Item, dir: -1 | 1) => {
    const ids = items.map((x) => x.id);
    const i = ids.indexOf(it.id);
    const j = i + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    setOrders((o) => ({ ...o, [tab]: ids }));
    saveOrder(tab, ids);
  };

  const openMenu = (it: Item) => {
    const options = ['Share', 'Move earlier', 'Move later', ...(it.tone ? ['Delete'] : []), 'Cancel'];
    ActionSheetIOS.showActionSheetWithOptions(
      { title: it.name, options, cancelButtonIndex: options.length - 1, destructiveButtonIndex: it.tone ? 3 : undefined },
      (i) => {
        if (i === 0) {
          const p = it.def ? shareSiren(it.def) : shareFile(customToneUri(it.tone!), it.name);
          p.catch(() => {});
        } else if (i === 1) move(it, -1);
        else if (i === 2) move(it, 1);
        else if (i === 3 && it.tone) confirmDelete(it.tone);
      },
    );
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

  const addCustom = async () => {
    const res = await DocumentPicker.getDocumentAsync({ type: ['audio/*', 'video/mp4'], copyToCacheDirectory: true });
    if (res.canceled || !res.assets?.[0]) return;
    const asset = res.assets[0];
    const suggested = asset.name.replace(/\.[^.]+$/, '');
    Alert.prompt(
      'Name this siren',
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

  const toggleHaptics = () => {
    const next = !haptics;
    setHaptics(next);
    setHapticsEnabled(next);
    saveHapticsOn(next);
    if (next) buzz('heavy');
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top + 6 }]}>
      <Text style={styles.brand}>
        <Text style={{ color: C.red }}>●</Text> TONES <Text style={{ color: C.blue }}>●</Text>
      </Text>

      <View style={styles.controls}>
        <Pressable style={[styles.chip, speed2x && { backgroundColor: C.amber }]} onPress={toggle2x}>
          <Text style={[styles.chipText, speed2x && { color: '#000' }]}>2X</Text>
        </Pressable>
        <Pressable style={[styles.chip, haptics && { backgroundColor: C.green }]} onPress={toggleHaptics}>
          <Text style={[styles.chipText, haptics && { color: '#000' }]}>📳</Text>
        </Pressable>
        <Slider
          style={styles.slider}
          minimumValue={0}
          maximumValue={1}
          value={volume}
          onValueChange={(v) => {
            setVolume(v);
            engine.setVolume(v);
          }}
          minimumTrackTintColor={accent}
          maximumTrackTintColor={C.tileBorder}
          thumbTintColor="#fff"
        />
        <Pressable
          style={[styles.stop, active.length > 0 && { backgroundColor: C.red }]}
          onPress={() => {
            engine.stopAll();
            buzz('heavy');
          }}
        >
          <Text style={styles.stopText}>STOP</Text>
        </Pressable>
      </View>

      <View style={styles.tabs}>
        {TABS.map((t) => (
          <Pressable
            key={t.key}
            style={[styles.tab, tab === t.key && { borderBottomColor: t.accent }]}
            onPress={() => {
              setTab(t.key);
              buzz('light');
            }}
          >
            <Text style={[styles.tabText, tab === t.key && { color: C.text }]}>{t.label}</Text>
          </Pressable>
        ))}
      </View>

      <ScrollView contentContainerStyle={styles.grid}>
        {tab === 'custom' && (
          <Pressable style={[styles.add, { width: tileW - 10 }]} onPress={addCustom}>
            <Text style={styles.addPlus}>＋</Text>
            <Text style={styles.addText}>Add custom siren</Text>
          </Pressable>
        )}
        {items.map((it) => (
          <Tile
            key={it.id}
            name={it.name}
            icon={it.icon}
            isNew={it.isNew}
            active={active.includes(it.id)}
            accent={accent}
            width={tileW}
            onTrigger={() => trigger(it)}
            onStop={() => engine.stop(it.id)}
            onMenu={() => openMenu(it)}
          />
        ))}
        {tab === 'custom' && custom.length === 0 && (
          <Text style={styles.empty}>Add your own siren sounds. They're stored on this phone and work offline.</Text>
        )}
      </ScrollView>

      <Dock bottom={insets.bottom} onDisco={onDisco} onEmergency={onEmergency} />
    </View>
  );
}

/** Bottom dock: dispatch voice loop, Disco, Emergency. */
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
      Alert.alert('Microphone needed', 'Allow microphone access in Settings to record a dispatch loop.');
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

  const recLabel =
    rec === 'recording' ? `● Recording ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}` : loopState === 'none' ? '🎙️ Hold to record' : '🎙️ Re-record';

  return (
    <View style={[styles.dock, { paddingBottom: bottom + 8 }]}>
      <View style={styles.dockRow}>
        <Pressable style={[styles.dockBtn, styles.recBtn, rec === 'recording' && { backgroundColor: C.red }]} onPressIn={onRecordIn} onPressOut={onRecordOut}>
          <Text style={styles.dockText}>{recLabel}</Text>
        </Pressable>
        {loopState !== 'none' && rec === 'idle' && (
          <>
            <Pressable style={styles.smallBtn} onPress={() => engine.toggleVoiceLoop()}>
              <Text style={styles.dockText}>{loopState === 'playing' ? '⏸' : '▶️'}</Text>
            </Pressable>
            <Pressable style={styles.smallBtn} onPress={() => engine.discardVoiceLoop()}>
              <Text style={styles.dockText}>🗑</Text>
            </Pressable>
          </>
        )}
      </View>
      <View style={styles.dockRow}>
        <Pressable style={[styles.dockBtn, styles.mode, { backgroundColor: '#5b21b6' }]} onPress={onDisco}>
          <Text style={styles.modeText}>🪩 DISCO</Text>
        </Pressable>
        <Pressable style={[styles.dockBtn, styles.mode, { backgroundColor: '#b3001b' }]} onPress={onEmergency}>
          <Text style={styles.modeText}>🚨 EMERGENCY</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  brand: { color: C.text, fontSize: 26, fontWeight: '900', letterSpacing: 6, textAlign: 'center', marginBottom: 8 },
  controls: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 8 },
  chip: { backgroundColor: C.tile, borderRadius: 12, paddingHorizontal: 12, height: 40, justifyContent: 'center', borderWidth: 1, borderColor: C.tileBorder },
  chipText: { color: C.text, fontWeight: '900', fontSize: 15 },
  slider: { flex: 1, height: 40 },
  stop: { backgroundColor: C.tile, borderRadius: 12, paddingHorizontal: 16, height: 40, justifyContent: 'center', borderWidth: 1, borderColor: C.red },
  stopText: { color: '#fff', fontWeight: '900', letterSpacing: 1 },
  tabs: { flexDirection: 'row', marginTop: 10, borderBottomWidth: 1, borderBottomColor: C.tileBorder },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 12, borderBottomWidth: 3, borderBottomColor: 'transparent' },
  tabText: { color: C.dim, fontWeight: '800', fontSize: 15 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', padding: 5, paddingBottom: 20 },
  add: { aspectRatio: 1, margin: 5, borderRadius: 18, borderWidth: 2, borderStyle: 'dashed', borderColor: C.blue, alignItems: 'center', justifyContent: 'center' },
  addPlus: { color: C.blue, fontSize: 34, fontWeight: '300' },
  addText: { color: C.blue, fontWeight: '700', fontSize: 12, textAlign: 'center' },
  empty: { color: C.dim, textAlign: 'center', width: '100%', marginTop: 20, paddingHorizontal: 30 },
  dock: { backgroundColor: C.panel, borderTopWidth: 1, borderTopColor: C.tileBorder, paddingTop: 8, paddingHorizontal: 10, gap: 8 },
  dockRow: { flexDirection: 'row', gap: 8 },
  dockBtn: { flex: 1, height: 50, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  recBtn: { backgroundColor: C.tile, borderWidth: 1, borderColor: C.tileBorder },
  smallBtn: { width: 54, height: 50, borderRadius: 14, backgroundColor: C.tile, alignItems: 'center', justifyContent: 'center' },
  dockText: { color: C.text, fontWeight: '800', fontSize: 15 },
  mode: { height: 56 },
  modeText: { color: '#fff', fontWeight: '900', fontSize: 17, letterSpacing: 1 },
});
