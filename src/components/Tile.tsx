/**
 * One siren button. Fires on finger-DOWN (not on release) for instant response.
 *  - tap: start, or restart from the top if already playing
 *  - hold: rapid-fire retrigger every 150ms; let go to stop
 *  - ··· : share / move / delete
 */
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import type { SirenDef } from '../audio/sirens';
import { T } from '../theme';
import { Glyph, Icon } from './ui';

const HOLD_MS = 250;

interface Props {
  name: string;
  def?: SirenDef;
  active: boolean;
  isNew?: boolean;
  accent: { grad: readonly [string, string]; glow: string; glyph: string };
  width: number;
  rapidMs: number;
  onTrigger: () => void;
  /** Called on each rapid-fire repeat while held. */
  onRepeat: () => void;
  onStop: () => void;
  onMenu: () => void;
}

export function Tile({ name, def, active, isNew, accent, width, rapidMs, onTrigger, onRepeat, onStop, onMenu }: Props) {
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rapid = useRef<ReturnType<typeof setInterval> | null>(null);
  const press = useRef(new Animated.Value(0)).current;

  useEffect(
    () => () => {
      if (holdTimer.current) clearTimeout(holdTimer.current);
      if (rapid.current) clearInterval(rapid.current);
    },
    [],
  );

  const onPressIn = () => {
    Animated.spring(press, { toValue: 1, useNativeDriver: true, speed: 80, bounciness: 0 }).start();
    onTrigger();
    holdTimer.current = setTimeout(() => {
      holdTimer.current = null;
      rapid.current = setInterval(onRepeat, rapidMs);
    }, HOLD_MS);
  };

  const onPressOut = () => {
    Animated.spring(press, { toValue: 0, useNativeDriver: true, speed: 30, bounciness: 10 }).start();
    if (holdTimer.current) {
      clearTimeout(holdTimer.current);
      holdTimer.current = null;
    }
    if (rapid.current) {
      clearInterval(rapid.current);
      rapid.current = null;
      onStop();
    }
  };

  const scale = press.interpolate({ inputRange: [0, 1], outputRange: [1, 0.94] });

  return (
    <Animated.View style={{ width, padding: 5, transform: [{ scale }] }}>
      <Pressable
        onPressIn={onPressIn}
        onPressOut={onPressOut}
        style={[styles.card, active && { shadowColor: accent.glow, shadowOpacity: 0.8, shadowRadius: 18, shadowOffset: { width: 0, height: 6 } }]}
      >
        {active && <LinearGradient colors={accent.grad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFill, { borderRadius: 18 }]} />}
        <View style={styles.top}>
          <Glyph def={def} color={active ? '#fff' : accent.glyph} />
          {isNew && !active ? <Text style={[styles.new, { color: accent.glyph }]}>NEW</Text> : null}
        </View>
        <Text numberOfLines={2} style={styles.name}>
          {name}
        </Text>
      </Pressable>
      <Pressable onPress={onMenu} hitSlop={10} style={styles.menu}>
        <Icon name="more" size={18} color={active ? 'rgba(255,255,255,0.85)' : T.dim} />
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    height: 100,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.1)',
    padding: 12,
    justifyContent: 'space-between',
  },
  top: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  new: { fontSize: 9, fontWeight: '800', letterSpacing: 0.8 },
  name: { color: T.text, fontSize: 15, fontWeight: '600', letterSpacing: -0.2 },
  menu: { position: 'absolute', top: 12, right: 14 },
});
