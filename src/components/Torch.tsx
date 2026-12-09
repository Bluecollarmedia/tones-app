/**
 * The iPhone flashlight, driven by a hidden 1-pixel camera view (that's how
 * iOS exposes the torch). Renders nothing visible.
 */
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useEffect } from 'react';
import { StyleSheet } from 'react-native';

export function Torch({ on }: { on: boolean }) {
  const [permission, request] = useCameraPermissions();

  useEffect(() => {
    if (permission && !permission.granted && permission.canAskAgain) request();
  }, [permission, request]);

  if (!permission?.granted) return null;
  return <CameraView style={styles.hidden} facing="back" enableTorch={on} animateShutter={false} />;
}

const styles = StyleSheet.create({
  hidden: { position: 'absolute', width: 1, height: 1, opacity: 0, left: -10, top: -10 },
});
