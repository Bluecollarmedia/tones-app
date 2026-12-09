import { LinearGradient } from 'expo-linear-gradient';
import { Modal, StyleSheet, Text, View } from 'react-native';
import { Glass, Icon, Pill } from '../components/ui';
import { T } from '../theme';

/** Shown once before the first strobe mode: fast flashing can trigger seizures. */
export function FlashWarning({ visible, onAccept, onCancel }: { visible: boolean; onAccept: () => void; onCancel: () => void }) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <Glass style={styles.card} radius={28}>
          <View style={styles.inner}>
            <View style={styles.badge}>
              <LinearGradient colors={[T.red, T.purple]} style={[StyleSheet.absoluteFill, { borderRadius: 30 }]} />
              <Icon name="alert" size={28} color="#fff" />
            </View>
            <Text style={styles.title}>Flashing lights</Text>
            <Text style={styles.body}>
              Disco and Emergency flash the screen and the flashlight rapidly. This can trigger seizures in people with photosensitive epilepsy.
              Don't point the flashlight at anyone's eyes.
            </Text>
            <Pill label="I understand" grad={[T.red, T.purple]} glow={T.red} height={52} onPress={onAccept} style={{ alignSelf: 'stretch' }} />
            <Pill label="Cancel" height={48} onPress={onCancel} style={{ alignSelf: 'stretch', marginTop: 8 }} textColor={T.dim2} />
          </View>
        </Glass>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  card: { width: '100%', maxWidth: 380 },
  inner: { padding: 24, alignItems: 'center' },
  badge: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center', shadowColor: T.red, shadowOpacity: 0.8, shadowRadius: 20 },
  title: { color: T.text, fontSize: 22, fontWeight: '700', marginTop: 14 },
  body: { color: T.dim2, fontSize: 15, lineHeight: 21, textAlign: 'center', marginTop: 8, marginBottom: 20 },
});
