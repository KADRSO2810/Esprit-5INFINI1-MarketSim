package com.marketsimulator.service;

import com.marketsimulator.domain.MarketCandle;
import com.marketsimulator.repository.MarketCandleRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Agrégateur de bougies 1 minute EN MÉMOIRE (O(1) par tick) avec flush DB léger toutes les 60 s.
 * Remplace l'ancien scan SQL de 50-100 requêtes toutes les 10 s qui saturait TiDB Cloud et le CPU.
 */
@Service
@Slf4j
@RequiredArgsConstructor
public class LiveCandleAggregatorService {

    private final MarketCandleRepository candleRepository;

    private record CandleKey(String symbol, long bucketSec) {}

    private static final class CandleAccumulator {
        BigDecimal open;
        BigDecimal high;
        BigDecimal low;
        BigDecimal close;
        long ticks;
        boolean dirty;

        CandleAccumulator(BigDecimal price) {
            this.open = price;
            this.high = price;
            this.low = price;
            this.close = price;
            this.ticks = 1;
            this.dirty = true;
        }

        synchronized void update(BigDecimal price) {
            if (price.compareTo(high) > 0) high = price;
            if (price.compareTo(low) < 0) low = price;
            close = price;
            ticks++;
            dirty = true;
        }

        synchronized Snapshot consumeIfDirty() {
            if (!dirty) return null;
            dirty = false;
            return new Snapshot(open, high, low, close, ticks);
        }
    }

    private record Snapshot(BigDecimal open, BigDecimal high, BigDecimal low, BigDecimal close, long ticks) {}

    private final Map<CandleKey, CandleAccumulator> memoryBuckets = new ConcurrentHashMap<>();

    /**
     * Appelé en O(1) depuis MarketDataIngestionService à chaque tick live reçu.
     * Zéro accès base de données, zéro blocage du thread WebSocket.
     */
    public void recordTick(String rawSymbol, BigDecimal price, Instant ts) {
        if (rawSymbol == null || price == null || price.compareTo(BigDecimal.ZERO) <= 0) {
            return;
        }
        String symbol = rawSymbol.trim().toUpperCase();
        long epochSec = (ts != null ? ts : Instant.now()).getEpochSecond();
        long bucketSec = (epochSec / 60) * 60;

        CandleKey key = new CandleKey(symbol, bucketSec);
        CandleAccumulator acc = memoryBuckets.get(key);
        if (acc == null) {
            CandleAccumulator created = new CandleAccumulator(price);
            CandleAccumulator raced = memoryBuckets.putIfAbsent(key, created);
            if (raced != null) {
                raced.update(price);
            }
        } else {
            acc.update(price);
        }
    }

    /**
     * Persiste uniquement les bougies 1 minute ayant réellement évolué, toutes les 60 s,
     * en mode batch sans maintenir une longue transaction ouverte sur le pool Hikari.
     */
    @Scheduled(fixedDelayString = "${app.market.candle-flush-ms:60000}", initialDelay = 45000)
    public void aggregateLiveCandles() {
        if (memoryBuckets.isEmpty()) {
            return;
        }

        long currentMinuteStart = (Instant.now().getEpochSecond() / 60) * 60;
        long pruneBeforeSec = currentMinuteStart - 180; // Conserver 3 minutes glissantes max en RAM

        List<MarketCandle> toSave = new ArrayList<>();

        for (Map.Entry<CandleKey, CandleAccumulator> entry : memoryBuckets.entrySet()) {
            CandleKey key = entry.getKey();
            CandleAccumulator acc = entry.getValue();

            if (key.bucketSec() < pruneBeforeSec) {
                memoryBuckets.remove(key, acc);
                continue;
            }

            Snapshot snap = acc.consumeIfDirty();
            if (snap == null) {
                continue;
            }

            // Ignorer les buckets figés 0-mouvement avec 1 seul tick
            if (snap.ticks() <= 1 && snap.high().compareTo(snap.low()) == 0) {
                continue;
            }

            try {
                Instant bucketTs = Instant.ofEpochSecond(key.bucketSec());
                Optional<MarketCandle> existing = candleRepository.findBySymbolAndResolutionAndTs(
                        key.symbol(), "1", bucketTs);
                if (existing.isPresent()) {
                    MarketCandle c = existing.get();
                    if (snap.high().compareTo(c.getHigh()) > 0) c.setHigh(snap.high());
                    if (snap.low().compareTo(c.getLow()) < 0) c.setLow(snap.low());
                    c.setClose(snap.close());
                    c.setVolume(BigDecimal.valueOf(snap.ticks()));
                    toSave.add(c);
                } else {
                    toSave.add(MarketCandle.builder()
                            .symbol(key.symbol())
                            .resolution("1")
                            .ts(bucketTs)
                            .open(snap.open())
                            .high(snap.high())
                            .low(snap.low())
                            .close(snap.close())
                            .volume(BigDecimal.valueOf(snap.ticks()))
                            .build());
                }
            } catch (Exception ex) {
                log.debug("[CANDLE AGG] Ignoré pour {} : {}", key.symbol(), ex.getMessage());
            }
        }

        if (!toSave.isEmpty()) {
            try {
                candleRepository.saveAll(toSave);
            } catch (Exception ex) {
                log.debug("[CANDLE AGG] Erreur batch save ({} bougies) : {}", toSave.size(), ex.getMessage());
            }
        }
    }
}
