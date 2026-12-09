/** Settings: iOS-style grouped list with the app's neon accents. */
import { type ReactNode, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DISPATCH_SIRENS, REGULAR_SIRENS } from '../audio/sirens';
import { GlowBackground, Glyph, Icon, Pill } from '../components/ui';
import { buzz } from '../haptics';
import { updateSettings, useSettings } from '../settings';
import { resetFlashWarning, resetOrders } from '../store';
import { T } from '../theme';

const TOTAL = REGULAR_SIRENS.length + DISPATCH_SIRENS.length;

export function SettingsScreen({ onClose, onOrderReset, onWarningReset }: { onClose: () => void; onOrderReset: () => void; onWarningReset: () => void }) {
  const insets = useSafeAreaInsets();
  const s = useSettings();
  const [showSounds, setShowSounds] = useState(false);

  const toggleHidden = (id: string, show: boolean) =>
    updateSettings({ hidden: show ? s.hidden.filter((x) => x !== id) : [...s.hidden, id] });

  return (
    <View style={styles.root}>
      <GlowBackground intensity={0.2} />
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <Text style={styles.title}>Settings</Text>
        <Pill label="Done" grad={[T.red, T.purple]} glow={T.red} height={38} onPress={onClose} />
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}>
        <Section title="PLAYBACK" footer="Starting one more than this stops the oldest sound. The voice loop and Disco/Emergency soundtracks don't count.">
          <Row label="Sounds at once">
            <Stepper
              value={s.maxAtOnce}
              min={1}
              max={6}
              onChange={(v) => {
                updateSettings({ maxAtOnce: v });
                buzz('light');
              }}
            />
          </Row>
          <Row label="Tap a playing sound">
            <Seg value={s.tapPlaying} options={[['restart', 'Restart'], ['stop', 'Stop']]} onChange={(v) => updateSettings({ tapPlaying: v })} />
          </Row>
          <Row label="Hold speed" last>
            <Seg value={String(s.rapidMs)} options={[['220', 'Fast'], ['150', 'Faster'], ['80', 'Insane']]} onChange={(v) => updateSettings({ rapidMs: Number(v) })} />
          </Row>
        </Section>

        <Section title="FEEL">
          <Row label="Haptics">
            <Toggle value={s.haptics} onChange={(v) => updateSettings({ haptics: v })} />
          </Row>
          <Row label="Haptic strength" last dim={!s.haptics}>
            <Seg
              value={s.hapticStrength}
              options={[['soft', 'Soft'], ['strong', 'Strong']]}
              onChange={(v) => {
                updateSettings({ hapticStrength: v });
                buzz('heavy');
              }}
            />
          </Row>
        </Section>

        <Section title="DISCO & EMERGENCY">
          <Row label="Flashlight strobe">
            <Toggle value={s.flashlight} onChange={(v) => updateSettings({ flashlight: v })} />
          </Row>
          <Row label="Max brightness in Emergency">
            <Toggle value={s.emergencyBrightness} onChange={(v) => updateSettings({ emergencyBrightness: v })} />
          </Row>
          <ActionRow
            label="Show flashing-lights warning again"
            last
            onPress={async () => {
              await resetFlashWarning();
              onWarningReset();
              Alert.alert('Done', "You'll see the warning next time you open Disco or Emergency.");
            }}
          />
        </Section>

        <Section title="SCREEN">
          <Row label="Keep screen on" last>
            <Toggle value={s.keepAwake} onChange={(v) => updateSettings({ keepAwake: v })} />
          </Row>
        </Section>

        <Section title="BUTTONS" footer={`${TOTAL - s.hidden.length} of ${TOTAL} built-in sounds shown.`}>
          <ActionRow label="Show or hide sounds" chevron={showSounds ? 'open' : 'closed'} onPress={() => setShowSounds((x) => !x)} />
          {showSounds &&
            [...REGULAR_SIRENS, ...DISPATCH_SIRENS].map((d) => (
              <Row key={d.id} label={d.name} icon={<Glyph def={d} color={d.category === 'dispatcher' ? T.amber : T.red2} width={30} height={14} />}>
                <Toggle value={!s.hidden.includes(d.id)} onChange={(v) => toggleHidden(d.id, v)} />
              </Row>
            ))}
          <ActionRow
            label="Reset button order"
            last
            onPress={() =>
              Alert.alert('Reset button order?', 'Puts every button back in its original spot.', [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Reset',
                  style: 'destructive',
                  onPress: async () => {
                    await resetOrders();
                    onOrderReset();
                  },
                },
              ])
            }
          />
        </Section>

        <Section title="ABOUT">
          <Row label="Built-in sounds">
            <Text style={styles.value}>{TOTAL}</Text>
          </Row>
          <Row label="Works offline">
            <Text style={styles.value}>Yes</Text>
          </Row>
          <Row label="Version" last>
            <Text style={styles.value}>1.0</Text>
          </Row>
        </Section>
      </ScrollView>
    </View>
  );
}

// ---- building blocks ---------------------------------------------------------

function Section({ title, footer, children }: { title: string; footer?: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <View style={styles.group}>{children}</View>
      {footer ? <Text style={styles.footer}>{footer}</Text> : null}
    </View>
  );
}

function Row({ label, children, last, dim, icon }: { label: string; children: ReactNode; last?: boolean; dim?: boolean; icon?: ReactNode }) {
  return (
    <View style={[styles.row, !last && styles.rowLine, dim && { opacity: 0.4 }]} pointerEvents={dim ? 'none' : 'auto'}>
      <View style={styles.rowLeft}>
        {icon}
        <Text style={styles.label}>{label}</Text>
      </View>
      {children}
    </View>
  );
}

function ActionRow({ label, onPress, last, chevron }: { label: string; onPress: () => void; last?: boolean; chevron?: 'open' | 'closed' }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.row, !last && styles.rowLine, pressed && { backgroundColor: 'rgba(255,255,255,0.06)' }]}>
      <Text style={[styles.label, { color: chevron ? T.text : T.red }]}>{label}</Text>
      {chevron ? (
        <View style={{ transform: [{ rotate: chevron === 'open' ? '90deg' : '0deg' }] }}>
          <Icon name="chevron" size={18} color={T.dim} />
        </View>
      ) : null}
    </Pressable>
  );
}

function Toggle({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return <Switch value={value} onValueChange={onChange} trackColor={{ true: T.red, false: 'rgba(120,120,128,0.32)' }} thumbColor="#fff" {...({ activeThumbColor: "#fff" } as object)} ios_backgroundColor="rgba(120,120,128,0.32)" />;
}

function Stepper({ value, min, max, onChange }: { value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <View style={styles.stepper}>
      <Pressable style={styles.stepBtn} disabled={value <= min} onPress={() => onChange(value - 1)}>
        <Text style={[styles.stepText, value <= min && { opacity: 0.3 }]}>−</Text>
      </Pressable>
      <Text style={styles.stepValue}>{value}</Text>
      <Pressable style={styles.stepBtn} disabled={value >= max} onPress={() => onChange(value + 1)}>
        <Text style={[styles.stepText, value >= max && { opacity: 0.3 }]}>+</Text>
      </Pressable>
    </View>
  );
}

function Seg<V extends string>({ value, options, onChange }: { value: V; options: [V, string][]; onChange: (v: V) => void }) {
  return (
    <View style={styles.seg}>
      {options.map(([v, label]) => (
        <Pressable key={v} onPress={() => onChange(v)} style={[styles.segItem, value === v && styles.segOn]}>
          <Text style={[styles.segText, value === v && { color: '#fff' }]}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: T.bg },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingBottom: 8 },
  title: { color: T.text, fontSize: 34, fontWeight: '800', letterSpacing: -0.6 },
  section: { marginTop: 22, paddingHorizontal: 16 },
  sectionTitle: { color: T.dim, fontSize: 13, marginLeft: 16, marginBottom: 7, letterSpacing: 0.3 },
  group: { backgroundColor: 'rgba(44,44,46,0.75)', borderRadius: 14, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.1)' },
  footer: { color: T.dim, fontSize: 13, marginTop: 7, marginHorizontal: 16, lineHeight: 18 },
  row: { minHeight: 50, paddingHorizontal: 16, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  rowLine: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(84,84,88,0.65)' },
  rowLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 1 },
  label: { color: T.text, fontSize: 16, flexShrink: 1 },
  value: { color: T.dim, fontSize: 16 },
  stepper: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(118,118,128,0.24)', borderRadius: 9 },
  stepBtn: { width: 40, height: 32, alignItems: 'center', justifyContent: 'center' },
  stepText: { color: T.text, fontSize: 20, fontWeight: '500' },
  stepValue: { color: T.text, fontSize: 16, fontWeight: '700', minWidth: 22, textAlign: 'center' },
  seg: { flexDirection: 'row', backgroundColor: 'rgba(118,118,128,0.24)', borderRadius: 9, padding: 2 },
  segItem: { paddingHorizontal: 11, paddingVertical: 6, borderRadius: 7 },
  segOn: { backgroundColor: '#636366' },
  segText: { color: T.dim2, fontSize: 13, fontWeight: '600' },
});
