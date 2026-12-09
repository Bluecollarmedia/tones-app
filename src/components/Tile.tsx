/**
 * One siren key. Fires on finger-DOWN (not on release) for instant response.
 *  - tap: start, or restart from the top if already playing
 *  - hold: rapid-fire retrigger every 150ms; let go to stop
 *  - ··· : share / move / delete
 */
import { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { HW } from '../theme';
import { Key, MONO } from './hw';

const HOLD_MS = 250;
const RAPID_MS = 150;

interface Props {
  name: string;
  active: boolean;
  isNew?: boolean;
  led: string;
  width: number;
  onTrigger: () => void;
  onStop: () => void;
  onMenu: () => void;
}

export function Tile({ name, active, isNew, led, width, onTrigger, onStop, onMenu }: Props) {
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rapid = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(
    () => () => {
      if (holdTimer.current) clearTimeout(holdTimer.current);
      if (rapid.current) clearInterval(rapid.current);
    },
    [],
  );

  const onPressIn = () => {
    onTrigger();
    holdTimer.current = setTimeout(() => {
      holdTimer.current = null;
      rapid.current = setInterval(onTrigger, RAPID_MS);
    }, HOLD_MS);
  };

  const onPressOut = () => {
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

  return (
    <View style={{ width, padding: 4 }}>
      <Key label={name} lit={active} led={led} height={70} sub={isNew ? 'new' : undefined} onPressIn={onPressIn} onPressOut={onPressOut} />
      <Pressable onPress={onMenu} hitSlop={8} style={styles.menu}>
        <Text style={styles.menuText}>···</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  menu: { position: 'absolute', top: 9, right: 11, paddingHorizontal: 3 },
  menuText: { color: HW.dim, fontSize: 12, fontFamily: MONO, fontWeight: '900', letterSpacing: -1 },
});
