import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { WEB_APP_URL } from '../config/env';

WebBrowser.maybeCompleteAuthSession();

export type GoogleBridgeMode = 'login' | 'register' | 'reset';

export interface GoogleBridgeResult {
  cancelled?: boolean;
  idToken?: string;
  error?: string;
}

function parseParamsFromCallbackUrl(url: string): Record<string, string> {
  const out: Record<string, string> = {};
  const hashIdx = url.indexOf('#');
  const queryIdx = url.indexOf('?');

  const collect = (raw: string) => {
    for (const part of raw.split('&')) {
      if (!part) continue;
      const eq = part.indexOf('=');
      if (eq === -1) continue;
      const k = decodeURIComponent(part.slice(0, eq));
      const v = decodeURIComponent(part.slice(eq + 1));
      out[k] = v;
    }
  };

  if (queryIdx !== -1) {
    const end = hashIdx !== -1 && hashIdx > queryIdx ? hashIdx : url.length;
    collect(url.slice(queryIdx + 1, end));
  }
  if (hashIdx !== -1) {
    collect(url.slice(hashIdx + 1));
  }
  return out;
}

/**
 * Ouvre la passerelle OAuth Google sécurisée hébergée sur https://marketsim-2jp.pages.dev/mobile-google-auth
 * dans un Chrome Custom Tab, puis renvoie directement le jeton Google `idToken` dans l'app mobile
 * (fonctionne à l'identique dans Expo Go et dans l'APK Android final).
 */
export async function launchGoogleAuthBridge(
  mode: GoogleBridgeMode
): Promise<GoogleBridgeResult> {
  const redirectUrl = Linking.createURL('auth-callback');
  const authUrl = `${WEB_APP_URL}/mobile-google-auth?mode=${encodeURIComponent(
    mode
  )}&redirect=${encodeURIComponent(redirectUrl)}`;

  const result = await WebBrowser.openAuthSessionAsync(authUrl, redirectUrl);

  if (result.type === 'cancel' || result.type === 'dismiss') {
    return { cancelled: true };
  }

  if (result.type === 'success' && result.url) {
    const params = parseParamsFromCallbackUrl(result.url);
    if (params.error) {
      return { error: params.error };
    }
    if (params.idToken) {
      return { idToken: params.idToken };
    }
    return { error: 'Aucun jeton Google reçu. Vérifiez que la nouvelle version web est déployée.' };
  }

  return { error: 'La fenêtre Google OAuth a été interrompue.' };
}
