import * as LocalAuthentication from 'expo-local-authentication';
import { Platform } from 'react-native';

export interface BiometricCapability {
  available: boolean;
  label: string;
}

export async function getBiometricCapability(): Promise<BiometricCapability> {
  if (Platform.OS === 'web') {
    return { available: false, label: 'Biométrie indisponible sur le web' };
  }
  try {
    const hasHardware = await LocalAuthentication.hasHardwareAsync();
    const isEnrolled = await LocalAuthentication.isEnrolledAsync();
    if (!hasHardware || !isEnrolled) {
      return { available: false, label: 'Aucune empreinte / Face ID configurée' };
    }
    const types = await LocalAuthentication.supportedAuthenticationTypesAsync();
    const hasFace = types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION);
    const hasFinger = types.includes(LocalAuthentication.AuthenticationType.FINGERPRINT);
    const label = hasFinger && hasFace
      ? 'Empreinte digitale / Reconnaissance faciale'
      : hasFinger
        ? 'Empreinte digitale'
        : hasFace
          ? 'Reconnaissance faciale'
          : 'Biométrie système';
    return { available: true, label };
  } catch {
    return { available: false, label: 'Biométrie non détectée' };
  }
}

export async function authenticateWithBiometrics(
  promptMessage = 'Déverrouiller MarketSim Quant'
): Promise<boolean> {
  if (Platform.OS === 'web') return true;
  try {
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage,
      cancelLabel: 'Annuler',
      fallbackLabel: 'Utiliser le code',
      disableDeviceFallback: false,
    });
    return result.success;
  } catch {
    return false;
  }
}
