/**
 * Disco mode: a generated beat with siren hooks. The whole background flashes to the
 * beat in the pattern picked in Studio; the tempo card and six siren pads sit on top.
 */
import { useKeepAwake } from "expo-keep-awake";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  PanResponder,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { engine } from "../audio/engine";
import { findSiren } from "../audio/sirens";
import { renderDiscoLoop } from "../audio/synth";
import { Torch } from "../components/Torch";
import { Btn, Eyebrow, Glyph, Icon } from "../components/ui";
import { buzz } from "../haptics";
import { DISCO_LIGHTS, updateSettings, useSettings } from "../settings";
import { INSET, R, T } from "../theme";
import { useAudioClock } from "../useAudioClock";

const COLORS = [
  "#FF3B52",
  "#FFB547",
  "#22D3EE",
  "#9662FF",
  "#34D399",
  "#FF7A1A",
  "#FF4FD8",
  "#3478FF",
];
const PADS: { id: string; color: string }[] = [
  { id: "wail", color: "#FF3B52" },
  { id: "yelp", color: "#FFB547" },
  { id: "airhorn", color: "#3478FF" },
  { id: "whoop", color: "#9662FF" },
  { id: "hyper-yelp", color: "#34D399" },
  { id: "chirp", color: "#FF4FD8" },
];
const MIN_BPM = 90;
const MAX_BPM = 160;

function hsl(h: number, l: number) {
  return `hsl(${Math.round(h) % 360}, 95%, ${Math.round(l)}%)`;
}

export function DiscoMode({ onExit }: { onExit: () => void }) {
  useKeepAwake();
  const insets = useSafeAreaInsets();
  const { discoLights } = useSettings();
  const [bpm, setBpm] = useState(124);
  const [dragBpm, setDragBpm] = useState<number | null>(null);
  const loop = useMemo(() => renderDiscoLoop(bpm), [bpm]);
  const startRef = useRef(0);
  const [beatIdx, setBeatIdx] = useState(0);
  const [phase, setPhase] = useState(0); // 0..1 through the current beat
  const [clock, setClock] = useState(0);
  const [active, setActive] = useState<string[]>([]);

  useEffect(() => {
    startRef.current = engine.startMode(`disco-${bpm}`, loop, 0.9).startedAt;
  }, [loop, bpm]);

  useEffect(() => {
    const unsub = engine.subscribe(() => setActive(engine.activeIds()));
    return () => {
      unsub();
      engine.stopMode();
      PADS.forEach((p) => engine.stop(p.id));
    };
  }, []);

  useAudioClock((t) => {
    const pos = (t - startRef.current) % loop.duration;
    if (pos < 0) return;
    const beatLen = loop.duration / loop.beats.length;
    const idx = Math.floor(pos / beatLen);
    const ph = Math.round(((pos - idx * beatLen) / beatLen) * 16) / 16;
    setBeatIdx((p) => (p === idx ? p : idx));
    setPhase((p) => (p === ph ? p : ph));
    if (discoLights === "rainbow")
      setClock((c) => (Math.abs(c - t) < 0.05 ? c : t));
  });

  // Background color + flashlight for the chosen light pattern.
  const beatColor = COLORS[beatIdx % COLORS.length];
  let bg = "#000";
  let torch = false;
  if (discoLights === "beat") {
    const f = Math.max(0, 1 - phase / 0.45);
    bg =
      f > 0.66
        ? beatColor
        : f > 0.33
          ? beatColor + "B0"
          : f > 0
            ? beatColor + "55"
            : "#05050A";
    torch = f > 0.8;
  } else if (discoLights === "strobe") {
    const half = (phase * 2) % 1; // 2 flashes per beat
    bg = half < 0.2 ? "#FFFFFF" : beatColor + "30";
    torch = half < 0.2;
  } else {
    const kick = Math.max(0, 1 - phase / 0.5);
    bg = hsl(clock * 60, 30 + kick * 22);
    torch = kick > 0.9;
  }

  const shownBpm = dragBpm ?? bpm;
  const dragStart = useRef(bpm);
  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 6,
      onPanResponderGrant: () => {
        dragStart.current = bpmRef.current;
      },
      onPanResponderMove: (_, g) =>
        setDragBpm(
          Math.max(
            MIN_BPM,
            Math.min(MAX_BPM, Math.round(dragStart.current + g.dx / 6)),
          ),
        ),
      onPanResponderRelease: (_, g) => {
        setBpm(
          Math.max(
            MIN_BPM,
            Math.min(MAX_BPM, Math.round(dragStart.current + g.dx / 6)),
          ),
        );
        setDragBpm(null);
        buzz("medium");
      },
      onPanResponderTerminate: () => setDragBpm(null),
    }),
  ).current;
  const bpmRef = useRef(bpm);
  bpmRef.current = bpm;

  const nudge = (d: number) => {
    setBpm((b) => Math.max(MIN_BPM, Math.min(MAX_BPM, b + d)));
    buzz("light");
  };
  const lightIdx = DISCO_LIGHTS.findIndex((l) => l.key === discoLights);

  return (
    <View
      style={[
        styles.root,
        {
          backgroundColor: bg,
          paddingTop: insets.top + 10,
          paddingBottom: insets.bottom + 14,
        },
      ]}
    >
      <StatusBar hidden />
      <Torch on={torch} />

      <View style={styles.header}>
        <View>
          <Text style={styles.title}>Disco</Text>
          <Text style={styles.eyebrowOnLight}>SIREN PERFORMANCE MODE</Text>
        </View>
        <Pressable
          style={styles.tag}
          hitSlop={8}
          onPress={() => {
            updateSettings({
              discoLights:
                DISCO_LIGHTS[(lightIdx + 1) % DISCO_LIGHTS.length].key,
            });
            buzz("medium");
          }}
        >
          <Text style={styles.tagText}>
            {(DISCO_LIGHTS[lightIdx]?.label ?? "Beat").toUpperCase()} LIGHTS
          </Text>
          <Icon name="chevron" size={14} color="#fff" />
        </Pressable>
      </View>

      <View style={styles.tempo} {...pan.panHandlers}>
        <Pressable
          onPress={() => nudge(-2)}
          hitSlop={10}
          style={styles.tempoBtn}
        >
          <Icon name="minus" size={18} color={T.text} />
        </Pressable>
        <View style={{ alignItems: "center" }}>
          <Text style={styles.bpm}>{shownBpm}</Text>
          <Eyebrow color={T.violet}>BEATS PER MINUTE</Eyebrow>
          <View style={styles.beats}>
            {[0, 1, 2, 3].map((i) => (
              <View
                key={i}
                style={[
                  styles.beatDot,
                  i === beatIdx % 4 && { backgroundColor: T.violet },
                ]}
              />
            ))}
          </View>
        </View>
        <Pressable
          onPress={() => nudge(2)}
          hitSlop={10}
          style={styles.tempoBtn}
        >
          <Icon name="plus" size={18} color={T.violet} />
        </Pressable>
      </View>
      <Text style={styles.hint}>Drag the tempo left or right</Text>

      <View style={styles.padsCard}>
        <Eyebrow color={T.text} style={{ marginBottom: 10 }}>
          SIREN PADS
        </Eyebrow>
        <View style={styles.pads}>
          {[PADS.slice(0, 3), PADS.slice(3)].map((row, r) => (
            <View key={r} style={styles.padRow}>
              {row.map(({ id, color }) => {
                const def = findSiren(id)!;
                const on = active.includes(id);
                return (
                  <Pressable
                    key={id}
                    style={({ pressed }) => [
                      styles.pad,
                      on && {
                        borderColor: color,
                        backgroundColor: T.elevated,
                        shadowColor: color,
                        shadowOpacity: 0.5,
                        shadowRadius: 12,
                      },
                      pressed && { transform: [{ scale: 0.95 }] },
                    ]}
                    onPressIn={() => {
                      if (on) engine.stop(id);
                      else engine.trigger(def);
                      buzz("medium");
                    }}
                  >
                    <Glyph
                      def={def}
                      color={on ? color : T.muted}
                      width={40}
                      height={16}
                    />
                    <Text style={styles.padText}>{def.name}</Text>
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>
        <Text style={styles.padHint}>
          Tap a pad to start it, tap again to stop.
        </Text>
      </View>

      <Btn
        label="Exit Disco"
        color={T.violet}
        height={52}
        onPress={onExit}
        style={{ marginTop: "auto" }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: INSET },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
  },
  title: {
    color: "#fff",
    fontSize: 34,
    fontWeight: "700",
    letterSpacing: -0.6,
    textShadowColor: "rgba(0,0,0,0.5)",
    textShadowRadius: 8,
  },
  eyebrowOnLight: {
    color: "#fff",
    opacity: 0.85,
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.9,
    marginTop: 2,
    textShadowColor: "rgba(0,0,0,0.5)",
    textShadowRadius: 6,
  },
  tag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 32,
    paddingHorizontal: 12,
    borderRadius: 16,
    backgroundColor: "rgba(0,0,0,0.55)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.18)",
  },
  tagText: {
    color: "#fff",
    fontSize: 11.5,
    fontWeight: "700",
    letterSpacing: 0.9,
  },
  tempo: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: T.surface,
    borderRadius: R.player,
    borderWidth: 1,
    borderColor: T.border,
    paddingVertical: 22,
    paddingHorizontal: 18,
  },
  tempoBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: T.elevated,
    borderWidth: 1,
    borderColor: T.border,
    alignItems: "center",
    justifyContent: "center",
  },
  bpm: {
    color: T.text,
    fontSize: 64,
    fontWeight: "700",
    letterSpacing: -2,
    fontVariant: ["tabular-nums"],
  },
  beats: { flexDirection: "row", gap: 8, marginTop: 12 },
  beatDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: T.border },
  hint: {
    color: "#fff",
    opacity: 0.8,
    fontSize: 11.5,
    textAlign: "center",
    marginTop: 6,
    marginBottom: 14,
    textShadowColor: "rgba(0,0,0,0.6)",
    textShadowRadius: 6,
  },
  padsCard: {
    backgroundColor: T.surface,
    borderRadius: R.player,
    borderWidth: 1,
    borderColor: T.border,
    padding: 14,
  },
  pads: { gap: 8 },
  padRow: { flexDirection: "row", gap: 8 },
  pad: {
    flex: 1,
    height: 78,
    borderRadius: R.tile,
    backgroundColor: T.bg,
    borderWidth: 1,
    borderColor: T.border,
    padding: 11,
    justifyContent: "space-between",
  },
  padText: { color: T.text, fontSize: 13, fontWeight: "600" },
  padHint: {
    color: T.muted,
    fontSize: 11.5,
    marginTop: 10,
    textAlign: "center",
  },
});
