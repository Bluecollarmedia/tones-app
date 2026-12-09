/** The main board, styled as a siren control head. */
import * as DocumentPicker from 'expo-document-picker';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActionSheetIOS, Alert, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { engine } from '../audio/engine';
import { DISPATCH_SIRENS, findSiren, REGULAR_SIRENS, type SirenDef } from '../audio/sirens';
import { Hazard, Key, Lcd, Led, LevelBar, MONO, PanelLabel, Screws } from '../components/hw';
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
import { HW } from '../theme';

type Tab = 'regular' | 'dispatcher' | 'custom';

const TABS: { key: Tab; label: string; section: string; led: string }[] = [
  { key: 'regular', label: 'Siren', section: 'SIREN TONES', led: HW.red },
  { key: 'dispatcher', label: 'Dispatch', section: 'DISPATCH TONES', led: HW.amber },
  { key: 'custom', label: 'Custom', section: 'CUSTOM TONES', led: HW.blue },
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

  const led = TABS.find((t) => t.key === tab)!.led;
  const cols = width > 700 ? 5 : 3;
  const tileW = (width - 28) / cols;
  const [loopState, setLoopState] = useState(engine.voiceLoopState());
  useEffect(() => engine.subscribe(() => setLoopState(engine.voiceLoopState())), []);
  const nameOf = (id: string) => findSiren(id)?.name ?? custom.find((c) => c.id === id)?.name ?? 'CUSTOM';

  type Item = { id: string; name: string; isNew?: boolean; def?: SirenDef; tone?: CustomTone };
  const items: Item[] = useMemo(() => {
    if (tab === 'custom') {
      const list = custom.map((t) => ({ id: t.id, name: t.name, tone: t }));
      return applyOrder(list, orders.custom);
    }
    const defs = tab === 'regular' ? REGULAR_SIRENS : DISPATCH_SIRENS;
    return applyOrder(
      defs.map((d) => ({ id: d.id, name: d.name, isNew: d.isNew, def: d })),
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

  const tabInfo = TABS.find((t) => t.key === tab)!;
  const lcdMain = active.length ? active.map((id) => nameOf(id).toUpperCase()).join(' + ') : 'STANDBY';
  const lcdSub = `SPD ${speed2x ? '2X' : '1X'}  VOL ${String(Math.round(volume * 100)).padStart(3, ' ')}%  HAPTIC ${haptics ? 'ON ' : 'OFF'}${loopState === 'playing' ? '  PA LOOP' : ''}`;

  return (
    <View style={[styles.root, { paddingTop: insets.top + 4 }]}>
      <View style={styles.head}>
        <Screws />
        <View style={styles.brandRow}>
          <View>
            <Text style={styles.brand}>TONES</Text>
            <Text style={styles.model}>SC-3 SIREN CONTROL</Text>
          </View>
          <View style={styles.pwr}>
            <Led on color={HW.green} size={6} />
            <Text style={styles.pwrText}>PWR</Text>
          </View>
        </View>

        <Lcd lines={[lcdMain, lcdSub]} />

        <View style={styles.controls}>
          <Key label="2X" led={HW.amber} lit={speed2x} height={44} style={styles.ctrlKey} onPress={toggle2x} />
          <Key label="Haptic" led={HW.green} lit={haptics} height={44} size={10} style={styles.ctrlKey} onPress={toggleHaptics} />
          <View style={styles.vol}>
            <Text style={styles.volLabel}>VOL</Text>
            <LevelBar
              value={volume}
              onChange={(v) => {
                setVolume(v);
                engine.setVolume(v);
              }}
            />
          </View>
        </View>

        <View style={styles.banks}>
          {TABS.map((t) => (
            <Key
              key={t.key}
              label={t.label}
              led={t.led}
              lit={tab === t.key}
              height={40}
              size={10}
              fit
              style={{ flex: 1 }}
              onPress={() => {
                setTab(t.key);
                buzz('light');
              }}
            />
          ))}
          <Key
            label="All off"
            danger
            height={40}
            size={10}
            fit
            style={{ flex: 1 }}
            onPress={() => {
              engine.stopAll();
              buzz('heavy');
            }}
          />
        </View>
      </View>

      <View style={styles.sectionPad}>
        <PanelLabel text={tabInfo.section} right={tab === 'custom' ? 'STORED ON PHONE' : 'TAP START · HOLD RAPID'} />
      </View>

      <ScrollView contentContainerStyle={styles.grid}>
        {tab === 'custom' && (
          <View style={{ width: tileW, padding: 4 }}>
            <Key label="+ Add tone" led={HW.blue} height={70} onPress={addCustom} />
          </View>
        )}
        {items.map((it) => (
          <Tile
            key={it.id}
            name={it.name}
            isNew={it.isNew}
            active={active.includes(it.id)}
            led={led}
            width={tileW}
            onTrigger={() => trigger(it)}
            onStop={() => engine.stop(it.id)}
            onMenu={() => openMenu(it)}
          />
        ))}
        {tab === 'custom' && custom.length === 0 && (
          <Text style={styles.empty}>NO CUSTOM TONES. ADD AN AUDIO FILE; IT STAYS ON THIS PHONE AND WORKS OFFLINE.</Text>
        )}
      </ScrollView>

      <Dock bottom={insets.bottom} loopState={loopState} onDisco={onDisco} onEmergency={onEmergency} />
    </View>
  );
}

/** Bottom panel: PA voice loop and the two full-screen modes. */
function Dock({ bottom, loopState, onDisco, onEmergency }: { bottom: number; loopState: 'none' | 'playing' | 'paused'; onDisco: () => void; onEmergency: () => void }) {
  const [rec, setRec] = useState<'idle' | 'starting' | 'recording'>('idle');
  const [secs, setSecs] = useState(0);
  const startedAt = useRef(0);
  const releasedEarly = useRef(false);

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
      Alert.alert('Microphone needed', 'Allow microphone access in Settings to record a PA loop.');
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

  const recSub = rec === 'recording' ? `rec ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}` : 'hold to record';

  return (
    <View style={[styles.dock, { paddingBottom: bottom + 8 }]}>
      <View style={styles.dockRow}>
        <View style={{ flex: 1.4 }}>
          <Text style={styles.dockLabel}>PA</Text>
          <View style={styles.row}>
            <Key label="PA Rec" sub={recSub} led={HW.red} lit={rec === 'recording'} height={52} size={12} style={{ flex: 1.3 }} onPressIn={onRecordIn} onPressOut={onRecordOut} />
            <Key
              label={loopState === 'paused' ? 'Play' : 'Loop'}
              led={HW.green}
              lit={loopState === 'playing'}
              height={52}
              size={11}
              style={{ flex: 1 }}
              onPress={() => engine.toggleVoiceLoop()}
            />
            <Key label="Clr" height={52} size={11} style={{ flex: 0.8 }} onPress={() => engine.discardVoiceLoop()} />
          </View>
        </View>
      </View>
      <Text style={styles.dockLabel}>MODES</Text>
      <View style={styles.row}>
        <Key label="Disco" sub="strobe + beat" led={HW.magenta} height={58} size={14} style={{ flex: 1 }} onPress={onDisco} />
        <Hazard style={{ flex: 1.2 }}>
          <Key label="Emergency" sub="code 3" danger height={50} size={14} onPress={onEmergency} />
        </Hazard>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#050506' },
  head: { backgroundColor: HW.panel, marginHorizontal: 8, borderRadius: 14, padding: 14, paddingTop: 12, borderWidth: 1, borderColor: HW.panelEdge },
  brandRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, paddingHorizontal: 10 },
  brand: { color: '#e6e8ee', fontSize: 22, fontWeight: '900', letterSpacing: 7 },
  model: { color: HW.dim, fontFamily: MONO, fontSize: 8.5, letterSpacing: 2, marginTop: 1 },
  pwr: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  pwrText: { color: HW.stencil, fontFamily: MONO, fontSize: 9, letterSpacing: 2 },
  controls: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 },
  ctrlKey: { width: 66 },
  vol: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
  volLabel: { color: HW.stencil, fontFamily: MONO, fontSize: 9, letterSpacing: 1.5 },
  banks: { flexDirection: 'row', gap: 5, marginTop: 8 },
  sectionPad: { paddingHorizontal: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 10, paddingBottom: 16 },
  empty: { color: HW.dim, fontFamily: MONO, fontSize: 10, letterSpacing: 1, textAlign: 'center', width: '100%', marginTop: 18, paddingHorizontal: 30, lineHeight: 16 },
  dock: { backgroundColor: HW.panel, borderTopWidth: 1, borderTopColor: HW.panelEdge, paddingTop: 4, paddingHorizontal: 10 },
  dockRow: { flexDirection: 'row' },
  dockLabel: { color: HW.stencil, fontFamily: MONO, fontSize: 9, letterSpacing: 2.5, marginTop: 6, marginBottom: 4, marginLeft: 4 },
  row: { flexDirection: 'row', gap: 6, alignItems: 'center' },
});
