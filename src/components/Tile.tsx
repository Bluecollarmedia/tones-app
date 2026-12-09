/**
 * One siren button. Fires on finger-DOWN (not on release) for instant response.
 *  - tap: start, or restart from the top if already playing
 *  - hold: rapid-fire retrigger every 150ms; let go to stop
 *  - ⋯ : share / move / delete
 */
import { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { C } from '../theme';

const HOLD_MS = 250;
const RAPID_MS = 150;

interface Props {
  name: string;
  icon: string;
  active: boolean;
  isNew?: boolean;
  accent: string;
  width: number;
  onTrigger: () => void;
  onStop: () => void;
  onMenu: () => void;
}

export function Tile({ name, icon, active, isNew, accent, width, onTrigger, onStop, onMenu }: Props) {
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rapid = useRef<ReturnType<typeof setInterval> | null>(null);
  const press = useRef(new Animated.Value(0)).current;
  const glow = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!active) {
      glow.stopAnimation();
      glow.setValue(0);
      return;
    }
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(glow, { toValue: 1, duration: 380, useNativeDriver: true }),
        Animated.timing(glow, { toValue: 0.35, duration: 380, useNativeDriver: true }),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [active, glow]);

  useEffect(
    () => () => {
      if (holdTimer.current) clearTimeout(holdTimer.current);
      if (rapid.current) clearInterval(rapid.current);
    },
    [],
  );

  const onPressIn = () => {
    Animated.spring(press, { toValue: 1, useNativeDriver: true, speed: 60, bounciness: 0 }).start();
    onTrigger();
    holdTimer.current = setTimeout(() => {
      holdTimer.current = null;
      rapid.current = setInterval(onTrigger, RAPID_MS);
    }, HOLD_MS);
  };

  const onPressOut = () => {
    Animated.spring(press, { toValue: 0, useNativeDriver: true, speed: 30, bounciness: 8 }).start();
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

  const scale = press.interpolate({ inputRange: [0, 1], outputRange: [1, 0.93] });

  return (
    <Animated.View style={[styles.wrap, { width, transform: [{ scale }] }]}>
      <Pressable onPressIn={onPressIn} onPressOut={onPressOut} style={[styles.tile, active && { borderColor: accent }]}>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.glow, { backgroundColor: accent, opacity: Animated.multiply(glow, 0.28) }]} />
        <Text style={styles.icon}>{icon}</Text>
        <Text style={styles.name} numberOfLines={2}>
          {name}
        </Text>
        <Text style={styles.hint}>{active ? 'tap = restart' : 'hold = rapid'}</Text>
        {isNew && (
          <View style={[styles.badge, { backgroundColor: accent }]}>
            <Text style={styles.badgeText}>NEW</Text>
          </View>
        )}
      </Pressable>
      <Pressable onPress={onMenu} hitSlop={10} style={styles.menu}>
        <Text style={styles.menuText}>⋯</Text>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 5 },
  tile: {
    aspectRatio: 1,
    borderRadius: 18,
    backgroundColor: C.tile,
    borderWidth: 2,
    borderColor: C.tileBorder,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 8,
    overflow: 'hidden',
  },
  glow: { borderRadius: 16 },
  icon: { fontSize: 30, marginBottom: 4 },
  name: { color: C.text, fontWeight: '700', fontSize: 13, textAlign: 'center' },
  hint: { color: C.dim, fontSize: 9, marginTop: 3, letterSpacing: 0.3 },
  badge: { position: 'absolute', top: 7, left: 7, borderRadius: 6, paddingHorizontal: 5, paddingVertical: 1 },
  badgeText: { color: '#000', fontSize: 8, fontWeight: '900' },
  menu: { position: 'absolute', top: 8, right: 10, padding: 4 },
  menuText: { color: C.dim, fontSize: 18, fontWeight: '900' },
});
