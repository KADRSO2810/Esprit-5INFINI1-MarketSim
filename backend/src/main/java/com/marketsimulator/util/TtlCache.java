package com.marketsimulator.util;

import java.time.Duration;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Cache mémoire ultra-léger, borné et thread-safe avec TTL par entrée (zéro dépendance externe).
 * Optimisé pour les petits conteneurs gratuits (Render 512 Mo RAM).
 */
public final class TtlCache<K, V> {

    private record Entry<V>(V value, long expiresAtMs) {}

    private final ConcurrentHashMap<K, Entry<V>> store = new ConcurrentHashMap<>();
    private final int maxSize;
    private final long ttlMs;

    public TtlCache(int maxSize, Duration ttl) {
        this.maxSize = Math.max(16, maxSize);
        this.ttlMs = Math.max(100L, ttl.toMillis());
    }

    public V getIfPresent(K key) {
        if (key == null) return null;
        Entry<V> entry = store.get(key);
        if (entry == null) return null;
        if (System.currentTimeMillis() >= entry.expiresAtMs()) {
            store.remove(key, entry);
            return null;
        }
        return entry.value();
    }

    public void put(K key, V value) {
        if (key == null || value == null) return;
        long now = System.currentTimeMillis();
        if (store.size() >= maxSize) {
            pruneExpired(now);
            if (store.size() >= maxSize) {
                // Éviction simple d'un sous-ensemble pour rester strictement borné en mémoire
                int toRemove = Math.max(1, maxSize / 5);
                for (K existingKey : store.keySet()) {
                    store.remove(existingKey);
                    if (--toRemove <= 0) break;
                }
            }
        }
        store.put(key, new Entry<>(value, now + ttlMs));
    }

    public void invalidate(K key) {
        if (key != null) {
            store.remove(key);
        }
    }

    public void invalidateAll() {
        store.clear();
    }

    private void pruneExpired(long now) {
        for (Map.Entry<K, Entry<V>> e : store.entrySet()) {
            if (now >= e.getValue().expiresAtMs()) {
                store.remove(e.getKey(), e.getValue());
            }
        }
    }
}
