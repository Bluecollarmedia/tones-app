/**
 * One siren button. Fires on finger-DOWN (not on release) for instant response.
 *  - tap: start, or restart from the top if already playing
 *  - hold: rapid-fire retrigger every 150ms; let go to stop
 *  - ··· : share / move / delete
 */
import { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import type { SirenDef } from '../audio/sirens';
import { R, T } from '../theme';
import { Glyph, Icon } from './ui';

const HOLD_MS = 250;

interface Props {
  name: string;
  def?: SirenDef;
  meta?: string;
  active: boolean;
  isNew?: boolean;
  accent: string;
  width: number;
  rapidMs: number;
  onTrigger: () => void;
  /** Called on each rapid-fire repeat while held. */
  onRepeat: () => void;
  onStop: () => void;
  onMenu?: () => void;
}

export function Tile({ name, def, meta, active, isNew, accent, width, rapidMs, onTrigger, onRepeat, onStop, onMenu }: Props) {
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

  const scale = press.interpolate({ inputRange: [0, 1], outputRange: [1, 0.95] });

  return (
    <Animated.View style={{ width, transform: [{ scale }] }}>
      <Pressable
        onPressIn={onPressIn}
        onPressOut={onPressOut}
        style={[
          styles.card,
          active && { borderColor: accent, backgroundColor: T.elevated, shadowColor: accent, shadowOpacity: 0.35, shadowRadius: 12, shadowOffset: { width: 0, height: 0 } },
        ]}
      >
        <View style={styles.top}>
          <Glyph def={def} color={active ? accent : T.muted} />
          {isNew && !active ? <Text style={[styles.new, { color: accent }]}>NEW</Text> : null}
        </View>
        <View>
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={styles.name}>
            {name}
          </Text>
          {meta ? <Text style={styles.meta}>{meta}</Text> : null}
        </View>
      </Pressable>
      {onMenu && (
        <Pressable onPress={onMenu} hitSlop={12} style={styles.menu}>
          <Icon name="more" size={16} color={T.muted} />
        </Pressable>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    height: 82,
    borderRadius: R.tile,
    backgroundColor: T.surface,
    borderWidth: 1,
    borderColor: T.border,
    paddingHorizontal: 12,
    paddingTop: 13,
    paddingBottom: 11,
    justifyContent: 'space-between',
  },
  top: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  new: { fontSize: 9, fontWeight: '800', letterSpacing: 0.8 },
  name: { color: T.text, fontSize: 13.5, fontWeight: '600', letterSpacing: -0.1 },
  meta: { color: T.muted, fontSize: 10.5, marginTop: 1 },
  menu: { position: 'absolute', top: 10, right: 10 },
});
