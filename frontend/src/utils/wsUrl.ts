/**
 * Résout l'URL du broker WebSocket STOMP en production comme en développement local.
 *
 * Ordre de priorité :
 * 1. Variable explicite `VITE_WS_URL` (ex: wss://marketsim-api.onrender.com/ws)
 * 2. Dérivation automatique depuis `VITE_API_URL` (https://... -> wss://.../ws)
 * 3. Fallback développement local : ws(s)://<hostname>:8081/ws
 *
 * Si la page courante est chargée en HTTPS, tout schéma `ws://` est automatiquement
 * promu en `wss://` pour éviter les blocages mixed-content.
 */
export function resolveWsUrl(): string {
  const isHttpsPage =
    typeof window !== 'undefined' && window.location.protocol === 'https:';

  const upgradeIfHttps = (url: string): string => {
    if (isHttpsPage && url.startsWith('ws://')) {
      return `wss://${url.slice('ws://'.length)}`;
    }
    return url;
  };

  const explicitWs = (import.meta.env.VITE_WS_URL as string | undefined)?.trim();
  if (explicitWs) {
    return upgradeIfHttps(explicitWs.replace(/\/+$/, ''));
  }

  const apiBase = (import.meta.env.VITE_API_URL as string | undefined)?.trim();
  if (apiBase) {
    const cleanBase = apiBase.replace(/\/+$/, '').replace(/\/api$/i, '');
    if (cleanBase.startsWith('https://')) {
      return `wss://${cleanBase.slice('https://'.length)}/ws`;
    }
    if (cleanBase.startsWith('http://')) {
      return upgradeIfHttps(`ws://${cleanBase.slice('http://'.length)}/ws`);
    }
    if (cleanBase.startsWith('wss://') || cleanBase.startsWith('ws://')) {
      const normalized = cleanBase.endsWith('/ws') ? cleanBase : `${cleanBase}/ws`;
      return upgradeIfHttps(normalized);
    }
  }

  const protocol = isHttpsPage ? 'wss:' : 'ws:';
  const host =
    (typeof window !== 'undefined' && window.location.hostname) || 'localhost';
  return `${protocol}//${host}:8081/ws`;
}
