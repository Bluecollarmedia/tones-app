import { Modal, StyleSheet, Text, View } from 'react-native';
import { Hazard, Key, Lcd, MONO } from '../components/hw';
import { HW } from '../theme';

/** Shown once before the first strobe mode: fast flashing can trigger seizures. */
export function FlashWarning({ visible, onAccept, onCancel }: { visible: boolean; onAccept: () => void; onCancel: () => void }) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <Hazard style={styles.frame}>
          <View style={styles.card}>
            <Lcd lines={['! WARNING', 'STROBE / FLASHING LIGHTS']} />
            <Text style={styles.body}>
              Disco and Emergency mode flash the screen and the flashlight rapidly. This can trigger seizures in people with
              photosensitive epilepsy. Don't point the flashlight at anyone's eyes.
            </Text>
            <View style={styles.row}>
              <Key label="Cancel" height={48} style={{ flex: 1 }} onPress={onCancel} />
              <Key label="Acknowledge" led={HW.amber} lit height={48} style={{ flex: 1.4 }} onPress={onAccept} />
            </View>
          </View>
        </Hazard>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', alignItems: 'center', justifyContent: 'center', padding: 20 },
  frame: { width: '100%', maxWidth: 400 },
  card: { backgroundColor: HW.panel, borderRadius: 8, padding: 16 },
  body: { color: HW.label, fontFamily: MONO, fontSize: 12, lineHeight: 18, marginVertical: 16 },
  row: { flexDirection: 'row', gap: 8 },
});
