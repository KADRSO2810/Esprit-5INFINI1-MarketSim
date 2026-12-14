import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import type { MarketQuote, PortfolioSummary, PriceAlert, UserProfile } from '../types/models';

const TOKEN_KEY = 'marketsim_jwt_token';
const BIOMETRIC_KEY = 'marketsim_biometric_enabled';
const HAPTICS_KEY = 'marketsim_haptics_enabled';
const ALERTS_KEY = 'marketsim_price_alerts';
const CACHE_QUOTES_KEY = 'marketsim_cache_quotes';
const CACHE_SUMMARY_KEY = 'marketsim_cache_summary';
const CACHE_USER_KEY = 'marketsim_cache_user_profile';
const CACHE_WATCHLIST_KEY = 'marketsim_cache_watchlist';

// Stockage matériel sécurisé (Android Keystore / iOS Keychain)
export async function saveAuthToken(token: string): Promise<void> {
  if (Platform.OS === 'web') {
    await AsyncStorage.setItem(TOKEN_KEY, token);
    return;
  }
  await SecureStore.setItemAsync(TOKEN_KEY, token, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
}

export async function getAuthToken(): Promise<string | null> {
  if (Platform.OS === 'web') {
    return AsyncStorage.getItem(TOKEN_KEY);
  }
  try {
    return await SecureStore.getItemAsync(TOKEN_KEY);
  } catch {
    return null;
  }
}

export async function clearAuthToken(): Promise<void> {
  if (Platform.OS === 'web') {
    await AsyncStorage.removeItem(TOKEN_KEY);
    return;
  }
  try {
    await SecureStore.deleteItemAsync(TOKEN_KEY);
  } catch {
    // ignore cleanup error
  }
}

// Préférences utilisateur
export async function getBiometricPreference(): Promise<boolean> {
  const val = await AsyncStorage.getItem(BIOMETRIC_KEY);
  return val === 'true';
}

export async function setBiometricPreference(enabled: boolean): Promise<void> {
  await AsyncStorage.setItem(BIOMETRIC_KEY, enabled ? 'true' : 'false');
}

export async function getHapticsPreference(): Promise<boolean> {
  const val = await AsyncStorage.getItem(HAPTICS_KEY);
  return val !== 'false'; // Activé par défaut
}

export async function setHapticsPreference(enabled: boolean): Promise<void> {
  await AsyncStorage.setItem(HAPTICS_KEY, enabled ? 'true' : 'false');
}

// Alertes de prix locales
export async function loadPriceAlerts(): Promise<PriceAlert[]> {
  try {
    const raw = await AsyncStorage.getItem(ALERTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function savePriceAlerts(alerts: PriceAlert[]): Promise<void> {
  await AsyncStorage.setItem(ALERTS_KEY, JSON.stringify(alerts));
}

// Cache hors-ligne léger (dernières cotations & résumé portefeuille)
export async function saveCachedQuotes(quotes: MarketQuote[]): Promise<void> {
  try {
    await AsyncStorage.setItem(
      CACHE_QUOTES_KEY,
      JSON.stringify({ savedAt: Date.now(), quotes: quotes.slice(0, 40) })
    );
  } catch {
    // ignore cache error
  }
}

export async function loadCachedQuotes(): Promise<{ savedAt: number; quotes: MarketQuote[] } | null> {
  try {
    const raw = await AsyncStorage.getItem(CACHE_QUOTES_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export async function saveCachedSummary(summary: PortfolioSummary): Promise<void> {
  try {
    await AsyncStorage.setItem(
      CACHE_SUMMARY_KEY,
      JSON.stringify({ savedAt: Date.now(), summary })
    );
  } catch {
    // ignore cache error
  }
}

export async function loadCachedSummary(): Promise<{ savedAt: number; summary: PortfolioSummary } | null> {
  try {
    const raw = await AsyncStorage.getItem(CACHE_SUMMARY_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

// Cache profil utilisateur pour démarrage instantané (< 100 ms) sans attendre Render Free
export async function saveCachedUserProfile(profile: UserProfile): Promise<void> {
  try {
    await AsyncStorage.setItem(CACHE_USER_KEY, JSON.stringify(profile));
  } catch {
    // ignore cache error
  }
}

export async function loadCachedUserProfile(): Promise<UserProfile | null> {
  try {
    const raw = await AsyncStorage.getItem(CACHE_USER_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as UserProfile;
  } catch {
    return null;
  }
}

export async function clearCachedUserProfile(): Promise<void> {
  try {
    await AsyncStorage.removeItem(CACHE_USER_KEY);
  } catch {
    // ignore cleanup error
  }
}

export async function saveCachedWatchlist(symbols: string[]): Promise<void> {
  try {
    await AsyncStorage.setItem(CACHE_WATCHLIST_KEY, JSON.stringify(symbols));
  } catch {
    // ignore cache error
  }
}

export async function loadCachedWatchlist(): Promise<string[] | null> {
  try {
    const raw = await AsyncStorage.getItem(CACHE_WATCHLIST_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}
