import { Modal, StyleSheet, Text, View } from 'react-native';
import { Btn, Icon } from '../components/ui';
import { R, T } from '../theme';

/** Shown once before the first strobe mode: fast flashing can trigger seizures. */
export function FlashWarning({ visible, onAccept, onCancel }: { visible: boolean; onAccept: () => void; onCancel: () => void }) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.badge}>
            <Icon name="alert" size={24} color={T.red} />
          </View>
          <Text style={styles.title}>Flashing lights</Text>
          <Text style={styles.body}>
            Disco and Emergency flash the screen and the flashlight fast. This can trigger seizures in people with photosensitive epilepsy. Don't
            point the flashlight at anyone's eyes. You can pick a calmer light pattern in Studio.
          </Text>
          <Btn label="I understand" color={T.red} height={50} onPress={onAccept} style={{ alignSelf: 'stretch' }} />
          <Btn label="Cancel" color="transparent" textColor={T.muted} height={44} onPress={onCancel} style={{ alignSelf: 'stretch', marginTop: 4 }} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(4,5,8,0.8)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  card: { width: '100%', maxWidth: 380, backgroundColor: T.surface, borderRadius: R.player + 4, borderWidth: 1, borderColor: T.border, padding: 22, alignItems: 'center' },
  badge: { width: 52, height: 52, borderRadius: 26, backgroundColor: 'rgba(255,59,82,0.12)', alignItems: 'center', justifyContent: 'center' },
  title: { color: T.text, fontSize: 20, fontWeight: '700', marginTop: 14 },
  body: { color: T.muted, fontSize: 14, lineHeight: 20, textAlign: 'center', marginTop: 8, marginBottom: 20 },
});
