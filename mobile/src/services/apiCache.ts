import AsyncStorage from '@react-native-async-storage/async-storage';

interface CacheEntry<T> {
  data: T;
  savedAt: number;
}

const STORAGE_PREFIX = 'ms_swr_v1:';
const memoryCache = new Map<string, CacheEntry<unknown>>();
const inflightRequests = new Map<string, Promise<unknown>>();
const persistedKeys = new Set<string>();

/**
 * Lecture synchrone (0 ms) depuis la RAM pour hydrater un écran avant même le 1er rendu.
 */
export function getCachedSync<T>(key: string, maxAgeMs?: number): T | null {
  const entry = memoryCache.get(key) as CacheEntry<T> | undefined;
  if (!entry) return null;
  if (maxAgeMs !== undefined && Date.now() - entry.savedAt > maxAgeMs) {
    return null;
  }
  return entry.data;
}

/**
 * Lecture asynchrone RAM → Disque (AsyncStorage), avec promotion immédiate en RAM.
 */
export async function getCachedAsync<T>(key: string, maxAgeMs?: number): Promise<T | null> {
  const mem = getCachedSync<T>(key, maxAgeMs);
  if (mem !== null) return mem;

  try {
    const raw = await AsyncStorage.getItem(`${STORAGE_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEntry<T>;
    if (!parsed || typeof parsed.savedAt !== 'number') return null;
    if (maxAgeMs !== undefined && Date.now() - parsed.savedAt > maxAgeMs) {
      return null;
    }
    memoryCache.set(key, parsed);
    persistedKeys.add(key);
    return parsed.data;
  } catch {
    return null;
  }
}

export function setCache<T>(key: string, data: T, persist = false): void {
  const entry: CacheEntry<T> = { data, savedAt: Date.now() };
  memoryCache.set(key, entry);
  if (persist) {
    persistedKeys.add(key);
    void AsyncStorage.setItem(`${STORAGE_PREFIX}${key}`, JSON.stringify(entry)).catch(() => {});
  }
}

export function invalidateCache(prefixOrKey: string): void {
  for (const k of Array.from(memoryCache.keys())) {
    if (k === prefixOrKey || k.startsWith(prefixOrKey)) {
      memoryCache.delete(k);
    }
  }
  for (const k of Array.from(persistedKeys)) {
    if (k === prefixOrKey || k.startsWith(prefixOrKey)) {
      persistedKeys.delete(k);
      void AsyncStorage.removeItem(`${STORAGE_PREFIX}${k}`).catch(() => {});
    }
  }
}

/**
 * Purge totale lors de la déconnexion (évite toute fuite entre deux comptes).
 */
export async function clearAllApiCache(): Promise<void> {
  memoryCache.clear();
  inflightRequests.clear();
  try {
    const allKeys = await AsyncStorage.getAllKeys();
    const toRemove = allKeys.filter((k) => k.startsWith(STORAGE_PREFIX));
    if (toRemove.length > 0) {
      await AsyncStorage.multiRemove(toRemove);
    }
  } catch {
    // non-fatal
  }
  persistedKeys.clear();
}

/**
 * Exécute un appel API avec :
 * 1) Retour immédiat du cache frais si dans `freshTtlMs` (sauf `forceRefresh`)
 * 2) Déduplication des requêtes simultanées identiques (`inflightRequests`)
 * 3) Mise en cache RAM + disque optionnelle (`persist`)
 */
export async function cachedFetch<T>(
  key: string,
  fetcher: () => Promise<T>,
  options?: {
    freshTtlMs?: number;
    persist?: boolean;
    forceRefresh?: boolean;
  }
): Promise<T> {
  const freshTtlMs = options?.freshTtlMs ?? 30_000;
  const persist = options?.persist ?? false;
  const forceRefresh = options?.forceRefresh ?? false;

  if (!forceRefresh && freshTtlMs > 0) {
    const memHit = getCachedSync<T>(key, freshTtlMs);
    if (memHit !== null) return memHit;

    if (persist) {
      const diskHit = await getCachedAsync<T>(key, freshTtlMs);
      if (diskHit !== null) return diskHit;
    }
  }

  const existing = inflightRequests.get(key) as Promise<T> | undefined;
  if (existing) {
    return existing;
  }

  const promise = fetcher()
    .then((data) => {
      setCache(key, data, persist);
      return data;
    })
    .finally(() => {
      inflightRequests.delete(key);
    });

  inflightRequests.set(key, promise);
  return promise;
}
