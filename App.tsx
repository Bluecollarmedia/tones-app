import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Modal } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { engine } from './src/audio/engine';
import { ALL_SIRENS } from './src/audio/sirens';
import { setHapticsEnabled, startHapticSync } from './src/haptics';
import { Board } from './src/screens/Board';
import { DiscoMode } from './src/screens/DiscoMode';
import { EmergencyMode } from './src/screens/EmergencyMode';
import { FlashWarning } from './src/screens/FlashWarning';
import { loadFlashOk, loadHapticsOn, saveFlashOk } from './src/store';

type Mode = 'disco' | 'emergency';

export default function App() {
  const [mode, setMode] = useState<Mode | null>(null);
  const [pending, setPending] = useState<Mode | null>(null);
  const [flashOk, setFlashOk] = useState(false);

  useEffect(() => {
    loadFlashOk().then(setFlashOk);
    loadHapticsOn().then(setHapticsEnabled);
    startHapticSync();
    // Pre-render every siren in the background so the first tap is instant.
    engine.warmUp(ALL_SIRENS.map((s) => s.id)).catch(() => {});
  }, []);

  const open = (m: Mode) => (flashOk ? setMode(m) : setPending(m));

  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <Board onDisco={() => open('disco')} onEmergency={() => open('emergency')} />

      <FlashWarning
        visible={pending !== null}
        onAccept={() => {
          saveFlashOk();
          setFlashOk(true);
          setMode(pending);
          setPending(null);
        }}
        onCancel={() => setPending(null)}
      />

      <Modal visible={mode !== null} animationType="fade" presentationStyle="fullScreen" onRequestClose={() => setMode(null)}>
        {mode === 'disco' && <DiscoMode onExit={() => setMode(null)} />}
        {mode === 'emergency' && <EmergencyMode onExit={() => setMode(null)} />}
      </Modal>
    </SafeAreaProvider>
  );
}
