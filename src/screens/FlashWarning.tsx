import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { C } from '../theme';

/** Shown once before the first strobe mode: fast flashing can trigger seizures. */
export function FlashWarning({ visible, onAccept, onCancel }: { visible: boolean; onAccept: () => void; onCancel: () => void }) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.icon}>⚠️</Text>
          <Text style={styles.title}>Flashing lights</Text>
          <Text style={styles.body}>
            Disco and Emergency mode flash the screen and the flashlight rapidly. This can trigger seizures in people with
            photosensitive epilepsy. Don't point the flashlight at anyone's eyes.
          </Text>
          <Pressable style={[styles.btn, { backgroundColor: C.red }]} onPress={onAccept}>
            <Text style={styles.btnText}>I understand</Text>
          </Pressable>
          <Pressable style={styles.btn} onPress={onCancel}>
            <Text style={[styles.btnText, { color: C.dim }]}>Cancel</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  card: { backgroundColor: C.panel, borderRadius: 22, padding: 24, width: '100%', maxWidth: 380 },
  icon: { fontSize: 40, textAlign: 'center' },
  title: { color: C.text, fontSize: 22, fontWeight: '800', textAlign: 'center', marginVertical: 8 },
  body: { color: C.dim, fontSize: 15, lineHeight: 21, textAlign: 'center', marginBottom: 18 },
  btn: { borderRadius: 14, paddingVertical: 14, alignItems: 'center', marginTop: 8 },
  btnText: { color: '#fff', fontWeight: '800', fontSize: 16 },
});
