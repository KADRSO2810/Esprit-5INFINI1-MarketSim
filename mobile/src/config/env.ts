const DEFAULT_API_URL = 'https://marketsim-api.onrender.com';
const DEFAULT_WS_URL = 'wss://marketsim-api.onrender.com/ws';
const DEFAULT_WEB_URL = 'https://marketsim-2jp.pages.dev';
const DEFAULT_GITHUB_REPO = 'KADRSO2810/Esprit-5INFINI1-MarketSim';

declare const __DEV__: boolean | undefined;

function trimTrailingSlash(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

const IS_DEV_RUNTIME = typeof __DEV__ !== 'undefined' ? Boolean(__DEV__) : false;

export const APP_ENV: 'development' | 'production' =
  process.env.EXPO_PUBLIC_APP_ENV === 'development' ||
  (IS_DEV_RUNTIME && process.env.EXPO_PUBLIC_APP_ENV !== 'production')
    ? 'development'
    : 'production';

function resolveSecureUrl(raw: string | undefined, fallback: string, requireHttpsInProd: boolean): string {
  const candidate = trimTrailingSlash(raw || fallback);
  if (!candidate) return fallback;
  if (requireHttpsInProd && APP_ENV === 'production' && /^http:\/\//i.test(candidate)) {
    throw new Error(
      `Configuration invalide en production : URL HTTP non chiffrée interdite (${candidate}). Utilisez HTTPS.`
    );
  }
  return candidate;
}

export const API_BASE_URL: string = resolveSecureUrl(
  process.env.EXPO_PUBLIC_API_URL,
  DEFAULT_API_URL,
  true
);

function resolveWsUrl(): string {
  const explicit = (process.env.EXPO_PUBLIC_WS_URL || '').trim();
  const candidate =
    explicit ||
    `${API_BASE_URL.replace(/^https:/i, 'wss:').replace(/^http:/i, 'ws:')}/ws` ||
    DEFAULT_WS_URL;

  if (APP_ENV === 'production' && /^ws:\/\//i.test(candidate)) {
    throw new Error(
      `Configuration invalide en production : WebSocket WS non chiffré interdit (${candidate}). Utilisez WSS.`
    );
  }
  return candidate;
}

export const WS_URL: string = resolveWsUrl();

export const WEB_APP_URL: string = resolveSecureUrl(
  process.env.EXPO_PUBLIC_WEB_URL,
  DEFAULT_WEB_URL,
  true
);

export const GITHUB_REPO: string = (
  process.env.EXPO_PUBLIC_GITHUB_REPO || DEFAULT_GITHUB_REPO
).trim();
