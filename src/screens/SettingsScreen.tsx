/** "Studio": the settings space, plus Manage Sounds sub-screens for show/hide and reordering. */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Alert, PanResponder, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ALL_SIRENS, DISPATCH_SIRENS, REGULAR_SIRENS, type SirenDef } from '../audio/sirens';
import { Btn, Chips, Eyebrow, Glyph, Icon, Toggle } from '../components/ui';
import { buzz } from '../haptics';
import { DISCO_LIGHTS, EMERGENCY_LIGHTS, updateSettings, useSettings } from '../settings';
import { applyOrder, loadOrder, resetFlashWarning, resetOrders, saveOrder, subscribeLibrary } from '../store';
import { ACCENT, INSET, R, T } from '../theme';

type Page = 'main' | 'regular' | 'dispatcher';

export function SettingsScreen({ onClose, onWarningReset }: { onClose: () => void; onWarningReset: () => void }) {
  const [page, setPage] = useState<Page>('main');
  if (page !== 'main') return <ManageSounds cat={page} onBack={() => setPage('main')} />;
  return <Studio onClose={onClose} onWarningReset={onWarningReset} onManage={setPage} />;
}

// ---- Studio overview ------------------------------------------------------------

function Studio({ onClose, onWarningReset, onManage }: { onClose: () => void; onWarningReset: () => void; onManage: (p: Page) => void }) {
  const s = useSettings();
  const insets = useSafeAreaInsets();
  const shownOf = (defs: SirenDef[]) => defs.filter((d) => !s.hidden.includes(d.id)).length;
  const pick = <K extends keyof typeof s>(key: K) => (v: (typeof s)[K]) => {
    updateSettings({ [key]: v } as Partial<typeof s>);
    buzz('light');
  };
  const lightNote = EMERGENCY_LIGHTS.find((l) => l.key === s.emergencyLights)?.note;

  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 10, paddingBottom: insets.bottom + 30, paddingHorizontal: INSET }}>
        <View style={styles.header}>
          <View>
            <Text style={styles.title}>Studio</Text>
            <Eyebrow style={{ marginTop: 2 }}>PERSONALIZE YOUR EXPERIENCE</Eyebrow>
          </View>
          <Pressable onPress={onClose} hitSlop={10} style={styles.close}>
            <Icon name="close" size={16} color={T.muted} />
          </Pressable>
        </View>

        <Section title="PLAYBACK ENGINE" color={T.blue}>
          <Row label="Simultaneous sounds" note="When you go over, the oldest one stops." stacked>
            <Chips stretch options={[1, 2, 3, 4, 5, 6].map((n) => ({ key: n, label: String(n) }))} value={s.maxAtOnce} onChange={pick('maxAtOnce')} />
          </Row>
          <Row label="Tap a playing sound">
            <Chips
              options={[
                { key: 'restart', label: 'Restart' },
                { key: 'stop', label: 'Stop' },
              ]}
              value={s.tapPlaying}
              onChange={pick('tapPlaying')}
            />
          </Row>
          <Row label="Hold speed" note="Rapid-fire while you hold a button.">
            <Chips
              options={[
                { key: 220, label: 'Fast' },
                { key: 150, label: 'Faster' },
                { key: 80, label: 'Insane' },
              ]}
              value={s.rapidMs}
              onChange={pick('rapidMs')}
            />
          </Row>
        </Section>

        <Section title="HAPTICS & FEEDBACK">
          <Row label="Pitch-synced haptics" note="The phone pulses with each sweep and step.">
            <Toggle value={s.haptics} onChange={pick('haptics')} />
          </Row>
          <Row label="Haptic intensity" dim={!s.haptics}>
            <Chips
              options={[
                { key: 'soft', label: 'Soft' },
                { key: 'medium', label: 'Medium' },
                { key: 'strong', label: 'Strong' },
              ]}
              value={s.hapticStrength}
              onChange={pick('hapticStrength')}
            />
          </Row>
        </Section>

        <Section title="MODES & EFFECTS">
          <Row label="Emergency lights" note={lightNote} stacked>
            <Chips stretch options={EMERGENCY_LIGHTS} value={s.emergencyLights} onChange={pick('emergencyLights')} accent={T.red} />
          </Row>
          <Row label="Disco lights" stacked>
            <Chips stretch options={DISCO_LIGHTS} value={s.discoLights} onChange={pick('discoLights')} accent={T.violet} />
          </Row>
          <Row label="Flashlight strobe" note="iPhone limits how fast the flashlight can blink.">
            <Toggle value={s.flashlight} onChange={pick('flashlight')} />
          </Row>
          <Row label="Maximum brightness" note="In Emergency. Your brightness comes back when you exit.">
            <Toggle value={s.emergencyBrightness} onChange={pick('emergencyBrightness')} />
          </Row>
          <Row label="Keep screen on" note="On the main screen.">
            <Toggle value={s.keepAwake} onChange={pick('keepAwake')} />
          </Row>
          <Row
            label="Show flashing-lights warning again"
            onPress={async () => {
              await resetFlashWarning();
              onWarningReset();
              Alert.alert('Done', "You'll see the warning next time you open Disco or Emergency.");
            }}
          >
            <Icon name="chevron" size={16} color={T.muted} />
          </Row>
        </Section>

        <Section title="SOUND LIBRARY">
          <Row label="Manage sirens" onPress={() => onManage('regular')}>
            <Value text={`${shownOf(REGULAR_SIRENS)} of ${REGULAR_SIRENS.length} shown`} chevron />
          </Row>
          <Row label="Manage dispatch" onPress={() => onManage('dispatcher')}>
            <Value text={`${shownOf(DISPATCH_SIRENS)} of ${DISPATCH_SIRENS.length} shown`} chevron />
          </Row>
          <Row
            label="Reset button order"
            onPress={() =>
              Alert.alert('Reset button order?', 'Puts every button back in its original spot.', [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Reset', style: 'destructive', onPress: () => resetOrders() },
              ])
            }
          >
            <Icon name="chevron" size={16} color={T.muted} />
          </Row>
        </Section>

        <Section title="ABOUT TONES">
          <Row label="Built-in sounds">
            <Value text={String(ALL_SIRENS.length)} />
          </Row>
          <Row label="Works offline">
            <Value text="Yes, everything is made on the phone" />
          </Row>
          <Row label="Version">
            <Value text="1.0" />
          </Row>
        </Section>
      </ScrollView>
    </View>
  );
}

function Section({ title, color = T.muted, children }: { title: string; color?: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Eyebrow color={color} style={{ marginBottom: 8, marginLeft: 2 }}>
        {title}
      </Eyebrow>
      <View style={{ gap: 6 }}>{children}</View>
    </View>
  );
}

function Row({ label, note, children, onPress, stacked, dim }: { label: string; note?: string; children?: ReactNode; onPress?: () => void; stacked?: boolean; dim?: boolean }) {
  const body = (
    <View style={[styles.row, stacked && { flexDirection: 'column', alignItems: 'stretch', gap: 10 }, dim && { opacity: 0.45 }]}>
      <View style={stacked ? undefined : { flex: 1, paddingRight: 10 }}>
        <Text style={styles.rowLabel}>{label}</Text>
        {note ? <Text style={styles.rowNote}>{note}</Text> : null}
      </View>
      {children}
    </View>
  );
  if (!onPress) return body;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => pressed && { opacity: 0.7 }}>
      {body}
    </Pressable>
  );
}

function Value({ text, chevron }: { text: string; chevron?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1 }}>
      <Text style={styles.value} numberOfLines={1}>
        {text}
      </Text>
      {chevron && <Icon name="chevron" size={16} color={T.muted} />}
    </View>
  );
}

// ---- Manage sounds: search, show/hide, drag to reorder ---------------------------------

const ROW_H = 52;
const STRIDE = ROW_H + 6;

function ManageSounds({ cat, onBack }: { cat: 'regular' | 'dispatcher'; onBack: () => void }) {
  const s = useSettings();
  const insets = useSafeAreaInsets();
  const defs = cat === 'regular' ? REGULAR_SIRENS : DISPATCH_SIRENS;
  const accent = ACCENT[cat];
  const [order, setOrder] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [drag, setDrag] = useState<{ id: string; from: number; dy: number } | null>(null);

  useEffect(() => {
    const load = () => loadOrder(cat).then(setOrder);
    load();
    return subscribeLibrary(load);
  }, [cat]);

  const list = useMemo(() => applyOrder(defs, order), [defs, order]);
  const q = query.trim().toLowerCase();
  const shown = q ? list.filter((d) => d.name.toLowerCase().includes(q)) : list;
  const visibleCount = defs.filter((d) => !s.hidden.includes(d.id)).length;
  const target = drag ? Math.max(0, Math.min(list.length - 1, drag.from + Math.round(drag.dy / STRIDE))) : -1;

  const setHidden = (ids: string[], hide: boolean) => {
    const set = new Set(s.hidden);
    ids.forEach((id) => (hide ? set.add(id) : set.delete(id)));
    updateSettings({ hidden: [...set] });
    buzz('light');
  };

  const endDrag = (id: string, dy: number) => {
    const from = list.findIndex((d) => d.id === id);
    const to = Math.max(0, Math.min(list.length - 1, from + Math.round(dy / STRIDE)));
    setDrag(null);
    if (to === from) return;
    const ids = list.map((d) => d.id);
    ids.splice(to, 0, ids.splice(from, 1)[0]);
    setOrder(ids);
    saveOrder(cat, ids);
    buzz('medium');
  };

  const offsetFor = (i: number) => {
    if (!drag) return 0;
    if (i === drag.from) return drag.dy;
    if (drag.from < target && i > drag.from && i <= target) return -STRIDE;
    if (target < drag.from && i >= target && i < drag.from) return STRIDE;
    return 0;
  };

  return (
    <View style={styles.root}>
      <ScrollView scrollEnabled={!drag} contentContainerStyle={{ paddingTop: insets.top + 10, paddingBottom: insets.bottom + 30, paddingHorizontal: INSET }}>
        <Pressable onPress={onBack} hitSlop={10} style={styles.back}>
          <Icon name="back" size={18} color={T.blue} />
          <Text style={styles.backText}>Studio</Text>
        </Pressable>
        <Text style={styles.title}>{cat === 'regular' ? 'Manage sirens' : 'Manage dispatch'}</Text>
        <Eyebrow style={{ marginTop: 2 }}>{`${visibleCount} OF ${defs.length} SHOWN • ${q ? 'CLEAR SEARCH TO REORDER' : 'DRAG ≡ TO REORDER'}`}</Eyebrow>

        <View style={styles.search}>
          <Icon name="search" size={16} color={T.muted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search sounds"
            placeholderTextColor={T.muted}
            style={styles.searchInput}
            autoCorrect={false}
            clearButtonMode="while-editing"
          />
        </View>
        <View style={styles.bulk}>
          <Btn label="Show all" height={40} style={{ flex: 1 }} textColor={T.blue} onPress={() => setHidden(defs.map((d) => d.id), false)} />
          <Btn label="Hide all" height={40} style={{ flex: 1 }} textColor={T.muted} onPress={() => setHidden(defs.map((d) => d.id), true)} />
        </View>

        <View>
          {shown.map((d) => {
            const i = list.indexOf(d);
            const hidden = s.hidden.includes(d.id);
            const dragging = drag?.id === d.id;
            return (
              <View
                key={d.id}
                style={[
                  styles.mRow,
                  { transform: [{ translateY: q ? 0 : offsetFor(i) }], zIndex: dragging ? 10 : 0 },
                  dragging && { backgroundColor: T.elevated, borderColor: accent, shadowColor: '#000', shadowOpacity: 0.6, shadowRadius: 12 },
                ]}
              >
                {q ? (
                  <View style={styles.handle} />
                ) : (
                  <DragHandle
                    onStart={() => {
                      buzz('rigid');
                      setDrag({ id: d.id, from: i, dy: 0 });
                    }}
                    onMove={(dy) => setDrag((p) => (p ? { ...p, dy } : p))}
                    onEnd={(dy) => endDrag(d.id, dy)}
                  />
                )}
                <Glyph def={d} color={hidden ? '#3A4556' : accent} width={34} height={14} />
                <Text style={[styles.mName, hidden && { color: T.muted }]} numberOfLines={1}>
                  {d.name}
                </Text>
                <Toggle value={!hidden} onChange={(v) => setHidden([d.id], !v)} />
              </View>
            );
          })}
          {shown.length === 0 && <Text style={styles.none}>No sounds match "{query}".</Text>}
        </View>
      </ScrollView>
    </View>
  );
}

function DragHandle({ onStart, onMove, onEnd }: { onStart: () => void; onMove: (dy: number) => void; onEnd: (dy: number) => void }) {
  const cb = useRef({ onStart, onMove, onEnd });
  cb.current = { onStart, onMove, onEnd };
  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => cb.current.onStart(),
      onPanResponderMove: (_, g) => cb.current.onMove(g.dy),
      onPanResponderRelease: (_, g) => cb.current.onEnd(g.dy),
      onPanResponderTerminate: (_, g) => cb.current.onEnd(g.dy),
    }),
  ).current;
  return (
    <View {...pan.panHandlers} style={styles.handle} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
      <Icon name="handle" size={18} color={T.muted} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: T.bg },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  title: { color: T.text, fontSize: 32, fontWeight: '700', letterSpacing: -0.5 },
  close: { width: 36, height: 36, borderRadius: 18, backgroundColor: T.elevated, borderWidth: 1, borderColor: T.border, alignItems: 'center', justifyContent: 'center' },
  section: { marginTop: 22 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 52,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: T.surface,
    borderRadius: R.row,
    borderWidth: 1,
    borderColor: T.border,
  },
  rowLabel: { color: T.text, fontSize: 15, fontWeight: '600' },
  rowNote: { color: T.muted, fontSize: 12, marginTop: 2, lineHeight: 16 },
  value: { color: T.muted, fontSize: 13.5, fontWeight: '500' },
  back: { flexDirection: 'row', alignItems: 'center', gap: 2, marginBottom: 10, alignSelf: 'flex-start' },
  backText: { color: T.blue, fontSize: 16, fontWeight: '500' },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 42,
    marginTop: 18,
    paddingHorizontal: 12,
    backgroundColor: T.surface,
    borderRadius: R.control,
    borderWidth: 1,
    borderColor: T.border,
  },
  searchInput: { flex: 1, color: T.text, fontSize: 15, height: 42 },
  bulk: { flexDirection: 'row', gap: 8, marginTop: 10, marginBottom: 16 },
  mRow: {
    height: ROW_H,
    marginBottom: STRIDE - ROW_H,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingRight: 12,
    backgroundColor: T.surface,
    borderRadius: R.row,
    borderWidth: 1,
    borderColor: T.border,
  },
  handle: { width: 40, height: ROW_H, alignItems: 'center', justifyContent: 'center' },
  mName: { flex: 1, color: T.text, fontSize: 15, fontWeight: '600' },
  none: { color: T.muted, textAlign: 'center', marginTop: 20 },
});
