import * as Speech from 'expo-speech';
import { Platform } from 'react-native';

function stripMarkdown(text: string): string {
  return text
    .replace(/[#*_`>~]/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

export function stopSpeaking(): void {
  if (Platform.OS === 'web') return;
  try {
    void Speech.stop();
  } catch {
    // non-fatal
  }
}

export function speakFrench(
  rawText: string,
  options?: { rate?: number; onDone?: () => void; onError?: () => void }
): void {
  if (Platform.OS === 'web') {
    options?.onDone?.();
    return;
  }
  const clean = stripMarkdown(rawText).slice(0, 3200);
  if (!clean) {
    options?.onDone?.();
    return;
  }
  try {
    void Speech.stop();
    Speech.speak(clean, {
      language: 'fr-FR',
      rate: options?.rate ?? 1.0,
      pitch: 1.0,
      onDone: options?.onDone,
      onStopped: options?.onDone,
      onError: options?.onError ?? options?.onDone,
    });
  } catch {
    options?.onDone?.();
  }
}
