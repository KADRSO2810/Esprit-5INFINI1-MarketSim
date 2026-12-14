package com.marketsimulator.service.market;

import com.marketsimulator.domain.AssetClass;
import com.marketsimulator.domain.MarketAsset;
import com.marketsimulator.domain.MarketQuote;
import com.marketsimulator.dto.MarketQuoteDto;
import com.marketsimulator.repository.MarketAssetRepository;
import com.marketsimulator.repository.MarketQuoteRepository;
import com.marketsimulator.service.LiveCandleAggregatorService;
import com.marketsimulator.service.StopLossTakeProfitService;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Lazy;
import org.springframework.data.domain.PageRequest;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.stream.Collectors;

@Slf4j
@Service
@EnableScheduling
public class MarketDataIngestionService {

    private final List<MarketDataProvider> marketDataProviders;
    private final MarketAssetRepository assetRepository;
    private final MarketQuoteRepository quoteRepository;
    private final SimpMessagingTemplate messagingTemplate;
    private final StopLossTakeProfitService slTpService;

    @Autowired(required = false)
    @Lazy
    private LiveCandleAggregatorService liveCandleAggregatorService;

    public MarketDataIngestionService(
            List<MarketDataProvider> marketDataProviders,
            MarketAssetRepository assetRepository,
            MarketQuoteRepository quoteRepository,
            SimpMessagingTemplate messagingTemplate,
            @Lazy StopLossTakeProfitService slTpService) {
        this.marketDataProviders = marketDataProviders;
        this.assetRepository = assetRepository;
        this.quoteRepository = quoteRepository;
        this.messagingTemplate = messagingTemplate;
        this.slTpService = slTpService;
    }

    @Value("${app.market.default-watchlist:AAPL,MSFT,TSLA,NVDA,AMZN}")
    private String defaultWatchlistConfig;

    @Value("${app.market.stomp-throttle-ms:1500}")
    private long stompThrottleMs = 1500L;

    private static final long DB_PERSIST_THROTTLE_MS = 10_000L;
    private static final long SL_TP_EVAL_THROTTLE_MS = 2_000L;
    private static final int MAX_PERSISTENCE_BUFFER_SIZE = 2_000;

    private final Set<String> activeWatchlist = ConcurrentHashMap.newKeySet();
    private final Map<String, MarketQuoteDto> latestQuotes = new ConcurrentHashMap<>();
    private final Map<String, Long> lastBroadcastMs = new ConcurrentHashMap<>();
    private final Map<String, Long> lastPersistMs = new ConcurrentHashMap<>();
    private final Map<String, Long> lastSlTpEvalMs = new ConcurrentHashMap<>();
    private final Map<String, Long> missingQuoteLookupMs = new ConcurrentHashMap<>();
    private static final long MISSING_QUOTE_CACHE_MS = 60_000L;
    private final Queue<MarketQuote> persistenceBuffer = new ConcurrentLinkedQueue<>();
    private final ExecutorService slTpExecutor = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "sl-tp-eval-worker");
        t.setDaemon(true);
        return t;
    });

    @PreDestroy
    public void shutdownWorkers() {
        slTpExecutor.shutdownNow();
    }

    @PostConstruct
    public void init() {
        // Enregistrement du listener sur les cotations reçues de tous les providers
        for (MarketDataProvider provider : marketDataProviders) {
            provider.setQuoteListener(this::handleIncomingQuote);
        }

        // Chargement de la watchlist initiale
        List<String> initialSymbols = Arrays.stream(defaultWatchlistConfig.split(","))
                .map(String::trim)
                .map(String::toUpperCase)
                .filter(s -> !s.isBlank())
                .distinct()
                .toList();

        for (String sym : initialSymbols) {
            activeWatchlist.add(sym);
            for (MarketDataProvider provider : marketDataProviders) {
                provider.subscribe(sym);
            }
        }

        // Connexion aux flux de tous les providers (Finnhub & Binance)
        for (MarketDataProvider provider : marketDataProviders) {
            provider.connect();
        }

        // Pré-chargement DB (assets + derniers cours de clôture) en arrière-plan pour ne jamais
        // bloquer l'ouverture du port Tomcat au réveil Render (évite 50 allers-retours TLS bloquants)
        Thread warmupThread = new Thread(() -> preloadAssetsAndCloseQuotes(initialSymbols), "market-db-warmup");
        warmupThread.setDaemon(true);
        warmupThread.start();

        log.info("[MARKET] Ingestion initialisée avec {} providers et la watchlist : {}", marketDataProviders.size(), activeWatchlist);
    }

    private void preloadAssetsAndCloseQuotes(List<String> initialSymbols) {
        try {
            Set<String> existingSymbols = assetRepository.findAll().stream()
                    .map(MarketAsset::getSymbol)
                    .filter(Objects::nonNull)
                    .map(s -> s.trim().toUpperCase())
                    .collect(Collectors.toSet());

            List<MarketAsset> missingAssets = new ArrayList<>();
            for (String sym : initialSymbols) {
                if (!existingSymbols.contains(sym)) {
                    missingAssets.add(buildMarketAsset(sym));
                }
            }
            if (!missingAssets.isEmpty()) {
                try {
                    assetRepository.saveAll(missingAssets);
                } catch (Exception ex) {
                    for (MarketAsset asset : missingAssets) {
                        ensureAssetExists(asset.getSymbol());
                    }
                }
            }
        } catch (Exception ex) {
            log.debug("[MARKET] Warmup assets ignoré : {}", ex.getMessage());
        }

        for (String sym : initialSymbols) {
            // Si un flux WebSocket live a déjà rempli la quote, inutile d'interroger la DB
            if (latestQuotes.containsKey(sym)) {
                continue;
            }
            try {
                quoteRepository.findFirstBySymbolOrderByTsDesc(sym).ifPresent(q ->
                        latestQuotes.putIfAbsent(sym, MarketQuoteDto.builder()
                                .symbol(q.getSymbol())
                                .price(q.getPrice())
                                .ts(q.getTs())
                                .source("DB_CLOSE")
                                .build())
                );
            } catch (Exception ex) {
                log.debug("[MARKET] Erreur pré-chargement quote pour {} : {}", sym, ex.getMessage());
            }
        }
    }

    public void handleIncomingQuote(MarketQuoteDto quoteDto) {
        if (quoteDto == null || quoteDto.getSymbol() == null || quoteDto.getPrice() == null) return;
        String symbol = quoteDto.getSymbol().toUpperCase();
        MarketQuoteDto existing = latestQuotes.get(symbol);

        // Protéger contre les cotations hors ordre (plus anciennes que le cours déjà en mémoire)
        if (existing != null
                && !"DB_CLOSE".equalsIgnoreCase(existing.getSource())
                && existing.getTs() != null
                && quoteDto.getTs() != null
                && quoteDto.getTs().isBefore(existing.getTs().minusMillis(100))) {
            return;
        }

        MarketQuoteDto enriched = enrichChangeMetrics(symbol, quoteDto);
        boolean isFirstOrReplacingClose = existing == null || "DB_CLOSE".equalsIgnoreCase(existing.getSource());
        boolean significantMove = isSignificantPriceMove(existing, enriched);

        // 1. Mémorisation immédiate du dernier prix en cache mémoire pour OrderService
        latestQuotes.put(symbol, enriched);
        missingQuoteLookupMs.remove(symbol);

        // 1b. Agrégation bougie 1m en mémoire O(1) (évite 50-100 requêtes SQL/10s)
        if (liveCandleAggregatorService != null && !"DB_CLOSE".equalsIgnoreCase(enriched.getSource())) {
            liveCandleAggregatorService.recordTick(symbol, enriched.getPrice(), enriched.getTs());
        }

        long nowMs = System.currentTimeMillis();

        // 2. Rebroadcast STOMP régulé (cadence max ~1.5s par symbole) pour éviter le clignotement sub-seconde
        long effectiveThrottle = stompThrottleMs > 0 ? stompThrottleMs : 1500L;
        Long prevBroadcast = lastBroadcastMs.get(symbol);
        if (isFirstOrReplacingClose || significantMove || prevBroadcast == null || (nowMs - prevBroadcast) >= effectiveThrottle) {
            lastBroadcastMs.put(symbol, nowMs);
            try {
                messagingTemplate.convertAndSend("/topic/quotes", enriched);
            } catch (Exception ex) {
                log.error("[STOMP] Échec d'envoi du quote pour {} : {}", symbol, ex.getMessage());
            }
        }

        // 3. Persistance batchée dans MariaDB/TiDB régulée (1 ligne / 10s / symbole + borne mémoire)
        Long prevPersist = lastPersistMs.get(symbol);
        if ((isFirstOrReplacingClose || significantMove || prevPersist == null || (nowMs - prevPersist) >= DB_PERSIST_THROTTLE_MS)
                && persistenceBuffer.size() < MAX_PERSISTENCE_BUFFER_SIZE) {
            lastPersistMs.put(symbol, nowMs);
            MarketQuote entity = MarketQuote.builder()
                    .symbol(symbol)
                    .price(enriched.getPrice())
                    .ts(enriched.getTs())
                    .source(enriched.getSource())
                    .build();
            persistenceBuffer.add(entity);
        }

        // 4. Évaluation asynchrone et régulée des Stop-Loss / Take-Profit (ne bloque jamais le thread WebSocket)
        Long prevEval = lastSlTpEvalMs.get(symbol);
        if (slTpService != null && (significantMove || prevEval == null || (nowMs - prevEval) >= SL_TP_EVAL_THROTTLE_MS)) {
            lastSlTpEvalMs.put(symbol, nowMs);
            final java.math.BigDecimal evalPrice = enriched.getPrice();
            final java.time.Instant evalTs = enriched.getTs();
            slTpExecutor.execute(() -> {
                try {
                    slTpService.evaluateQuote(symbol, evalPrice, evalTs);
                } catch (Exception ex) {
                    log.error("[SL/TP EVAL] Erreur d'évaluation pour {} : {}", symbol, ex.getMessage());
                }
            });
        }
    }

    private boolean isSignificantPriceMove(MarketQuoteDto existing, MarketQuoteDto incoming) {
        if (existing == null || existing.getPrice() == null || incoming.getPrice() == null) {
            return false;
        }
        if (existing.getPrice().compareTo(java.math.BigDecimal.ZERO) <= 0) {
            return true;
        }
        java.math.BigDecimal diff = incoming.getPrice().subtract(existing.getPrice()).abs();
        java.math.BigDecimal pct = diff.divide(existing.getPrice(), 6, java.math.RoundingMode.HALF_UP);
        return pct.compareTo(new java.math.BigDecimal("0.005")) >= 0; // >= 0.5%
    }

    /** Met à jour le cache mémoire et diffuse via STOMP sans saturer la table historique. */
    public void broadcastQuoteOnly(MarketQuoteDto quoteDto) {
        if (quoteDto == null || quoteDto.getSymbol() == null || quoteDto.getPrice() == null) return;
        String symbol = quoteDto.getSymbol().toUpperCase();
        MarketQuoteDto existing = latestQuotes.get(symbol);
        if (existing != null
                && !"DB_CLOSE".equalsIgnoreCase(existing.getSource())
                && existing.getTs() != null
                && quoteDto.getTs() != null
                && quoteDto.getTs().isBefore(existing.getTs().minusMillis(100))) {
            return;
        }
        MarketQuoteDto enriched = enrichChangeMetrics(symbol, quoteDto);
        latestQuotes.put(symbol, enriched);

        long nowMs = System.currentTimeMillis();
        long effectiveThrottle = stompThrottleMs > 0 ? stompThrottleMs : 1500L;
        Long prevBroadcast = lastBroadcastMs.get(symbol);
        if (existing == null || "DB_CLOSE".equalsIgnoreCase(existing.getSource())
                || isSignificantPriceMove(existing, enriched)
                || prevBroadcast == null || (nowMs - prevBroadcast) >= effectiveThrottle) {
            lastBroadcastMs.put(symbol, nowMs);
            try {
                messagingTemplate.convertAndSend("/topic/quotes", enriched);
            } catch (Exception ex) {
                log.debug("[STOMP] Diffusion ignorée pour {} : {}", symbol, ex.getMessage());
            }
        }
    }

    private MarketQuoteDto enrichChangeMetrics(String symbol, MarketQuoteDto incoming) {
        MarketQuoteDto existing = latestQuotes.get(symbol);
        java.math.BigDecimal prevClose = incoming.getPreviousClose() != null
                ? incoming.getPreviousClose()
                : (existing != null ? existing.getPreviousClose() : null);
        java.math.BigDecimal chgPct = incoming.getChange24hPct();

        if (chgPct == null && prevClose != null
                && prevClose.compareTo(java.math.BigDecimal.ZERO) > 0
                && incoming.getPrice() != null) {
            chgPct = incoming.getPrice().subtract(prevClose)
                    .divide(prevClose, 6, java.math.RoundingMode.HALF_UP)
                    .multiply(java.math.BigDecimal.valueOf(100));
        } else if (chgPct == null && existing != null) {
            chgPct = existing.getChange24hPct();
        }

        if (prevClose == incoming.getPreviousClose() && chgPct == incoming.getChange24hPct()) {
            return incoming;
        }
        return MarketQuoteDto.builder()
                .symbol(incoming.getSymbol())
                .price(incoming.getPrice())
                .previousClose(prevClose)
                .change24hPct(chgPct)
                .ts(incoming.getTs())
                .source(incoming.getSource())
                .build();
    }

    @Scheduled(fixedDelayString = "${app.market.batch-interval-ms:2000}")
    public void flushQuotesToDatabase() {
        if (persistenceBuffer.isEmpty()) {
            return;
        }

        List<MarketQuote> batch = new ArrayList<>();
        MarketQuote item;
        while ((item = persistenceBuffer.poll()) != null && batch.size() < 1000) {
            batch.add(item);
        }

        if (!batch.isEmpty()) {
            try {
                quoteRepository.saveAll(batch);
                log.debug("[MARKET] Batch de {} cotations persisté avec succès dans MariaDB", batch.size());
            } catch (Exception ex) {
                log.error("[MARKET] Erreur lors de la persistance batch en base de données : {}", ex.getMessage());
            }
        }
    }

    /** Returns the latest known quote for a symbol from the in-memory cache, or searches DB if none. */
    public MarketQuoteDto getLatestQuote(String symbol) {
        if (symbol == null || symbol.isBlank()) return null;
        String sym = symbol.trim().toUpperCase();
        MarketQuoteDto quote = latestQuotes.get(sym);
        if (quote == null && sym.contains(":")) {
            quote = latestQuotes.get(sym.substring(sym.indexOf(':') + 1));
        }
        if (quote == null && !sym.contains(":") && (sym.endsWith("USDT") || sym.endsWith("BUSD"))) {
            quote = latestQuotes.get("BINANCE:" + sym);
        }
        if (quote == null && quoteRepository != null) {
            long nowMs = System.currentTimeMillis();
            Long lastMiss = missingQuoteLookupMs.get(sym);
            if (lastMiss != null && (nowMs - lastMiss) < MISSING_QUOTE_CACHE_MS) {
                return null;
            }
            try {
                quote = quoteRepository.findFirstBySymbolOrderByTsDesc(sym)
                        .map(q -> MarketQuoteDto.builder()
                                .symbol(q.getSymbol())
                                .price(q.getPrice())
                                .ts(q.getTs())
                                .source("DB_CLOSE")
                                .build())
                        .orElse(null);
                if (quote != null) {
                    latestQuotes.put(sym, quote);
                    missingQuoteLookupMs.remove(sym);
                } else {
                    missingQuoteLookupMs.put(sym, nowMs);
                }
            } catch (Exception ex) {
                log.debug("[MARKET] Erreur lookup DB pour quote {} : {}", sym, ex.getMessage());
            }
        }
        return quote;
    }

    public synchronized List<String> getWatchlist() {
        return activeWatchlist.stream().sorted().collect(Collectors.toList());
    }

    public synchronized List<String> updateWatchlist(List<String> newSymbols) {
        Set<String> targetSymbols = newSymbols.stream()
                .filter(Objects::nonNull)
                .map(String::trim)
                .map(String::toUpperCase)
                .filter(s -> !s.isBlank())
                .collect(Collectors.toSet());

        // Identifier les symboles à supprimer
        Set<String> toRemove = new HashSet<>(activeWatchlist);
        toRemove.removeAll(targetSymbols);
        for (String sym : toRemove) {
            activeWatchlist.remove(sym);
            for (MarketDataProvider provider : marketDataProviders) {
                provider.unsubscribe(sym);
            }
        }

        // Identifier les symboles à ajouter
        Set<String> toAdd = new HashSet<>(targetSymbols);
        toAdd.removeAll(activeWatchlist);
        for (String sym : toAdd) {
            ensureAssetExists(sym);
            activeWatchlist.add(sym);
            for (MarketDataProvider provider : marketDataProviders) {
                provider.subscribe(sym);
            }
        }

        log.info("[MARKET] Watchlist mise à jour. Nouveaux symboles suivis : {}", activeWatchlist);
        return getWatchlist();
    }

    public List<MarketQuoteDto> getLastQuotes() {
        List<MarketQuoteDto> result = new ArrayList<>(activeWatchlist.size());
        long nowMs = System.currentTimeMillis();
        for (String symbol : activeWatchlist) {
            MarketQuoteDto quote = latestQuotes.get(symbol);
            if (quote == null && quoteRepository != null) {
                Long lastMiss = missingQuoteLookupMs.get(symbol);
                if (lastMiss == null || (nowMs - lastMiss) >= MISSING_QUOTE_CACHE_MS) {
                    // Recherche ponctuelle en base avec cache mémoire (évite N requêtes SQL à chaque appel)
                    quote = quoteRepository.findFirstBySymbolOrderByTsDesc(symbol)
                            .map(q -> MarketQuoteDto.builder()
                                    .symbol(q.getSymbol())
                                    .price(q.getPrice())
                                    .ts(q.getTs())
                                    .source(q.getSource())
                                    .build())
                            .orElse(null);
                    if (quote != null) {
                        latestQuotes.put(symbol, quote);
                        missingQuoteLookupMs.remove(symbol);
                    } else {
                        missingQuoteLookupMs.put(symbol, nowMs);
                    }
                }
            }
            if (quote != null) {
                result.add(quote);
            }
        }
        return result;
    }

    public List<MarketQuoteDto> getRecentQuotes(String symbol, int limit) {
        String normalized = symbol.trim().toUpperCase();
        return quoteRepository.findBySymbolOrderByTsDesc(normalized, PageRequest.of(0, Math.min(limit, 100)))
                .stream()
                .map(q -> MarketQuoteDto.builder()
                        .symbol(q.getSymbol())
                        .price(q.getPrice())
                        .ts(q.getTs())
                        .source(q.getSource())
                        .build())
                .collect(Collectors.toList());
    }

    private void ensureAssetExists(String symbol) {
        if (symbol == null || symbol.isBlank() || assetRepository.existsBySymbol(symbol)) {
            return;
        }
        try {
            assetRepository.save(buildMarketAsset(symbol));
        } catch (Exception ignored) {
        }
    }

    private MarketAsset buildMarketAsset(String symbol) {
        String clean = symbol.trim();
        String upper = clean.toUpperCase();
        AssetClass assetClass = AssetClass.fromSymbol(upper);

        String nameSuffix = switch (assetClass) {
            case CRYPTO -> " Crypto";
            case FOREX -> " FX";
            case BOND -> " Bond";
            case COMMODITY -> " Commodity";
            case EQUITY -> " Stock";
        };
        String exchange = switch (assetClass) {
            case CRYPTO -> "BINANCE";
            case FOREX -> "FX";
            case COMMODITY -> "COMEX";
            case BOND, EQUITY -> "US";
        };
        String quoteCurrency = (assetClass == AssetClass.CRYPTO && upper.endsWith("USDT")) ? "USDT"
                : (assetClass == AssetClass.CRYPTO && upper.endsWith("BUSD")) ? "BUSD"
                : "USD";
        int pricePrecision = (assetClass == AssetClass.CRYPTO || assetClass == AssetClass.FOREX) ? 4 : 2;
        String dataSource = switch (assetClass) {
            case CRYPTO -> "BINANCE";
            case FOREX -> "ECB_FRANKFURTER";
            case BOND -> "TREASURY_SIM";
            case COMMODITY -> "COMMODITY_SIM";
            case EQUITY -> "FINNHUB";
        };

        return MarketAsset.builder()
                .symbol(clean)
                .name(clean + nameSuffix)
                .exchange(exchange)
                .currency("USD")
                .assetClass(assetClass)
                .quoteCurrency(quoteCurrency)
                .pricePrecision(pricePrecision)
                .dataSource(dataSource)
                .build();
    }
}
