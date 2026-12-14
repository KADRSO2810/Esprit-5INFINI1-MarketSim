import { API_BASE_URL } from '../config/env';
import type { ModerationNotice } from '../types/models';

export interface ApiResponse<T> {
  data: T;
  status: number;
}

export class ApiHttpError extends Error {
  status?: number;
  code?: string;
  data?: Record<string, unknown>;
  isNetworkError: boolean;
  isTimeout: boolean;

  constructor(
    message: string,
    opts?: {
      status?: number;
      code?: string;
      data?: Record<string, unknown>;
      isNetworkError?: boolean;
      isTimeout?: boolean;
    }
  ) {
    super(message);
    this.name = 'ApiHttpError';
    this.status = opts?.status;
    this.code = opts?.code;
    this.data = opts?.data;
    this.isNetworkError = Boolean(opts?.isNetworkError);
    this.isTimeout = Boolean(opts?.isTimeout);
  }
}

let memoryToken: string | null = null;
let authInvalidatedHandler: ((notice: ModerationNotice) => void) | null = null;
let serverWakingHandler: ((waking: boolean) => void) | null = null;
let serverStatusHandler: ((status: 'online' | 'waking' | 'offline') => void) | null = null;
let slowRequestsInFlight = 0;

export function setApiAccessToken(token: string | null): void {
  memoryToken = token;
}

export function setAuthInvalidatedHandler(
  handler: ((notice: ModerationNotice) => void) | null
): void {
  authInvalidatedHandler = handler;
}

export function setServerWakingHandler(handler: ((waking: boolean) => void) | null): void {
  serverWakingHandler = handler;
}

export function setServerStatusHandler(
  handler: ((status: 'online' | 'waking' | 'offline') => void) | null
): void {
  serverStatusHandler = handler;
}

function buildUrl(
  path: string,
  params?: Record<string, string | number | boolean | null | undefined>
): string {
  const full = path.startsWith('http') ? path : `${API_BASE_URL}${path}`;
  if (!params) return full;
  const pairs: string[] = [];
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null) {
      pairs.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
    }
  }
  if (!pairs.length) return full;
  return `${full}${full.includes('?') ? '&' : '?'}${pairs.join('&')}`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function computeBackoffMs(attempt: number): number {
  const base = 2000 * Math.pow(2, attempt); // 2s, 4s, 8s
  const jitter = Math.floor(Math.random() * 600);
  return Math.min(12_000, base + jitter);
}

async function rawFetch<T>(
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  path: string,
  body?: unknown,
  options?: {
    params?: Record<string, string | number | boolean | null | undefined>;
    timeoutMs?: number;
    maxRetries?: number;
  }
): Promise<ApiResponse<T>> {
  const url = buildUrl(path, options?.params);
  const timeoutMs = options?.timeoutMs ?? 90_000;
  const maxRetries = options?.maxRetries ?? (method === 'GET' ? 2 : 1);

  let markedSlow = false;
  const slowTimer = setTimeout(() => {
    markedSlow = true;
    slowRequestsInFlight += 1;
    serverWakingHandler?.(true);
    serverStatusHandler?.('waking');
  }, 3500);

  const clearSlow = () => {
    clearTimeout(slowTimer);
    if (markedSlow) {
      markedSlow = false;
      slowRequestsInFlight = Math.max(0, slowRequestsInFlight - 1);
      if (slowRequestsInFlight === 0) {
        serverWakingHandler?.(false);
      }
    }
  };

  try {
    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const headers: Record<string, string> = {
          Accept: 'application/json',
        };
        if (body !== undefined) {
          headers['Content-Type'] = 'application/json';
        }
        if (memoryToken) {
          headers.Authorization = `Bearer ${memoryToken}`;
        }

        const res = await fetch(url, {
          method,
          headers,
          body: body !== undefined ? JSON.stringify(body) : undefined,
          signal: controller.signal,
        });
        clearTimeout(timeoutId);

        const rawText = await res.text();
        const looksLikeHtml =
          /^\s*<(?:!doctype|html|head|body|h1|div|center)\b/i.test(rawText) ||
          /<html[\s>]/i.test(rawText);
        let parsed: Record<string, unknown> | unknown = null;
        if (rawText && !looksLikeHtml) {
          try {
            parsed = JSON.parse(rawText);
          } catch {
            parsed = { message: rawText.slice(0, 240) };
          }
        } else if (looksLikeHtml) {
          const friendly =
            res.status === 502 || res.status === 503 || res.status === 504
              ? 'Le serveur MarketSim est en cours de réveil. Patientez quelques secondes et réessayez.'
              : res.status === 404
                ? 'Ressource introuvable sur le serveur (HTTP 404).'
                : `Réponse inattendue du serveur (HTTP ${res.status}). Réessayez dans un instant.`;
          parsed = { message: friendly };
        }

        // Render Free renvoie parfois 502/503/504 ou une page HTML pendant le démarrage (backoff exponentiel)
        if (
          (res.status === 502 || res.status === 503 || res.status === 504 || (looksLikeHtml && !res.ok)) &&
          attempt < maxRetries
        ) {
          serverWakingHandler?.(true);
          serverStatusHandler?.('waking');
          await sleep(computeBackoffMs(attempt));
          continue;
        }

        if (res.ok) {
          serverStatusHandler?.('online');
          return { data: parsed as T, status: res.status };
        }

        const errObj = (parsed && typeof parsed === 'object' ? parsed : {}) as {
          code?: string;
          message?: string;
          reason?: string;
          bannedUntil?: string;
          error?: string;
        };
        const isAuthEndpoint = path.includes('/api/auth/');

        if (!isAuthEndpoint && memoryToken) {
          if (res.status === 403 && errObj.code === 'ACCOUNT_BANNED') {
            authInvalidatedHandler?.({
              type: 'ACCOUNT_BANNED',
              message:
                errObj.message ||
                'Votre compte MarketSim a été suspendu par un administrateur.',
              reason: errObj.reason,
              bannedUntil: errObj.bannedUntil ?? null,
            });
          } else if (res.status === 401 && errObj.code === 'SESSION_KICKED') {
            authInvalidatedHandler?.({
              type: 'SESSION_KICKED',
              message:
                errObj.message ||
                'Votre session a été déconnectée par un administrateur. Veuillez vous reconnecter.',
              reason: errObj.reason,
            });
          } else if (res.status === 401) {
            authInvalidatedHandler?.({
              type: 'SESSION_EXPIRED',
              message: 'Votre session a expiré. Veuillez vous reconnecter.',
            });
          }
        }

        throw new ApiHttpError(
          errObj.message || errObj.error || `Erreur serveur (HTTP ${res.status})`,
          {
            status: res.status,
            code: errObj.code,
            data: errObj as Record<string, unknown>,
          }
        );
      } catch (err) {
        clearTimeout(timeoutId);
        if (err instanceof ApiHttpError) {
          throw err;
        }
        const isAbort = err instanceof Error && err.name === 'AbortError';
        if (!isAbort && attempt < maxRetries) {
          serverWakingHandler?.(true);
          serverStatusHandler?.('waking');
          await sleep(computeBackoffMs(attempt));
          continue;
        }
        serverStatusHandler?.('offline');
        throw new ApiHttpError(
          isAbort
            ? 'Le serveur Render est encore en cours de réveil. Patientez quelques secondes et réessayez.'
            : 'Impossible de joindre le serveur MarketSim. Vérifiez votre connexion Internet ou attendez le réveil du serveur.',
          {
            isNetworkError: !isAbort,
            isTimeout: isAbort,
          }
        );
      }
    }

    throw new ApiHttpError('Serveur temporairement indisponible.', { isNetworkError: true });
  } finally {
    clearSlow();
  }
}

export const apiClient = {
  get: <T>(
    path: string,
    config?: { params?: Record<string, string | number | boolean | null | undefined>; timeoutMs?: number }
  ) => rawFetch<T>('GET', path, undefined, config),
  post: <T>(
    path: string,
    data?: unknown,
    config?: { params?: Record<string, string | number | boolean | null | undefined>; timeoutMs?: number }
  ) => rawFetch<T>('POST', path, data, config),
  put: <T>(
    path: string,
    data?: unknown,
    config?: { params?: Record<string, string | number | boolean | null | undefined>; timeoutMs?: number }
  ) => rawFetch<T>('PUT', path, data, config),
  delete: <T = void>(
    path: string,
    config?: { params?: Record<string, string | number | boolean | null | undefined>; timeoutMs?: number }
  ) => rawFetch<T>('DELETE', path, undefined, config),
};

function sanitizeErrorMessage(msg: string, fallback: string): string {
  const trimmed = msg.trim();
  if (!trimmed) return fallback;
  if (
    /<(?:!doctype|html|head|body|title|h1|div|script|style)\b/i.test(trimmed) ||
    trimmed.includes('</html>')
  ) {
    return 'Le serveur MarketSim est momentanément en cours de réveil ou indisponible. Patientez quelques secondes et réessayez.';
  }
  return trimmed;
}

export function extractApiError(
  err: unknown,
  fallback = 'Une erreur réseau est survenue.'
): string {
  if (err instanceof ApiHttpError && err.message) {
    return sanitizeErrorMessage(err.message, fallback);
  }
  if (err instanceof Error && err.message) {
    return sanitizeErrorMessage(err.message, fallback);
  }
  return fallback;
}
