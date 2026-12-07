/**
 * Rate Rush haptics (phase 4): a light tap when you answer a card, a success
 * buzz when a round ends. Phones only; never throws (some devices have no
 * haptic engine, and the OS setting can turn them off).
 */
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

const onPhone = () => Platform.OS === 'ios' || Platform.OS === 'android';

export function tapHaptic(): void {
  if (!onPhone()) return;
  Haptics.selectionAsync().catch(() => undefined);
}

export function successHaptic(): void {
  if (!onPhone()) return;
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
}
