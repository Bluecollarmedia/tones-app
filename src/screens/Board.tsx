/** Main screen: header, Now Playing, library tabs, sound grid, and the dock. */
import * as DocumentPicker from 'expo-document-picker';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActionSheetIOS, Alert, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { engine } from '../audio/engine';
import { DISPATCH_SIRENS, findSiren, REGULAR_SIRENS, type SirenDef } from '../audio/sirens';
import { Tile } from '../components/Tile';
import { Eyebrow, fmtTime, Icon, RoundBtn, Slider, type IconName } from '../components/ui';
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
  subscribeLibrary,
  updateCustomTone,
  type CustomTone,
} from '../store';
import { ACCENT, INSET, R, T } from '../theme';
import { useAudioClock } from '../useAudioClock';

type Tab = 'regular' | 'dispatcher' | 'custom';

const TABS: { key: Tab; label: string; heading: string }[] = [
  { key: 'regular', label: 'Sirens', heading: 'All sirens' },
  { key: 'dispatcher', label: 'Dispatch', heading: 'All dispatch tones' },
  { key: 'custom', label: 'Custom Tones', heading: 'All custom tones' },
];

const GAP = 9;
let savedVolume = 0.9; // survives the board re-mounting

interface Props {
  onDisco: () => void;
  onEmergency: () => void;
  onSettings: () => void;
  onRecord: () => void;
}

type Item = { id: string; name: string; isNew?: boolean; def?: SirenDef; tone?: CustomTone };

export function Board({ onDisco, onEmergency, onSettings, onRecord }: Props) {
  const settings = useSettings();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [tab, setTab] = useState<Tab>('regular');
  const [active, setActive] = useState<string[]>([]);
  const [loopState, setLoopState] = useState(engine.voiceLoopState());
  const [speed2x, setSpeed2x] = useState(engine.getSpeed() === 2);
  const [volume, setVolume] = useState(savedVolume);
  const [orders, setOrders] = useState<Record<Tab, string[]>>({ regular: [], dispatcher: [], custom: [] });
  const [custom, setCustom] = useState<CustomTone[]>([]);

  useEffect(
    () =>
      engine.subscribe(() => {
        setActive(engine.activeIds());
        setLoopState(engine.voiceLoopState());
      }),
    [],
  );
  useEffect(() => {
    const load = async () => {
      const [r, d, c, tones] = await Promise.all([loadOrder('regular'), loadOrder('dispatcher'), loadOrder('custom'), loadCustomTones()]);
      setOrders({ regular: r, dispatcher: d, custom: c });
      setCustom(tones);
    };
    load();
    return subscribeLibrary(load);
  }, []);

  const cols = width > 700 ? 5 : 3;
  const tileW = Math.floor((Math.min(width, 900) - INSET * 2 - GAP * (cols - 1)) / cols);
  const nameOf = (id: string) => findSiren(id)?.name ?? custom.find((c) => c.id === id)?.name ?? 'Custom';
  const accentOf = (it: Item) => (it.tone ? ACCENT.custom : ACCENT[it.def!.category]);

  const items: Item[] = useMemo(() => {
    if (tab === 'custom') return applyOrder(custom.map((t) => ({ id: t.id, name: t.name, tone: t })), orders.custom);
    const defs = tab === 'regular' ? REGULAR_SIRENS : DISPATCH_SIRENS;
    const visible = defs.filter((d) => !settings.hidden.includes(d.id));
    return applyOrder(visible.map((d) => ({ id: d.id, name: d.name, isNew: d.isNew, def: d })), orders[tab]);
  }, [tab, custom, orders, settings.hidden]);

  const trigger = useCallback(
    (it: Item, fromHold = false) => {
      if (!fromHold && settings.tapPlaying === 'stop' && engine.isActive(it.id)) {
        engine.stop(it.id);
        buzz('light');
        return;
      }
      buzz('rigid');
      if (it.def) engine.trigger(it.def);
      else if (it.tone)
        engine
          .triggerCustom(it.id, customToneUri(it.tone))
          .then(() => {
            // Older imports have no length saved; fill it in the first time they play.
            if (it.tone && it.tone.duration === undefined) updateCustomTone(it.id, { duration: engine.customDuration(it.id) });
          })
          .catch(() => Alert.alert("Couldn't play that sound"));
    },
    [settings.tapPlaying],
  );

  const move = (it: Item, dir: -1 | 1) => {
    const ids = items.map((x) => x.id);
    const i = ids.indexOf(it.id);
    const j = i + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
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
        },
      },
    ]);

  const rename = (t: CustomTone) =>
    Alert.prompt(
      'Rename',
      undefined,
      (name) => {
        const n = name.trim().slice(0, 40);
        if (n) updateCustomTone(t.id, { name: n });
      },
      'plain-text',
      t.name,
    );

  const openMenu = (it: Item) => {
    const actions: [string, () => void][] = [
      ['Share', () => (it.def ? shareSiren(it.def) : shareFile(customToneUri(it.tone!), it.name)).catch(() => {})],
      ...(it.tone ? ([['Rename', () => rename(it.tone!)]] as [string, () => void][]) : []),
      ['Move earlier', () => move(it, -1)],
      ['Move later', () => move(it, 1)],
      ...(it.tone ? ([['Delete', () => confirmDelete(it.tone!)]] as [string, () => void][]) : []),
    ];
    const options = [...actions.map((a) => a[0]), 'Cancel'];
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title: it.name,
        options,
        cancelButtonIndex: options.length - 1,
        destructiveButtonIndex: it.tone ? actions.length - 1 : undefined,
        userInterfaceStyle: 'dark',
      },
      (i) => actions[i]?.[1](),
    );
  };

  const importSound = async () => {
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
            const duration = await engine.loadCustom(tone.id, customToneUri(tone));
            await updateCustomTone(tone.id, { duration });
          } catch {
            await deleteCustomTone(tone);
            Alert.alert("Couldn't read that file", 'Pick an audio file such as MP3, M4A or WAV.');
            return;
          }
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

  const voicePlaying = loopState === 'playing';
  const names = [...active.map(nameOf), ...(voicePlaying ? ['Voice loop'] : [])];
  const heading = TABS.find((t) => t.key === tab)!.heading;
  const count = tab === 'custom' ? `${items.length} TONES` : `${items.length} SOUNDS`;

  return (
    <View style={styles.root}>
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top + 10, paddingBottom: insets.bottom + 104, paddingHorizontal: INSET, maxWidth: 900, width: '100%', alignSelf: 'center' }}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <View>
            <Text style={styles.title}>Tones</Text>
            <Eyebrow style={{ marginTop: 2 }}>SIREN SOUND SYSTEM</Eyebrow>
          </View>
          <View style={styles.headerBtns}>
            <RoundBtn icon="bolt" label="2×" on={speed2x} onPress={toggle2x} />
            <RoundBtn icon="gear" onPress={onSettings} />
          </View>
        </View>

        <NowPlaying
          names={names}
          speed2x={speed2x}
          volume={volume}
          onVolume={(v) => {
            savedVolume = v;
            setVolume(v);
            engine.setVolume(v);
          }}
          onStop={() => {
            engine.stopAll();
            if (engine.voiceLoopState() === 'playing') engine.toggleVoiceLoop();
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
              <Text style={[styles.segText, tab === t.key && { color: T.text }]}>{t.label}</Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.sectionRow}>
          <Text style={styles.section}>{heading}</Text>
          <Eyebrow>{count}</Eyebrow>
        </View>

        <View style={[styles.grid, { gap: GAP }]}>
          {tab === 'custom' && (
            <Pressable style={[styles.add, { width: tileW }]} onPress={importSound}>
              <Icon name="plus" size={20} color={T.violet} />
              <Text style={styles.addText}>Import sound</Text>
            </Pressable>
          )}
          {items.map((it) => (
            <Tile
              key={it.id}
              name={it.name}
              def={it.def}
              meta={it.tone?.duration !== undefined ? fmtTime(Math.max(1, Math.round(it.tone.duration))) : undefined}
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
        {tab === 'custom' && custom.length === 0 && (
          <Text style={styles.empty}>Import an audio file or record your voice. Your sounds stay on this phone and work offline.</Text>
        )}
        {tab !== 'custom' && items.length === 0 && <Text style={styles.empty}>All of these are hidden. Turn them back on in Settings.</Text>}
      </ScrollView>

      <Dock bottom={insets.bottom} voicePlaying={voicePlaying} onRecord={onRecord} onDisco={onDisco} onEmergency={onEmergency} />
    </View>
  );
}

/** Now Playing: quiet when idle; names, speed, wave and Stop All when playing. */
function NowPlaying({
  names,
  speed2x,
  volume,
  onVolume,
  onStop,
}: {
  names: string[];
  speed2x: boolean;
  volume: number;
  onVolume: (v: number) => void;
  onStop: () => void;
}) {
  const playing = names.length > 0;
  const meta = playing ? `${names.length} sound${names.length > 1 ? 's' : ''} • ${speed2x ? '2× speed' : 'normal speed'}` : 'Choose a sound to begin';
  return (
    <View style={[styles.now, playing && { borderColor: 'rgba(255,59,82,0.35)' }]}>
      <View style={styles.nowTop}>
        <View style={{ flex: 1 }}>
          <Eyebrow color={playing ? T.red : T.muted}>NOW PLAYING</Eyebrow>
          <Text numberOfLines={1} style={styles.nowTitle}>
            {playing ? names.join(' + ') : 'Nothing playing'}
          </Text>
          <Text style={styles.nowMeta}>{meta}</Text>
        </View>
        {playing ? (
          <Pressable onPress={onStop} hitSlop={8} style={({ pressed }) => [styles.stopBtn, pressed && { transform: [{ scale: 0.9 }] }]}>
            <Icon name="stop" size={15} color="#fff" />
          </Pressable>
        ) : (
          <Wave active={false} width={70} />
        )}
      </View>
      {playing && <Wave active width={330} />}
      <View style={styles.volRow}>
        <Icon name="speaker" size={16} color={T.muted} />
        <Slider value={volume} onChange={onVolume} color={T.muted} />
      </View>
    </View>
  );
}

function Wave({ active, width }: { active: boolean; width: number }) {
  const [phase, setPhase] = useState(0);
  const last = useRef(0);
  useAudioClock((t) => {
    if (t - last.current > 1 / 30) {
      last.current = t;
      setPhase(t * 5);
    }
  }, active);
  const w = width;
  const h = active ? 26 : 20;
  let d = '';
  const n = active ? 80 : 30;
  for (let i = 0; i <= n; i++) {
    const x = (i / n) * w;
    const amp = active ? 7 + 2.5 * Math.sin(phase * 0.6) : 4;
    const y = h / 2 + amp * Math.sin((i / n) * Math.PI * (active ? 9 : 5) - phase);
    d += `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)} `;
  }
  return (
    <Svg width={active ? '100%' : w} height={h} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" style={active ? { marginTop: 10 } : undefined}>
      <Path d={d} stroke={active ? T.red : '#3A4556'} strokeWidth={2} fill="none" strokeLinecap="round" />
    </Svg>
  );
}

/** Fixed dock: Record (utility), Disco (violet), Emergency (red). */
function Dock({
  bottom,
  voicePlaying,
  onRecord,
  onDisco,
  onEmergency,
}: {
  bottom: number;
  voicePlaying: boolean;
  onRecord: () => void;
  onDisco: () => void;
  onEmergency: () => void;
}) {
  return (
    <View style={[styles.dock, { bottom: Math.max(bottom, 10) + 4 }]}>
      <DockBtn icon="record" iconColor={voicePlaying ? T.red : T.text} label={voicePlaying ? 'Looping' : 'Record'} color={T.elevated} flex={1} onPress={onRecord} />
      <DockBtn icon="sparkle" label="Disco" color={T.violetDeep} flex={1} onPress={onDisco} />
      <DockBtn icon="siren" label="Emergency" color={T.red} flex={1.25} onPress={onEmergency} />
    </View>
  );
}

function DockBtn({ icon, iconColor = '#fff', label, color, flex, onPress }: { icon: IconName; iconColor?: string; label: string; color: string; flex: number; onPress: () => void }) {
  return (
    <Pressable
      onPress={() => {
        buzz('medium');
        onPress();
      }}
      style={({ pressed }) => [styles.dockBtn, { flex, backgroundColor: color }, pressed && { transform: [{ scale: 0.96 }] }]}
    >
      <View style={styles.dockInner}>
        <Icon name={icon} size={icon === 'record' ? 14 : 17} color={iconColor} />
        <Text style={styles.dockText}>{label}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: T.bg },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 },
  title: { color: T.text, fontSize: 34, fontWeight: '700', letterSpacing: -0.6 },
  headerBtns: { flexDirection: 'row', gap: 8 },
  now: { borderRadius: R.player, padding: 16, paddingBottom: 8, backgroundColor: T.surface, borderWidth: 1, borderColor: T.border },
  nowTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  nowTitle: { color: T.text, fontSize: 20, fontWeight: '700', marginTop: 6, letterSpacing: -0.3 },
  nowMeta: { color: T.muted, fontSize: 12, marginTop: 3 },
  stopBtn: { width: 42, height: 42, borderRadius: 21, backgroundColor: T.red, alignItems: 'center', justifyContent: 'center' },
  volRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6 },
  seg: { flexDirection: 'row', backgroundColor: T.surface, borderRadius: 13, padding: 3, marginTop: 14, borderWidth: 1, borderColor: T.border },
  segItem: { flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: 10 },
  segOn: { backgroundColor: T.elevated },
  segText: { color: T.muted, fontSize: 13.5, fontWeight: '600' },
  sectionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 22, marginBottom: 12 },
  section: { color: T.text, fontSize: 17, fontWeight: '600' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  add: {
    height: 82,
    borderRadius: R.tile,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(150,98,255,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  addText: { color: T.violet, fontWeight: '600', fontSize: 13 },
  empty: { color: T.muted, textAlign: 'center', marginTop: 20, paddingHorizontal: 30, fontSize: 13.5, lineHeight: 19 },
  dock: {
    position: 'absolute',
    left: INSET,
    right: INSET,
    flexDirection: 'row',
    gap: 6,
    padding: 6,
    borderRadius: R.dock,
    backgroundColor: 'rgba(17,22,33,0.97)',
    borderWidth: 1,
    borderColor: T.border,
    shadowColor: '#000',
    shadowOpacity: 0.6,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 8 },
  },
  dockBtn: { height: 54, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  dockInner: { alignItems: 'center', gap: 4 },
  dockText: { color: '#fff', fontSize: 11.5, fontWeight: '700' },
});
