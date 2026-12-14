package com.marketsimulator.service.market;

import com.marketsimulator.dto.MarketQuoteDto;
import com.marketsimulator.dto.multiasset.BondInstrumentDto;
import com.marketsimulator.dto.multiasset.CommodityInstrumentDto;
import com.marketsimulator.dto.multiasset.ForexQuoteDto;
import com.marketsimulator.service.FinnhubCandleService;
import com.marketsimulator.service.FinnhubCandleService.YahooQuoteSnapshot;
import com.marketsimulator.service.multiasset.BondMarketService;
import com.marketsimulator.service.multiasset.CommodityMarketService;
import com.marketsimulator.service.multiasset.ForexMarketService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Synchroniseur temps réel multi-classes (Actions US, Forex 24/5, Matières Premières, Obligations).
 * Remplace immédiatement les cours DB_CLOSE figés au démarrage par les véritables prix de marché
 * (pré-marché, séance, post-marché, futures, Forex interbancaire) et diffuse sur /topic/quotes.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class MarketRealtimeSyncService {

    private final MarketDataIngestionService ingestionService;
    private final FinnhubCandleService candleService;
    private final ForexMarketService forexMarketService;
    private final CommodityMarketService commodityMarketService;
    private final BondMarketService bondMarketService;

    private static final List<String> FOREX_PAIRS = List.of(
            "EUR/USD", "GBP/USD", "USD/JPY", "USD/CHF",
            "AUD/USD", "USD/CAD", "EUR/GBP", "EUR/JPY"
    );

    private static final List<String> COMMODITY_SYMBOLS = List.of(
            "XAU/USD", "BRENT", "GLD", "SLV", "USO", "BNO", "UNG", "CPER", "DBA"
    );

    private static final List<String> BOND_SYMBOLS = List.of(
            "TLT", "IEF", "SHY", "BND", "LQD", "HYG", "TIP", "OAT-10Y", "BUND-10Y"
    );

    private final AtomicBoolean initialSyncDone = new AtomicBoolean(false);
    private final AtomicInteger stockCursor = new AtomicInteger(0);
    private final AtomicInteger multiAssetCursor = new AtomicInteger(0);

    @Scheduled(fixedDelayString = "${app.market.realtime-sync-ms:15000}", initialDelay = 6000)
    public void syncRealtimeMarketQuotes() {
        List<String> nonCryptoStocks = ingestionService.getWatchlist().stream()
                .filter(s -> !isCrypto(s))
                .toList();

        // Au premier passage : resynchroniser les actions au vrai dernier cours (différé de 6 s après boot)
        if (!initialSyncDone.getAndSet(true)) {
            syncAllInitialEquities(nonCryptoStocks);
            syncForexSubset(FOREX_PAIRS.size());
            return;
        }

        // Si le marché actions US est fermé et que les cours de clôture sont déjà en mémoire,
        // éviter des appels HTTP Yahoo redondants toutes les 15 s
        if (com.marketsimulator.util.UsMarketCalendar.isAnyEquitySessionOpen(Instant.now())) {
            syncStockBatch(nonCryptoStocks, 3);
        }
        syncForexSubset(2);
        syncCommodityAndBondBatch(1);
    }

    private void syncAllInitialEquities(List<String> stocks) {
        log.info("[REALTIME SYNC] Synchronisation initiale des derniers cours réels pour {} actions...", stocks.size());
        for (String symbol : stocks) {
            publishEquityQuote(symbol);
        }
    }

    private void syncStockBatch(List<String> stocks, int batchSize) {
        if (stocks.isEmpty()) return;
        int n = stocks.size();
        for (int i = 0; i < Math.min(batchSize, n); i++) {
            int idx = Math.floorMod(stockCursor.getAndIncrement(), n);
            publishEquityQuote(stocks.get(idx));
        }
    }

    private void publishEquityQuote(String symbol) {
        try {
            YahooQuoteSnapshot snap = candleService.fetchRealtimeYahooQuote(symbol);
            if (snap == null || snap.price() == null || snap.price().compareTo(BigDecimal.ZERO) <= 0) {
                return;
            }
            String src = com.marketsimulator.util.UsMarketCalendar.isAnyEquitySessionOpen(Instant.now())
                    ? "YAHOO_LIVE"
                    : "MARKET_CLOSE";
            emitIfFresherOrChanged(symbol, snap.price(), snap.previousClose(), snap.changePct(), snap.timestamp(), src);
        } catch (Exception ex) {
            log.debug("[REALTIME SYNC] Erreur quote action {}: {}", symbol, ex.getMessage());
        }
    }

    private void syncForexSubset(int batchSize) {
        int n = FOREX_PAIRS.size();
        int start = multiAssetCursor.getAndIncrement();
        for (int i = 0; i < Math.min(batchSize, n); i++) {
            String pair = FOREX_PAIRS.get(Math.floorMod(start + i, n));
            try {
                ForexQuoteDto fx = forexMarketService.getQuote(pair);
                if (fx != null && fx.getMidPrice() != null && fx.getMidPrice().compareTo(BigDecimal.ZERO) > 0) {
                    emitIfFresherOrChanged(pair, fx.getMidPrice(), null, fx.getChange24hPct(), fx.getTimestamp(), "FX_LIVE");
                }
            } catch (Exception ex) {
                log.debug("[REALTIME SYNC] Erreur Forex {}: {}", pair, ex.getMessage());
            }
        }
    }

    private void syncCommodityAndBondBatch(int batchSize) {
        int start = multiAssetCursor.get();
        for (int i = 0; i < batchSize; i++) {
            String cmdSym = COMMODITY_SYMBOLS.get(Math.floorMod(start + i, COMMODITY_SYMBOLS.size()));
            try {
                if ("XAU/USD".equals(cmdSym) || "BRENT".equals(cmdSym)) {
                    YahooQuoteSnapshot snap = candleService.fetchRealtimeYahooQuote(cmdSym);
                    if (snap != null && snap.price().compareTo(BigDecimal.ZERO) > 0) {
                        emitIfFresherOrChanged(cmdSym, snap.price(), snap.previousClose(), snap.changePct(), snap.timestamp(), "COMMODITY_LIVE");
                    }
                } else {
                    CommodityInstrumentDto cmd = commodityMarketService.getCommodityInstrument(cmdSym);
                    if (cmd != null && cmd.getCurrentPrice() != null && cmd.getCurrentPrice().compareTo(BigDecimal.ZERO) > 0) {
                        emitIfFresherOrChanged(cmdSym, cmd.getCurrentPrice(), null, cmd.getChange24hPct(), cmd.getTimestamp(), "COMMODITY_LIVE");
                    }
                }
            } catch (Exception ex) {
                log.debug("[REALTIME SYNC] Erreur commodity {}: {}", cmdSym, ex.getMessage());
            }

            String bondSym = BOND_SYMBOLS.get(Math.floorMod(start + i, BOND_SYMBOLS.size()));
            try {
                if ("OAT-10Y".equals(bondSym) || "BUND-10Y".equals(bondSym)) {
                    YahooQuoteSnapshot snap = candleService.fetchRealtimeYahooQuote(bondSym);
                    if (snap != null && snap.price().compareTo(BigDecimal.ZERO) > 0) {
                        emitIfFresherOrChanged(bondSym, snap.price(), snap.previousClose(), snap.changePct(), snap.timestamp(), "BOND_LIVE");
                    }
                } else {
                    BondInstrumentDto bond = bondMarketService.getBondInstrument(bondSym);
                    if (bond != null && bond.getCleanPrice() != null && bond.getCleanPrice().compareTo(BigDecimal.ZERO) > 0) {
                        emitIfFresherOrChanged(bondSym, bond.getCleanPrice(), null, bond.getChange24hPct(), bond.getTimestamp(), "BOND_LIVE");
                    }
                }
            } catch (Exception ex) {
                log.debug("[REALTIME SYNC] Erreur bond {}: {}", bondSym, ex.getMessage());
            }
        }
    }

    private void emitIfFresherOrChanged(
            String symbol,
            BigDecimal newPrice,
            BigDecimal previousClose,
            BigDecimal change24hPct,
            Instant ts,
            String source) {
        String key = symbol.trim().toUpperCase();
        MarketQuoteDto current = ingestionService.getLatestQuote(key);
        Instant safeTs = ts != null ? ts : Instant.now();

        boolean wasDbClose = current != null && "DB_CLOSE".equalsIgnoreCase(current.getSource());
        boolean switchingToClose = "MARKET_CLOSE".equalsIgnoreCase(source)
                && (current == null || !"MARKET_CLOSE".equalsIgnoreCase(current.getSource()));
        boolean priceChanged = current == null || current.getPrice() == null
                || newPrice.compareTo(current.getPrice()) != 0;
        boolean changePctMissing = current != null && current.getChange24hPct() == null && change24hPct != null;
        boolean strictlyOlder = current != null && current.getTs() != null
                && safeTs.isBefore(current.getTs()) && !wasDbClose && !switchingToClose;

        if (strictlyOlder) {
            return;
        }

        MarketQuoteDto dto = MarketQuoteDto.builder()
                .symbol(key)
                .price(newPrice)
                .previousClose(previousClose)
                .change24hPct(change24hPct)
                .ts(safeTs)
                .source(source)
                .build();

        if (priceChanged || wasDbClose || switchingToClose || changePctMissing) {
            ingestionService.handleIncomingQuote(dto);
        } else {
            ingestionService.broadcastQuoteOnly(dto);
        }
    }

    private boolean isCrypto(String s) {
        if (s == null) return false;
        String up = s.trim().toUpperCase();
        return up.startsWith("BINANCE:") || up.endsWith("USDT") || up.endsWith("BUSD");
    }
}
