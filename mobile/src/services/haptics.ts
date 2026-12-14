import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

let hapticsEnabled = true;

export function setGlobalHapticsEnabled(enabled: boolean): void {
  hapticsEnabled = enabled;
}

export function isGlobalHapticsEnabled(): boolean {
  return hapticsEnabled;
}

export async function hapticTap(): Promise<void> {
  if (!hapticsEnabled || Platform.OS === 'web') return;
  try {
    await Haptics.selectionAsync();
  } catch {
    // non-fatal
  }
}

export async function hapticImpact(
  style: 'light' | 'medium' | 'heavy' = 'medium'
): Promise<void> {
  if (!hapticsEnabled || Platform.OS === 'web') return;
  try {
    const map = {
      light: Haptics.ImpactFeedbackStyle.Light,
      medium: Haptics.ImpactFeedbackStyle.Medium,
      heavy: Haptics.ImpactFeedbackStyle.Heavy,
    };
    await Haptics.impactAsync(map[style]);
  } catch {
    // non-fatal
  }
}

export async function hapticSuccess(): Promise<void> {
  if (!hapticsEnabled || Platform.OS === 'web') return;
  try {
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  } catch {
    // non-fatal
  }
}

export async function hapticWarning(): Promise<void> {
  if (!hapticsEnabled || Platform.OS === 'web') return;
  try {
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
  } catch {
    // non-fatal
  }
}

export async function hapticError(): Promise<void> {
  if (!hapticsEnabled || Platform.OS === 'web') return;
  try {
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
  } catch {
    // non-fatal
  }
}
