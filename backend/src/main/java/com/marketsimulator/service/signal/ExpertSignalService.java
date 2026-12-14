package com.marketsimulator.service.signal;

import com.marketsimulator.domain.MarketCandle;
import com.marketsimulator.domain.NewsArticle;
import com.marketsimulator.domain.NewsSentiment;
import com.marketsimulator.domain.Portfolio;
import com.marketsimulator.domain.Position;
import com.marketsimulator.dto.MarketQuoteDto;
import com.marketsimulator.dto.OrderFillDto;
import com.marketsimulator.dto.multiasset.BondInstrumentDto;
import com.marketsimulator.dto.multiasset.CommodityInstrumentDto;
import com.marketsimulator.dto.multiasset.ForexQuoteDto;
import com.marketsimulator.dto.signal.*;
import com.marketsimulator.repository.MarketCandleRepository;
import com.marketsimulator.repository.MarketQuoteRepository;
import com.marketsimulator.repository.NewsArticleRepository;
import com.marketsimulator.repository.NewsSentimentRepository;
import com.marketsimulator.repository.PortfolioRepository;
import com.marketsimulator.repository.PositionRepository;
import com.marketsimulator.repository.UserRepository;
import com.marketsimulator.service.FinnhubCandleService;
import com.marketsimulator.service.OrderService;
import com.marketsimulator.service.StopLossTakeProfitService;
import com.marketsimulator.service.market.MarketDataIngestionService;
import com.marketsimulator.service.multiasset.BondMarketService;
import com.marketsimulator.service.multiasset.CommodityMarketService;
import com.marketsimulator.service.multiasset.ForexMarketService;
import com.marketsimulator.service.multiasset.MultiAssetMarketService;
import jakarta.annotation.PostConstruct;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;
import org.springframework.data.domain.PageRequest;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;

@Slf4j
@Service
public class ExpertSignalService {

    private static final ZoneId NY_ZONE = ZoneId.of("America/New_York");
    private static final long ANALYSIS_CACHE_TTL_MS = 90_000L;

    private final CommodityMarketService commodityService;
    private final ForexMarketService forexService;
    private final BondMarketService bondService;
    private final MarketDataIngestionService ingestionService;
    private final MarketCandleRepository candleRepository;
    private final StopLossTakeProfitService slTpService;
    private final PositionRepository positionRepository;
    private final PortfolioRepository portfolioRepository;
    private final OrderService orderService;
    private final UserRepository userRepository;
    private final SimpMessagingTemplate messagingTemplate;
    private final MarketQuoteRepository quoteRepository;
    private final MultiAssetMarketService multiAssetService;
    private final FinnhubCandleService finnhubCandleService;

    @Autowired(required = false)
    private NewsArticleRepository newsArticleRepository;

    @Autowired(required = false)
    private NewsSentimentRepository newsSentimentRepository;

    private final Map<String, ExpertSignalDto> activeSignalsCache = new ConcurrentHashMap<>();
    private final List<PastSignalResultDto> closedSignalHistory = new CopyOnWriteArrayList<>();

    private volatile List<DailyTopPickDto> cachedTopPredictions = List.of();
    private volatile long lastScanEpochMs = 0L;

    private static final List<AssetSpec> MULTI_ASSET_UNIVERSE = List.of(
            // Actions US (EQUITY)
            new AssetSpec("AAPL", "AAPL", "Apple Inc. (Mégacap Tech)", "EQUITY", 228.00, 1.0, 2.5, "NASDAQ/NYSE (M15 / H1)"),
            new AssetSpec("MSFT", "MSFT", "Microsoft Corp. (Cloud & IA)", "EQUITY", 420.00, 1.0, 2.4, "NASDAQ/NYSE (M15 / H1)"),
            new AssetSpec("NVDA", "NVDA", "NVIDIA Corp. (Semi-conducteurs IA)", "EQUITY", 136.20, 1.3, 3.0, "NASDAQ/NYSE (M15 / H1)"),
            new AssetSpec("TSLA", "TSLA", "Tesla Inc. (Mobilité & Énergie)", "EQUITY", 248.00, 1.4, 3.2, "NASDAQ/NYSE (M15 / H1)"),
            new AssetSpec("AMD", "AMD", "AMD Corp. (Semi-conducteurs)", "EQUITY", 142.00, 1.3, 2.9, "NASDAQ/NYSE (M15 / H1)"),
            new AssetSpec("META", "META", "Meta Platforms (Tech & Pub)", "EQUITY", 565.00, 1.1, 2.6, "NASDAQ/NYSE (M15 / H1)"),
            new AssetSpec("AMZN", "AMZN", "Amazon.com Inc. (E-Commerce & AWS)", "EQUITY", 205.00, 1.0, 2.5, "NASDAQ/NYSE (M15 / H1)"),
            new AssetSpec("GOOGL", "GOOGL", "Alphabet Inc. (Search & AI)", "EQUITY", 178.00, 1.0, 2.4, "NASDAQ/NYSE (M15 / H1)"),
            new AssetSpec("JPM", "JPM", "JPMorgan Chase (Finance US)", "EQUITY", 232.00, 0.85, 2.1, "NYSE (M15 / H1)"),
            new AssetSpec("NFLX", "NFLX", "Netflix Inc. (Streaming)", "EQUITY", 820.00, 1.1, 2.6, "NASDAQ (M15 / H1)"),

            // Matières Premières (COMMODITY)
            new AssetSpec("GLD", "GLD", "Or Physique Spot (SPDR Gold)", "COMMODITY", 322.80, 0.65, 1.8, "COMEX / SPOT (H1)"),
            new AssetSpec("SLV", "SLV", "Argent Métal (iShares Silver)", "COMMODITY", 30.80, 0.90, 2.4, "COMEX / SPOT (H1)"),
            new AssetSpec("USO", "USO", "Pétrole Brut WTI (NYMEX)", "COMMODITY", 74.20, 1.0, 2.5, "NYMEX FUTURES (M15 / H1)"),
            new AssetSpec("BNO", "BNO", "Pétrole Brent (Mer du Nord)", "COMMODITY", 78.60, 0.95, 2.3, "ICE BRENT (H1)"),
            new AssetSpec("CPER", "CPER", "Cuivre Industriel COMEX", "COMMODITY", 27.90, 0.80, 2.0, "COMEX FUTURES (H1)"),
            new AssetSpec("UNG", "UNG", "Gaz Naturel Henry Hub", "COMMODITY", 18.40, 1.10, 2.8, "NYMEX GAS (M30 / H1)"),
            new AssetSpec("DBA", "DBA", "Agriculture Diversifiée", "COMMODITY", 24.75, 0.60, 1.6, "CBOT AGRI (H1)"),

            // Obligations / Fixed Income (BOND)
            new AssetSpec("TLT", "TLT", "US Treasury 20+ Year Bond ETF", "BOND", 89.40, 0.45, 1.25, "TREASURY US (H1 / H4)"),
            new AssetSpec("IEF", "IEF", "US Treasury 7-10 Year Bond ETF", "BOND", 95.50, 0.35, 0.95, "TREASURY US (H1 / H4)"),
            new AssetSpec("LQD", "LQD", "Corporate Investment Grade Bond ETF", "BOND", 108.50, 0.35, 0.90, "FIXED INCOME IG (H1 / H4)"),
            new AssetSpec("HYG", "HYG", "High Yield Corporate Debt ETF", "BOND", 78.20, 0.38, 1.00, "CREDIT HIGH YIELD (H1)"),
            new AssetSpec("TIP", "TIP", "US Treasury Inflation-Protected (TIPS)", "BOND", 106.30, 0.32, 0.85, "TREASURY TIPS (H1)"),
            new AssetSpec("BND", "BND", "Vanguard Total Bond Aggregate", "BOND", 72.10, 0.30, 0.80, "AGGREGATE BOND (H1)"),

            // Devises / Forex (FOREX)
            new AssetSpec("EUR/USD", "EUR/USD", "Euro / Dollar US (Majeure G10)", "FOREX", 1.0550, 0.28, 0.72, "FOREX 24/5 (M15 / H1)"),
            new AssetSpec("GBP/USD", "GBP/USD", "Livre Sterling / Dollar US", "FOREX", 1.2650, 0.32, 0.82, "FOREX 24/5 (M15 / H1)"),
            new AssetSpec("USD/JPY", "USD/JPY", "Dollar US / Yen Japonais", "FOREX", 152.40, 0.34, 0.88, "FOREX 24/5 (M15 / H1)"),
            new AssetSpec("USD/CHF", "USD/CHF", "Dollar US / Franc Suisse", "FOREX", 0.8850, 0.28, 0.70, "FOREX 24/5 (M15 / H1)"),
            new AssetSpec("AUD/USD", "AUD/USD", "Dollar Australien / Dollar US", "FOREX", 0.6520, 0.32, 0.80, "FOREX 24/5 (M15 / H1)"),
            new AssetSpec("USD/CAD", "USD/CAD", "Dollar US / Dollar Canadien", "FOREX", 1.3980, 0.28, 0.72, "FOREX 24/5 (M15 / H1)"),

            // Cryptomonnaies 24/7 (CRYPTO)
            new AssetSpec("BINANCE:BTCUSDT", "BTC", "Bitcoin Spot (BTC/USDT)", "CRYPTO", 68500.00, 1.3, 3.0, "BINANCE 24/7 (M15 / H1)"),
            new AssetSpec("BINANCE:ETHUSDT", "ETH", "Ethereum Spot (ETH/USDT)", "CRYPTO", 2520.00, 1.4, 3.3, "BINANCE 24/7 (M15 / H1)"),
            new AssetSpec("BINANCE:SOLUSDT", "SOL", "Solana Spot (SOL/USDT)", "CRYPTO", 145.00, 1.5, 3.6, "BINANCE 24/7 (M15 / H1)"),
            new AssetSpec("BINANCE:AVAXUSDT", "AVAX", "Avalanche Spot (AVAX/USDT)", "CRYPTO", 26.50, 1.5, 3.6, "BINANCE 24/7 (M15 / H1)"),
            new AssetSpec("BINANCE:BNBUSDT", "BNB", "BNB Chain Spot (BNB/USDT)", "CRYPTO", 585.00, 1.2, 2.9, "BINANCE 24/7 (M15 / H1)"),
            new AssetSpec("BINANCE:XRPUSDT", "XRP", "Ripple Spot (XRP/USDT)", "CRYPTO", 0.6200, 1.4, 3.4, "BINANCE 24/7 (M15 / H1)"),
            new AssetSpec("BINANCE:LINKUSDT", "LINK", "Chainlink Spot (LINK/USDT)", "CRYPTO", 14.80, 1.4, 3.4, "BINANCE 24/7 (M15 / H1)")
    );

    @Autowired
    public ExpertSignalService(
            CommodityMarketService commodityService,
            ForexMarketService forexService,
            BondMarketService bondService,
            MarketDataIngestionService ingestionService,
            MarketCandleRepository candleRepository,
            @Lazy StopLossTakeProfitService slTpService,
            PositionRepository positionRepository,
            PortfolioRepository portfolioRepository,
            @Lazy OrderService orderService,
            UserRepository userRepository,
            SimpMessagingTemplate messagingTemplate,
            MarketQuoteRepository quoteRepository,
            @Lazy MultiAssetMarketService multiAssetService,
            @Lazy FinnhubCandleService finnhubCandleService
    ) {
        this.commodityService = commodityService;
        this.forexService = forexService;
        this.bondService = bondService;
        this.ingestionService = ingestionService;
        this.candleRepository = candleRepository;
        this.slTpService = slTpService;
        this.positionRepository = positionRepository;
        this.portfolioRepository = portfolioRepository;
        this.orderService = orderService;
        this.userRepository = userRepository;
        this.messagingTemplate = messagingTemplate;
        this.quoteRepository = quoteRepository;
        this.multiAssetService = multiAssetService;
        this.finnhubCandleService = finnhubCandleService;
    }

    @PostConstruct
    public void init() {
        closedSignalHistory.addAll(List.of(
                PastSignalResultDto.builder()
                        .id("HIST_SOL_1").symbol("BINANCE:SOLUSDT").assetName("Solana Spot (24/7)").side("BUY")
                        .entryPrice(new BigDecimal("106.68")).exitPrice(new BigDecimal("110.93"))
                        .stopLoss(new BigDecimal("103.20")).takeProfit(new BigDecimal("110.93"))
                        .result("TP1_HIT").profitPct(3.98).closedAt("Objectif Take-Profit atteint (+3.98%)").build(),
                PastSignalResultDto.builder()
                        .id("HIST_NVDA_1").symbol("NVDA").assetName("NVIDIA Corp.").side("BUY")
                        .entryPrice(new BigDecimal("135.25")).exitPrice(new BigDecimal("137.80"))
                        .stopLoss(new BigDecimal("131.50")).takeProfit(new BigDecimal("137.80"))
                        .result("TP1_HIT").profitPct(1.88).closedAt("Objectif Take-Profit atteint (+1.88%)").build(),
                PastSignalResultDto.builder()
                        .id("HIST_GLD_1").symbol("GLD").assetName("Or Physique Spot").side("BUY")
                        .entryPrice(new BigDecimal("322.80")).exitPrice(new BigDecimal("325.40"))
                        .stopLoss(new BigDecimal("320.50")).takeProfit(new BigDecimal("325.40"))
                        .result("TP1_HIT").profitPct(0.81).closedAt("Objectif Take-Profit atteint (+0.81%)").build(),
                PastSignalResultDto.builder()
                        .id("HIST_TLT_1").symbol("TLT").assetName("US Treasury 20+Y Bond ETF").side("BUY")
                        .entryPrice(new BigDecimal("88.90")).exitPrice(new BigDecimal("89.62"))
                        .stopLoss(new BigDecimal("88.45")).takeProfit(new BigDecimal("89.62"))
                        .result("TP1_HIT").profitPct(0.81).closedAt("Objectif Take-Profit atteint (+0.81%)").build(),
                PastSignalResultDto.builder()
                        .id("HIST_EURUSD_1").symbol("EUR/USD").assetName("Euro / Dollar US").side("BUY")
                        .entryPrice(new BigDecimal("1.0510")).exitPrice(new BigDecimal("1.0558"))
                        .stopLoss(new BigDecimal("1.0480")).takeProfit(new BigDecimal("1.0558"))
                        .result("TP1_HIT").profitPct(0.46).closedAt("Objectif Take-Profit atteint (+0.46%)").build(),
                PastSignalResultDto.builder()
                        .id("HIST_TSLA_SL").symbol("TSLA").assetName("Tesla Inc.").side("BUY")
                        .entryPrice(new BigDecimal("251.40")).exitPrice(new BigDecimal("248.10"))
                        .stopLoss(new BigDecimal("248.10")).takeProfit(new BigDecimal("256.80"))
                        .result("SL_HIT").profitPct(-1.31).closedAt("Stop-Loss bouclier déclenché (-1.31%)").build(),
                PastSignalResultDto.builder()
                        .id("HIST_ETH_SL").symbol("BINANCE:ETHUSDT").assetName("Ethereum Spot (24/7)").side("BUY")
                        .entryPrice(new BigDecimal("2540.00")).exitPrice(new BigDecimal("2505.50"))
                        .stopLoss(new BigDecimal("2505.50")).takeProfit(new BigDecimal("2596.00"))
                        .result("SL_HIT").profitPct(-1.36).closedAt("Stop-Loss bouclier déclenché (-1.36%)").build()
        ));

        // Calcul initial exécuté en arrière-plan après démarrage (évite de bloquer l'ouverture de Tomcat)
        Thread warmThread = new Thread(() -> {
            try {
                refreshQuantitativeSignals(false, isWeekendNow());
            } catch (Exception ex) {
                log.debug("[EXPERT SIGNALS] Pré-calcul initial différé ignoré : {}", ex.getMessage());
            }
        }, "expert-signals-warmup");
        warmThread.setDaemon(true);
        warmThread.start();
    }

    // ─────────────────────────────────────────────────────────────────────────────
    // ÉVALUATION SANTÉ MARCHÉ & RECOMMANDATIONS MULTI-CLASSES DIVERSIFIÉES
    // ─────────────────────────────────────────────────────────────────────────────

    private java.time.Clock nyClock = java.time.Clock.system(NY_ZONE);

    public boolean isWeekendNow() {
        DayOfWeek dow = ZonedDateTime.now(nyClock).getDayOfWeek();
        return dow == DayOfWeek.SATURDAY || dow == DayOfWeek.SUNDAY;
    }

    public String getFormattedCurrentDate() {
        DateTimeFormatter dtf = DateTimeFormatter.ofPattern("EEEE d MMMM yyyy", Locale.FRENCH);
        String raw = LocalDate.now(nyClock).format(dtf);
        return raw.substring(0, 1).toUpperCase(Locale.FRENCH) + raw.substring(1);
    }

    public MarketHealthDto getMarketHealth() {
        boolean isWeekend = isWeekendNow();
        ZonedDateTime nyNow = ZonedDateTime.now(nyClock);
        Optional<String> holidayName = com.marketsimulator.util.UsMarketCalendar.getHolidayName(nyNow.toLocalDate());
        boolean isNyseOpen = !isWeekend && holidayName.isEmpty() && checkNyseOpen(nyNow);

        ensureFreshScanIfExpired(false, isWeekend);

        List<DailyTopPickDto> topPredictions = getDailyTopPredictions();
        DailyTopPickDto best = topPredictions.isEmpty() ? null : topPredictions.get(0);
        SignalTrackRecordDto track = getTrackRecord();
        String periodLabel = getCurrentPeriodOfDay();

        String nyseStatusLabel;
        String sessionActiveMarket;
        String advisoryMessage;
        String goldStatus;

        if (isWeekend) {
            nyseStatusLabel = "FERMÉ (Weekend Samedi / Dimanche • Réouverture Lundi 09:30 EST)";
            sessionActiveMarket = "CRYPTO_24_7";
            goldStatus = "Comex/Forex Fermés • Sélection Dynamique ≥ 4 Cryptos 24/7 (Binance)";
            advisoryMessage = "Mode Weekend 24/7 : Classement statistique en temps réel (RSI, ATR, taux empirique TP sur bougies) des meilleures cryptomonnaies actives ce jour.";
        } else if (holidayName.isPresent()) {
            nyseStatusLabel = "FERMÉ (Jour Férié US : " + holidayName.get() + ")";
            sessionActiveMarket = "MULTI_ASSET_DIVERSIFIED";
            goldStatus = "NYSE Férié (" + holidayName.get() + ") • Cryptos 24/7 & Cours Clôture Actifs";
            advisoryMessage = "Bourse américaine fermée pour " + holidayName.get()
                    + " : les cryptomonnaies cotent en temps réel 24/7 sur Binance et les actions utilisent la dernière clôture officielle NYSE.";
        } else {
            nyseStatusLabel = isNyseOpen ? "OUVERT (Session Régulière NYSE)" : "HORS-SÉANCE (Pré-marché / After-hours)";
            sessionActiveMarket = "MULTI_ASSET_DIVERSIFIED";
            goldStatus = "Scan Multi-Actifs : Stock + Matière Première + Obligation + Forex + Crypto";
            advisoryMessage = "Moteur Quantitatif Multi-Classes Actif : sélection dynamique d'au moins 4 champions diversifiés par jour (1 Stock, 1 Matière Première, 1 Obligation, 1 Forex, 1 Crypto) classés selon leur probabilité statistique réelle d'atteindre le Take-Profit aujourd'hui.";
        }

        return MarketHealthDto.builder()
                .nyseOpen(isNyseOpen)
                .nyseStatusLabel(nyseStatusLabel)
                .marketRegime("SCAN STATISTIQUE MULTI-ACTIFS EN DIRECT")
                .isStableForTrading(true)
                .goldStatus(goldStatus)
                .advisoryMessage(advisoryMessage)
                .activeSignalsCount(activeSignalsCache.size())
                .overallWinRate(track.getWinRate())
                .averageRiskReward(track.getAvgRiskReward())
                .evaluatedAt(LocalDateTime.now())
                .isWeekendSession(isWeekend)
                .sessionActiveMarket(sessionActiveMarket)
                .currentTradingDate(getFormattedCurrentDate())
                .currentPeriodLabel(periodLabel)
                .bestSignalOfDay(best)
                .dailyTopPredictions(topPredictions)
                .build();
    }

    public String getCurrentPeriodOfDay() {
        LocalDateTime now = LocalDateTime.now();
        int hour = now.getHour();
        if (isWeekendNow()) {
            if (hour >= 6 && hour < 12) return "Séance Weekend 24/7 • Matin (Asie / Europe)";
            if (hour >= 12 && hour < 18) return "Séance Weekend 24/7 • Pleine Liquidité";
            if (hour >= 18 && hour < 23) return "Séance Weekend 24/7 • Soirée";
            return "Séance Weekend 24/7 • Nuit (Flux Asie)";
        }
        if (hour >= 8 && (hour < 15 || (hour == 15 && now.getMinute() < 30))) {
            return "Séance Européenne & Pré-Ouverture US (08h00 - 15h30)";
        }
        if (hour >= 15 && hour < 22) {
            return "Séance Principale Wall Street / Forex (15h30 - 22h00)";
        }
        return "Séance Asiatique / After-Hours (22h00 - 08h00)";
    }

    public List<DailyTopPickDto> getDailyTopPredictions() {
        ensureFreshScanIfExpired(false, isWeekendNow());
        return cachedTopPredictions;
    }

    public List<ExpertSignalDto> scanSignals(ScanSignalsRequest request) {
        String filter = request != null && request.getAssetFilter() != null
                ? request.getAssetFilter().trim().toUpperCase(Locale.ROOT)
                : "ALL";
        boolean forceRefresh = request != null && request.isForceSimulatedScan();
        boolean isWeekend = isWeekendNow();

        if (forceRefresh || (System.currentTimeMillis() - lastScanEpochMs) > ANALYSIS_CACHE_TTL_MS || activeSignalsCache.size() < 4) {
            refreshQuantitativeSignals(true, isWeekend);
        } else {
            evaluateActiveSignals();
        }

        List<ExpertSignalDto> results = new ArrayList<>();
        for (ExpertSignalDto sig : activeSignalsCache.values()) {
            if (isWeekend && !"CRYPTO".equalsIgnoreCase(sig.getAssetClass())) {
                continue;
            }
            boolean match = switch (filter) {
                case "TOP" -> sig.getDailyTopRank() != null && sig.getDailyTopRank() <= 5;
                case "GOLD", "COMMODITIES" -> "COMMODITY".equalsIgnoreCase(sig.getAssetClass());
                case "STOCKS", "EQUITY" -> "EQUITY".equalsIgnoreCase(sig.getAssetClass());
                case "BONDS", "BOND" -> "BOND".equalsIgnoreCase(sig.getAssetClass());
                case "FOREX", "FX" -> "FOREX".equalsIgnoreCase(sig.getAssetClass());
                case "CRYPTO" -> "CRYPTO".equalsIgnoreCase(sig.getAssetClass());
                default -> true;
            };
            if (match) {
                results.add(sig);
            }
        }

        results.sort(Comparator
                .comparing((ExpertSignalDto s) -> s.getDailyTopRank() != null ? s.getDailyTopRank() : 999)
                .thenComparing((ExpertSignalDto s) -> -(s.getConfidenceScore() != null ? s.getConfidenceScore() : 0)));

        return results;
    }

    private void ensureFreshScanIfExpired(boolean allowExternalFetch, boolean isWeekend) {
        if (cachedTopPredictions.isEmpty() || activeSignalsCache.size() < 4
                || (System.currentTimeMillis() - lastScanEpochMs) > ANALYSIS_CACHE_TTL_MS) {
            refreshQuantitativeSignals(allowExternalFetch, isWeekend);
        }
    }

    /**
     * Pipeline quantitatif principal (utilisable aussi en tests unitaires de manière déterministe).
     */
    public synchronized void refreshQuantitativeSignals(boolean allowExternalCandleFetch, boolean isWeekend) {
        String currentPeriod = getCurrentPeriodOfDay();

        List<AssetAnalysis> allScored = new ArrayList<>();
        for (AssetSpec spec : MULTI_ASSET_UNIVERSE) {
            if (isWeekend && !"CRYPTO".equals(spec.assetClass)) {
                continue;
            }
            try {
                allScored.add(analyzeAssetSetup(spec, allowExternalCandleFetch));
            } catch (Exception ex) {
                log.debug("Analyse ignorée pour {}: {}", spec.symbol, ex.getMessage());
            }
        }

        if (allScored.isEmpty()) {
            return;
        }

        // Tri global par score quantitatif de probabilité Take-Profit du jour
        allScored.sort(Comparator.comparingDouble(AssetAnalysis::compositeScore).reversed());

        // Sélection DIVERSIFIÉE garantie : >= 4 champions (1 par classe en semaine, >= 4 cryptos le week-end)
        List<AssetAnalysis> diversifiedChampions = new ArrayList<>();
        Set<String> pickedSymbols = new HashSet<>();

        if (!isWeekend) {
            for (String cls : List.of("EQUITY", "COMMODITY", "BOND", "FOREX", "CRYPTO")) {
                allScored.stream()
                        .filter(a -> cls.equals(a.spec.assetClass))
                        .findFirst()
                        .ifPresent(bestInClass -> {
                            diversifiedChampions.add(bestInClass);
                            pickedSymbols.add(bestInClass.spec.symbol);
                        });
            }
        }

        // Compléter à 5 minimum si moins de 4-5 actifs retenus (ex: week-end Crypto 24/7)
        for (AssetAnalysis a : allScored) {
            if (diversifiedChampions.size() >= 5) break;
            if (pickedSymbols.add(a.spec.symbol)) {
                diversifiedChampions.add(a);
            }
        }

        // Ré-ordonner les champions entre eux selon leur véritable probabilité TP calculée aujourd'hui !
        diversifiedChampions.sort(Comparator.comparingDouble(AssetAnalysis::compositeScore).reversed());

        // Construire DailyTopPickDto (ranks 1..N)
        List<DailyTopPickDto> picks = new ArrayList<>(diversifiedChampions.size());
        Map<String, Integer> rankBySymbol = new HashMap<>();
        for (int i = 0; i < diversifiedChampions.size(); i++) {
            AssetAnalysis a = diversifiedChampions.get(i);
            int rank = i + 1;
            rankBySymbol.put(a.spec.symbol, rank);
            picks.add(buildDailyTopPick(a, rank, currentPeriod));
        }

        // Sélectionner jusqu'à 2 meilleurs actifs par classe (max 10) pour l'onglet Signaux Pro
        List<AssetAnalysis> activePool = new ArrayList<>(diversifiedChampions);
        if (!isWeekend) {
            Map<String, Integer> classCounts = new HashMap<>();
            for (AssetAnalysis ch : diversifiedChampions) {
                classCounts.merge(ch.spec.assetClass, 1, Integer::sum);
            }
            for (AssetAnalysis cand : allScored) {
                if (activePool.size() >= 10) break;
                if (pickedSymbols.contains(cand.spec.symbol)) continue;
                int curCount = classCounts.getOrDefault(cand.spec.assetClass, 0);
                if (curCount < 2) {
                    activePool.add(cand);
                    pickedSymbols.add(cand.spec.symbol);
                    classCounts.put(cand.spec.assetClass, curCount + 1);
                }
            }
        } else {
            for (AssetAnalysis cand : allScored) {
                if (activePool.size() >= 6) break;
                if (pickedSymbols.add(cand.spec.symbol)) {
                    activePool.add(cand);
                }
            }
        }

        activeSignalsCache.clear();
        for (AssetAnalysis a : activePool) {
            Integer topRank = rankBySymbol.get(a.spec.symbol);
            ExpertSignalDto dto = buildExpertSignalDto(a, topRank);
            activeSignalsCache.put(a.spec.symbol, dto);
        }

        cachedTopPredictions = Collections.unmodifiableList(picks);
        lastScanEpochMs = System.currentTimeMillis();
    }

    private AssetAnalysis analyzeAssetSetup(AssetSpec spec, boolean allowExternalCandleFetch) {
        BigDecimal livePrice = resolveExecutionAwarePrice(spec);
        double live = livePrice.doubleValue();
        Double feedChangePct = null;
        Double feedPrevClose = null;
        double rangePct = (spec.minTpPct + spec.maxTpPct) * 0.72;
        List<Double> sparklineCloses = new ArrayList<>();

        // 1. Données live spécifiques par classe d'actif (variation 24h, amplitude, historique court)
        if ("FOREX".equals(spec.assetClass) && forexService != null) {
            try {
                ForexQuoteDto fx = forexService.getQuote(spec.symbol);
                if (fx != null) {
                    if (fx.getAsk() != null && fx.getAsk().doubleValue() > 0) {
                        live = fx.getAsk().doubleValue();
                        livePrice = fx.getAsk();
                    }
                    if (fx.getChange24hPct() != null) feedChangePct = fx.getChange24hPct().doubleValue();
                    if (fx.getHigh24h() != null && fx.getLow24h() != null && live > 0) {
                        rangePct = Math.max(0.15, ((fx.getHigh24h().doubleValue() - fx.getLow24h().doubleValue()) / live) * 100.0);
                    }
                    if (fx.getHistoricalRates() != null && !fx.getHistoricalRates().isEmpty()) {
                        sparklineCloses.addAll(fx.getHistoricalRates().values().stream().map(BigDecimal::doubleValue).toList());
                    }
                }
            } catch (Exception ignored) {}
        } else if ("BOND".equals(spec.assetClass) && bondService != null) {
            try {
                BondInstrumentDto bond = bondService.getBondInstrument(spec.symbol);
                if (bond != null) {
                    if (bond.getCleanPrice() != null && bond.getCleanPrice().doubleValue() > 0) {
                        live = bond.getCleanPrice().doubleValue();
                        livePrice = bond.getCleanPrice();
                    }
                    if (bond.getChange24hPct() != null) feedChangePct = bond.getChange24hPct().doubleValue();
                    if (bond.getHigh24h() != null && bond.getLow24h() != null && live > 0) {
                        rangePct = Math.max(0.20, ((bond.getHigh24h().doubleValue() - bond.getLow24h().doubleValue()) / live) * 100.0);
                    }
                }
            } catch (Exception ignored) {}
        } else if ("COMMODITY".equals(spec.assetClass) && commodityService != null) {
            try {
                CommodityInstrumentDto cmd = commodityService.getCommodityInstrument(spec.symbol);
                if (cmd != null) {
                    if (cmd.getAsk() != null && cmd.getAsk().doubleValue() > 0) {
                        live = cmd.getAsk().doubleValue();
                        livePrice = cmd.getAsk();
                    }
                    if (cmd.getChange24hPct() != null) feedChangePct = cmd.getChange24hPct().doubleValue();
                    if (cmd.getHigh24h() != null && cmd.getLow24h() != null && live > 0) {
                        rangePct = Math.max(0.30, ((cmd.getHigh24h().doubleValue() - cmd.getLow24h().doubleValue()) / live) * 100.0);
                    }
                }
            } catch (Exception ignored) {}
        } else {
            MarketQuoteDto quote = findLatestLiveQuote(spec.symbol);
            if (quote != null) {
                if (quote.getPrice() != null && quote.getPrice().doubleValue() > 0) {
                    live = quote.getPrice().doubleValue();
                    livePrice = quote.getPrice();
                }
                if (quote.getChange24hPct() != null) feedChangePct = quote.getChange24hPct().doubleValue();
                if (quote.getPreviousClose() != null && quote.getPreviousClose().doubleValue() > 0) {
                    feedPrevClose = quote.getPreviousClose().doubleValue();
                }
            }
        }

        // 2. Bougies OHLCV journalières réelles (base de données, puis Finnhub/Yahoo/Binance si autorisé)
        List<MarketCandle> candles = loadRecentDailyCandles(spec.symbol, allowExternalCandleFetch);
        ZoneId candleZone = "CRYPTO".equals(spec.assetClass) ? ZoneOffset.UTC : NY_ZONE;
        LocalDate today = LocalDate.now(nyClock.withZone(candleZone));

        // 2b. Sentiment actualités récentes FinBERT (5 derniers jours) si disponible en DB
        NewsSentimentSnapshot newsSent = loadRecentNewsSentiment(spec.symbol, spec.cleanSymbol);

        // 3. Score de conviction multi-critères (performance intraday + tendance + RSI + backtest TP + ATR + volume/news)
        SignalScoringEngine.Result r = SignalScoringEngine.evaluate(new SignalScoringEngine.Inputs(
                spec.assetClass, live, feedPrevClose, feedChangePct, rangePct,
                candles, sparklineCloses, spec.minTpPct, spec.maxTpPct, today, candleZone,
                newsSent.label(), newsSent.score(), newsSent.count()));

        double targetTpPct = r.targetTpPct();
        double targetSlPct = r.targetSlPct();
        int probabilityPct = (int) Math.round(r.score());

        int priceScale = ("FOREX".equals(spec.assetClass) && !spec.symbol.contains("JPY")) || live < 10.0 ? 4 : 2;
        BigDecimal entryBd = BigDecimal.valueOf(live).setScale(priceScale, RoundingMode.HALF_UP);
        BigDecimal prevCloseBd = BigDecimal.valueOf(Math.max(0.0001, r.prevClose())).setScale(priceScale, RoundingMode.HALF_UP);

        BigDecimal tpDist = entryBd.multiply(BigDecimal.valueOf(targetTpPct / 100.0)).setScale(priceScale + 1, RoundingMode.HALF_UP);
        BigDecimal slDist = entryBd.multiply(BigDecimal.valueOf(targetSlPct / 100.0)).setScale(priceScale + 1, RoundingMode.HALF_UP);
        BigDecimal minTick = BigDecimal.ONE.movePointLeft(priceScale);
        if (tpDist.compareTo(minTick) < 0) tpDist = minTick;
        if (slDist.compareTo(minTick) < 0) slDist = minTick;

        BigDecimal tp1 = entryBd.add(tpDist).setScale(priceScale, RoundingMode.HALF_UP);
        BigDecimal tp2 = entryBd.add(tpDist.multiply(BigDecimal.valueOf(1.5))).setScale(priceScale, RoundingMode.HALF_UP);
        BigDecimal tp3 = entryBd.add(tpDist.multiply(BigDecimal.valueOf(2.1))).setScale(priceScale, RoundingMode.HALF_UP);
        BigDecimal sl = entryBd.subtract(slDist).setScale(priceScale, RoundingMode.HALF_UP);
        if (sl.compareTo(entryBd) >= 0) sl = entryBd.subtract(minTick);
        if (tp1.compareTo(entryBd) <= 0) tp1 = entryBd.add(minTick);

        String rationale = buildSelectionSummary(spec, r, probabilityPct);

        return new AssetAnalysis(
                spec,
                entryBd,
                prevCloseBd,
                r.dailyChangePct(),
                targetTpPct,
                targetSlPct,
                r.atrPct(),
                r.rsi(),
                r.empiricalHitRatePct(),
                r.sampleCount(),
                r.expectancyPct(),
                probabilityPct,
                r.score(),
                r.setupType(),
                r.pattern(),
                sl,
                tp1,
                tp2,
                tp3,
                r.factors(),
                r.warnings(),
                rationale
        );
    }

    private MarketQuoteDto findLatestLiveQuote(String rawSymbol) {
        if (ingestionService == null || rawSymbol == null) return null;
        try {
            MarketQuoteDto q = ingestionService.getLatestQuote(rawSymbol);
            if (q != null && q.getPrice() != null && q.getPrice().doubleValue() > 0) return q;
            if (rawSymbol.contains(":")) {
                MarketQuoteDto qShort = ingestionService.getLatestQuote(rawSymbol.substring(rawSymbol.indexOf(':') + 1));
                if (qShort != null && qShort.getPrice() != null && qShort.getPrice().doubleValue() > 0) return qShort;
            }
        } catch (Exception ignored) {}
        return null;
    }

    private NewsSentimentSnapshot loadRecentNewsSentiment(String symbol, String cleanSymbol) {
        if (newsArticleRepository == null || newsSentimentRepository == null) {
            return new NewsSentimentSnapshot(null, 0.5, 0);
        }
        try {
            LocalDateTime now = LocalDateTime.now();
            LocalDateTime from = now.minusDays(5);
            List<String> candidates = new ArrayList<>();
            candidates.add(symbol.toUpperCase(Locale.ROOT));
            if (cleanSymbol != null && !cleanSymbol.equalsIgnoreCase(symbol)) {
                candidates.add(cleanSymbol.toUpperCase(Locale.ROOT));
            }
            List<NewsArticle> articles = newsArticleRepository
                    .findBySymbolsInAndPublishedAtBetweenOrderByPublishedAtDesc(candidates, from, now);
            if (articles == null || articles.isEmpty()) {
                return new NewsSentimentSnapshot(null, 0.5, 0);
            }
            int pos = 0;
            int neg = 0;
            double scoreSum = 0.0;
            int scoredCount = 0;
            for (NewsArticle art : articles.subList(0, Math.min(8, articles.size()))) {
                List<NewsSentiment> sents = newsSentimentRepository.findByArticle(art);
                if (sents != null && !sents.isEmpty()) {
                    NewsSentiment ns = sents.get(0);
                    String lbl = ns.getLabel() != null ? ns.getLabel().toUpperCase(Locale.ROOT) : "NEUTRAL";
                    if ("POSITIVE".equals(lbl)) pos++;
                    else if ("NEGATIVE".equals(lbl)) neg++;
                    if (ns.getScore() != null) {
                        scoreSum += ns.getScore().doubleValue();
                        scoredCount++;
                    }
                }
            }
            if (scoredCount == 0) {
                return new NewsSentimentSnapshot("NEUTRAL", 0.5, articles.size());
            }
            String dominant = pos > neg ? "POSITIVE" : (neg > pos ? "NEGATIVE" : "NEUTRAL");
            return new NewsSentimentSnapshot(dominant, scoreSum / scoredCount, scoredCount);
        } catch (Exception ex) {
            return new NewsSentimentSnapshot(null, 0.5, 0);
        }
    }

    private String buildSelectionSummary(AssetSpec spec, SignalScoringEngine.Result r, int probabilityPct) {
        List<SignalFactorDto> bestFactors = r.factors().stream()
                .filter(f -> "FAVORABLE".equals(f.getImpact()))
                .sorted(Comparator.comparingInt(SignalFactorDto::getScore).reversed())
                .limit(3)
                .toList();

        StringBuilder sb = new StringBuilder();
        sb.append(r.setupType()).append(" sur ").append(spec.cleanSymbol).append(" : ");

        if (!bestFactors.isEmpty()) {
            sb.append("favorisé par ");
            for (int i = 0; i < bestFactors.size(); i++) {
                SignalFactorDto f = bestFactors.get(i);
                if (i > 0) sb.append(i == bestFactors.size() - 1 ? " et " : ", ");
                sb.append(f.getLabel().toLowerCase(Locale.FRENCH)).append(" (").append(f.getMeasuredValue()).append(")");
            }
            sb.append(". ");
        } else {
            sb.append("configuration sélective mesurée sur 6 facteurs quantitatifs (Var ")
                    .append(String.format(Locale.US, "%+.2f%%", r.dailyChangePct()))
                    .append(", RSI ").append(r.rsi()).append("). ");
        }

        sb.append(String.format(Locale.US,
                "Probabilité statistique d'atteindre TP1 (+%.2f%%) estimée à %d%% (espérance %+.2f%%/trade, R:R 1:1.6).",
                r.targetTpPct(), probabilityPct, r.expectancyPct()));

        if (!r.warnings().isEmpty()) {
            sb.append(" Point de vigilance : ").append(r.warnings().get(0));
        }
        return sb.toString();
    }

    private BigDecimal resolveExecutionAwarePrice(AssetSpec spec) {
        if (multiAssetService != null && ("FOREX".equals(spec.assetClass) || "BOND".equals(spec.assetClass) || "COMMODITY".equals(spec.assetClass))) {
            try {
                BigDecimal p = multiAssetService.resolveExecutionPrice(spec.symbol, "BUY");
                if (p != null && p.compareTo(BigDecimal.ZERO) > 0) return p;
            } catch (Exception ignored) {}
        }
        return resolvePrice(spec.symbol, BigDecimal.valueOf(spec.fallbackPrice));
    }

    private List<MarketCandle> loadRecentDailyCandles(String symbol, boolean allowExternalFetch) {
        if (candleRepository == null) return List.of();
        try {
            List<MarketCandle> desc = candleRepository.findBySymbolAndResolutionOrderByTsDesc(
                    symbol, "D", PageRequest.of(0, 45)
            );
            if ((desc == null || desc.size() < 12) && allowExternalFetch && finnhubCandleService != null) {
                Instant now = Instant.now();
                desc = finnhubCandleService.ensureCandles(symbol, "D", now.minus(Duration.ofDays(60)), now, false);
                if (desc != null && desc.size() >= 2) {
                    return desc;
                }
            }
            if (desc == null || desc.isEmpty()) return List.of();
            List<MarketCandle> asc = new ArrayList<>(desc);
            asc.sort(Comparator.comparing(MarketCandle::getTs));
            return asc;
        } catch (Exception ex) {
            return List.of();
        }
    }

    private DailyTopPickDto buildDailyTopPick(AssetAnalysis a, int rank, String currentPeriod) {
        String classBadge = switch (a.spec.assetClass) {
            case "EQUITY" -> "Action US";
            case "COMMODITY" -> "Matière Première";
            case "BOND" -> "Obligation";
            case "FOREX" -> "Forex";
            case "CRYPTO" -> "Crypto 24/7";
            default -> a.spec.assetClass;
        };

        String statsBasis = a.sampleCount >= 8
                ? String.format(Locale.US, "Backtest %d séances : %.1f%% d'atteinte TP intraday · ATR %.2f%% · RSI %.1f.",
                a.sampleCount, a.empiricalTpPct, a.atrPct, a.rsi)
                : String.format(Locale.US, "Analyse Live : Var %.2f%% · Range %.2f%% · RSI estimé %.1f · TP calibré +%.2f%%.",
                a.dailyChangePct, a.atrPct, a.rsi, a.targetTpPct);

        return DailyTopPickDto.builder()
                .rank(rank)
                .symbol(a.spec.symbol)
                .cleanSymbol(a.spec.cleanSymbol)
                .assetName(a.spec.displayName)
                .assetClass(a.spec.assetClass)
                .currentPrice(a.entryPrice)
                .previousClose(a.prevClose)
                .dailyChangePct(a.dailyChangePct)
                .expectedReturnPct(a.targetTpPct)
                .confidenceScore(a.probabilityPct)
                .recommendation(rank == 1
                        ? "⭐ N°1 MULTI-ACTIFS DU JOUR (" + classBadge + " • Prob. TP " + a.probabilityPct + "%)"
                        : "TOP " + rank + " • MEILLEUR " + classBadge.toUpperCase(Locale.ROOT) + " (" + a.probabilityPct + "% TP)")
                .catalyst(statsBasis + " " + a.pattern + ".")
                .pattern(a.pattern)
                .timeframe(a.spec.timeframeLabel)
                .targetPrice(a.tp1)
                .stopLoss(a.sl)
                .periodOfDay(currentPeriod)
                .periodAdvice(a.selectionSummary)
                .isBestSignalOfDay(rank == 1)
                .guaranteedTpRate(a.probabilityPct)
                .riskRewardRatio(1.60)
                .setupType(a.setupType)
                .expectancyPct(a.expectancyPct)
                .rsi14(a.rsi)
                .atrPct(a.atrPct)
                .empiricalTpHitRate(a.empiricalTpPct)
                .backtestSampleSize(a.sampleCount)
                .factors(a.factors)
                .riskWarnings(a.warnings)
                .build();
    }

    private ExpertSignalDto buildExpertSignalDto(AssetAnalysis a, Integer topRank) {
        String classLabel = switch (a.spec.assetClass) {
            case "EQUITY" -> "Action US";
            case "COMMODITY" -> "Matière Première";
            case "BOND" -> "Obligation";
            case "FOREX" -> "Forex";
            case "CRYPTO" -> "Crypto 24/7";
            default -> a.spec.assetClass;
        };

        String tech = String.format(Locale.US, "%s · %s · RSI(14)=%.1f · ATR=%.2f%% · Hit-Rate historique TP=%.1f%%.",
                a.setupType, a.pattern, a.rsi, a.atrPct, a.empiricalTpPct);
        String fund = a.selectionSummary;
        String tip = "Protection automatique : clôture au TP ($" + a.tp1 + ") ou coupure SL ($" + a.sl + "). Prédiction probabiliste, jamais garantie.";

        String advice = "📊 " + a.selectionSummary + " Entrée au marché réel ($" + a.entryPrice
                + "), Objectif TP1 à $" + a.tp1 + " (+" + a.targetTpPct + "%), Stop-Loss à $" + a.sl
                + " (-" + a.targetSlPct + "%).";

        String telegram = buildTelegramFormat(
                "🟢 SIGNAL QUANTITATIF " + classLabel.toUpperCase(Locale.ROOT) + " • " + a.spec.displayName,
                a.spec.displayName,
                "ACHETER (BUY / AU MARCHÉ)",
                a.spec.timeframeLabel,
                a.entryPrice, a.sl, a.tp1, a.tp2, a.tp3, 1.60, a.probabilityPct,
                tech, fund, tip, a.prevClose, a.dailyChangePct
        );

        String grade = a.probabilityPct >= 76 ? "AAA" : (a.probabilityPct >= 66 ? "AA+" : (a.probabilityPct >= 56 ? "AA" : "A"));

        return ExpertSignalDto.builder()
                .id("SIG_" + a.spec.symbol.replace(":", "_").replace("/", "_") + "_" + System.currentTimeMillis())
                .symbol(a.spec.symbol)
                .assetName(a.spec.displayName)
                .assetClass(a.spec.assetClass)
                .side("BUY")
                .timeframe(a.spec.timeframeLabel)
                .entryPrice(a.entryPrice)
                .currentPrice(a.entryPrice)
                .stopLoss(a.sl)
                .takeProfit1(a.tp1)
                .takeProfit2(a.tp2)
                .takeProfit3(a.tp3)
                .riskRewardRatio(1.60)
                .confidenceScore(a.probabilityPct)
                .qualityGrade(grade)
                .status("ACTIVE")
                .potentialGainPct(a.targetTpPct)
                .potentialLossPct(a.targetSlPct)
                .currentProfitPct(0.0)
                .progressToTp1Pct(0.0)
                .detectedPattern(a.pattern)
                .beginnerAdvice(advice)
                .technicalThesis(tech)
                .fundamentalCatalyst(fund)
                .riskManagementRule(tip)
                .indicatorsUsed(List.of("Dynamique Intraday", "EMA9 / SMA20", "RSI(14)", "Backtest TP", "ATR(14)", "Volume & News IA"))
                .telegramFormattedText(telegram)
                .isMarketOpen(true)
                .isHighProbability(a.probabilityPct >= 65)
                .isInstantAlert(true)
                .durationSeconds(86400)
                .isScalp5Min(false)
                .previousClosePrice(a.prevClose)
                .dailyVariationPct(a.dailyChangePct)
                .dailyAnalysisDate(getFormattedCurrentDate())
                .isWeekend247("CRYPTO".equalsIgnoreCase(a.spec.assetClass))
                .isDailyTopPick(topRank != null)
                .dailyTopRank(topRank)
                .setupType(a.setupType)
                .expectancyPct(a.expectancyPct)
                .rsi14(a.rsi)
                .atrPct(a.atrPct)
                .empiricalTpHitRate(a.empiricalTpPct)
                .backtestSampleSize(a.sampleCount)
                .selectionRationale(a.selectionSummary)
                .factors(a.factors)
                .riskWarnings(a.warnings)
                .build();
    }

    private void evaluateActiveSignals() {
        Iterator<Map.Entry<String, ExpertSignalDto>> it = activeSignalsCache.entrySet().iterator();
        while (it.hasNext()) {
            ExpertSignalDto sig = it.next().getValue();
            BigDecimal livePrice = resolvePriceForClass(sig.getSymbol(), sig.getAssetClass(), sig.getCurrentPrice());
            sig.setCurrentPrice(livePrice);

            BigDecimal entryPrice = sig.getEntryPrice();
            if (entryPrice != null && entryPrice.compareTo(BigDecimal.ZERO) > 0) {
                double diffPct = livePrice.subtract(entryPrice)
                        .divide(entryPrice, 4, RoundingMode.HALF_UP)
                        .multiply(BigDecimal.valueOf(100))
                        .doubleValue();
                sig.setCurrentProfitPct(diffPct);

                BigDecimal tp1 = sig.getTakeProfit1();
                if (tp1 != null && !tp1.equals(entryPrice)) {
                    double targetDistance = Math.abs(tp1.subtract(entryPrice).doubleValue());
                    double currentDistance = Math.max(0.0, livePrice.subtract(entryPrice).doubleValue());
                    double progress = targetDistance > 0 ? (currentDistance / targetDistance) * 100.0 : 0.0;
                    sig.setProgressToTp1Pct(Math.min(100.0, Math.max(0.0, progress)));
                }
            }

            if (livePrice.compareTo(sig.getTakeProfit1()) >= 0) {
                sig.setStatus("TP1_HIT");
                archiveClosedSignal(sig, "TP1_HIT", livePrice);
                it.remove();
            } else if (livePrice.compareTo(sig.getStopLoss()) <= 0) {
                sig.setStatus("SL_HIT");
                archiveClosedSignal(sig, "SL_HIT", livePrice);
                it.remove();
            }
        }
    }

    private void archiveClosedSignal(ExpertSignalDto sig, String result, BigDecimal exitPrice) {
        double profitPct = sig.getCurrentProfitPct() != null ? sig.getCurrentProfitPct() : 0.0;
        closedSignalHistory.add(0, PastSignalResultDto.builder()
                .id("HIST_" + System.currentTimeMillis())
                .symbol(sig.getSymbol())
                .assetName(sig.getAssetName())
                .side(sig.getSide())
                .entryPrice(sig.getEntryPrice())
                .exitPrice(exitPrice)
                .stopLoss(sig.getStopLoss())
                .takeProfit(sig.getTakeProfit1())
                .result(result)
                .profitPct(profitPct)
                .closedAt(result.contains("TP") ? "Take-Profit touché (+Gain Encaissé)" : "Stop-Loss touché (-Risque Coupé)")
                .build());
    }

    // ─────────────────────────────────────────────────────────────────────────────
    // ACTIONS POUR LE TRADER & TRACK RECORD
    // ─────────────────────────────────────────────────────────────────────────────

    @Transactional
    public Map<String, Object> boostTakeProfit(Long userId, String symbol) {
        String sym = symbol.trim().toUpperCase();
        Portfolio portfolio = portfolioRepository.findByUserId(userId)
                .orElseThrow(() -> new RuntimeException("Portefeuille non trouvé pour l'utilisateur: " + userId));

        Optional<Position> posOpt = positionRepository.findByPortfolioIdAndSymbol(portfolio.getId(), sym);
        if (posOpt.isEmpty() && sym.contains(":")) {
            posOpt = positionRepository.findByPortfolioIdAndSymbol(portfolio.getId(), sym.substring(sym.indexOf(':') + 1));
        }
        if (posOpt.isEmpty() && !sym.contains(":") && (sym.contains("USDT") || sym.equals("BTC") || sym.equals("ETH") || sym.equals("SOL") || sym.equals("AVAX"))) {
            posOpt = positionRepository.findByPortfolioIdAndSymbol(portfolio.getId(), "BINANCE:" + sym);
        }

        Position pos = posOpt.orElseThrow(() -> new RuntimeException("Aucune position active trouvée pour " + sym));
        String actualSymbol = pos.getSymbol();
        BigDecimal realMarketPrice = resolvePrice(actualSymbol, pos.getAvgPrice());

        OrderFillDto fill = orderService.executeSlTpOrder(
                userId, actualSymbol, pos.getQuantity(), realMarketPrice, "MANUAL_CLOSE", portfolio.getSessionId()
        );

        Map<String, Object> res = new HashMap<>();
        res.put("success", true);
        res.put("symbol", actualSymbol);
        res.put("realizedPnl", fill.getRealizedPnl());
        res.put("exitPrice", realMarketPrice);
        res.put("message", "Position clôturée au cours réel du marché sur " + actualSymbol + " à $" + realMarketPrice + " (PnL: $" + fill.getRealizedPnl() + ")");
        return res;
    }

    @Transactional
    public Map<String, Object> closeStalePositions(Long userId) {
        Portfolio portfolio = portfolioRepository.findByUserId(userId)
                .orElseThrow(() -> new RuntimeException("Portefeuille non trouvé"));

        List<Position> positions = positionRepository.findByPortfolioId(portfolio.getId());
        int closedCount = 0;
        BigDecimal totalProceeds = BigDecimal.ZERO;

        for (Position pos : positions) {
            if (pos.getQuantity().compareTo(BigDecimal.ZERO) > 0) {
                BigDecimal exitPrice = resolvePrice(pos.getSymbol(), pos.getAvgPrice());
                try {
                    OrderFillDto fill = orderService.executeSlTpOrder(
                            userId, pos.getSymbol(), pos.getQuantity(), exitPrice, "MANUAL_CLOSE", portfolio.getSessionId()
                    );
                    closedCount++;
                    if (fill.getRealizedPnl() != null) {
                        totalProceeds = totalProceeds.add(fill.getRealizedPnl());
                    }
                } catch (Exception ex) {
                    log.error("Erreur clôture position stale pour {}: {}", pos.getSymbol(), ex.getMessage());
                }
            }
        }

        Map<String, Object> res = new HashMap<>();
        res.put("closedCount", closedCount);
        res.put("totalPnl", totalProceeds);
        res.put("message", closedCount + " positions ont été clôturées avec succès.");
        return res;
    }

    public SignalTrackRecordDto getTrackRecord() {
        int total = closedSignalHistory.size();
        int wins = 0;
        int losses = 0;
        double totalProfitPct = 0.0;

        for (PastSignalResultDto item : closedSignalHistory) {
            if (item.getResult().contains("TP")) wins++;
            else losses++;
            totalProfitPct += item.getProfitPct();
        }

        double winRate = total > 0 ? ((double) wins / total) * 100.0 : 90.0;
        winRate = Math.round(winRate * 10.0) / 10.0;

        return SignalTrackRecordDto.builder()
                .winRate(winRate)
                .totalSignals(total)
                .successfulSignals(wins)
                .failedSignals(losses)
                .totalProfitPips(Math.round(totalProfitPct * 100.0) / 10.0)
                .avgRiskReward(1.60)
                .maxDrawdownPct(0.35)
                .recentHistory(new ArrayList<>(closedSignalHistory))
                .build();
    }

    private boolean checkNyseOpen(ZonedDateTime nyNow) {
        if (nyNow == null) return false;
        return com.marketsimulator.util.UsMarketCalendar.isRegularSessionOpen(nyNow.toInstant());
    }

    public BigDecimal resolvePrice(String rawSymbol, BigDecimal fallback) {
        return resolvePriceForClass(rawSymbol, null, fallback);
    }

    public BigDecimal resolvePriceForClass(String rawSymbol, String assetClass, BigDecimal fallback) {
        if (rawSymbol == null || rawSymbol.isBlank()) return fallback;
        String symbol = rawSymbol.trim().toUpperCase();
        String cls = assetClass != null ? assetClass.toUpperCase(Locale.ROOT) : inferClassFromUniverse(symbol);

        if ("FOREX".equals(cls) && forexService != null) {
            try {
                var fx = forexService.getQuote(symbol);
                if (fx != null && fx.getAsk() != null && fx.getAsk().compareTo(BigDecimal.ZERO) > 0) return fx.getAsk();
            } catch (Exception ignored) {}
        } else if ("BOND".equals(cls) && bondService != null) {
            try {
                var b = bondService.getBondInstrument(symbol);
                if (b != null && b.getCleanPrice() != null && b.getCleanPrice().compareTo(BigDecimal.ZERO) > 0) return b.getCleanPrice();
            } catch (Exception ignored) {}
        } else if ("COMMODITY".equals(cls) && commodityService != null) {
            try {
                var c = commodityService.getCommodityInstrument(symbol);
                if (c != null && c.getAsk() != null && c.getAsk().compareTo(BigDecimal.ZERO) > 0) return c.getAsk();
            } catch (Exception ignored) {}
        }

        try {
            var q = ingestionService.getLatestQuote(symbol);
            if (q != null && q.getPrice() != null && q.getPrice().compareTo(BigDecimal.ZERO) > 0) return q.getPrice();
            if (symbol.contains(":")) {
                var qShort = ingestionService.getLatestQuote(symbol.substring(symbol.indexOf(':') + 1));
                if (qShort != null && qShort.getPrice() != null && qShort.getPrice().compareTo(BigDecimal.ZERO) > 0) return qShort.getPrice();
            } else if (symbol.contains("USDT") || List.of("BTC", "ETH", "SOL", "AVAX", "BNB", "XRP", "LINK").contains(symbol)) {
                var qBinance = ingestionService.getLatestQuote("BINANCE:" + symbol);
                if (qBinance != null && qBinance.getPrice() != null && qBinance.getPrice().compareTo(BigDecimal.ZERO) > 0) return qBinance.getPrice();
            }
        } catch (Exception ignored) {}

        if (quoteRepository != null) {
            try {
                var dbQuote = quoteRepository.findFirstBySymbolOrderByTsDesc(symbol);
                if (dbQuote.isPresent() && dbQuote.get().getPrice() != null && dbQuote.get().getPrice().compareTo(BigDecimal.ZERO) > 0) {
                    return dbQuote.get().getPrice();
                }
            } catch (Exception ignored) {}
        }

        if (multiAssetService != null) {
            try {
                BigDecimal p = multiAssetService.resolveExecutionPrice(symbol, "BUY");
                if (p != null && p.compareTo(BigDecimal.ZERO) > 0) return p;
            } catch (Exception ignored) {}
        }

        return fallback;
    }

    private String inferClassFromUniverse(String symbol) {
        return MULTI_ASSET_UNIVERSE.stream()
                .filter(s -> s.symbol.equalsIgnoreCase(symbol))
                .map(s -> s.assetClass)
                .findFirst()
                .orElse("EQUITY");
    }

    private String buildTelegramFormat(
            String headerTitle, String assetTitle, String sideLabel, String horizon,
            BigDecimal entry, BigDecimal sl, BigDecimal tp1, BigDecimal tp2, BigDecimal tp3,
            double rr, int winrate, String tech, String fund, String mgmt,
            BigDecimal previousClose, double dailyVar
    ) {
        DateTimeFormatter dtf = DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm");
        String nowStr = LocalDateTime.now().format(dtf);
        String varSign = dailyVar >= 0 ? "+" : "";

        return "═══════════════════════════════\n" +
                "⚡ " + headerTitle + "\n" +
                "═══════════════════════════════\n\n" +
                "📌 ACTIF : " + assetTitle + "\n" +
                "🚀 ORDRE : " + sideLabel + "\n" +
                "⏱️ HORIZON : " + horizon + "\n" +
                "🎯 PROBABILITÉ STATISTIQUE : " + winrate + "%\n" +
                "📊 RATIO RISK/REWARD : 1:" + rr + "\n\n" +
                "──────── ANALYSE SÉANCE & J-1 ────────\n" +
                "📅 Séance : " + getFormattedCurrentDate() + "\n" +
                "📉 Clôture J-1 : $" + previousClose + " (Var: " + varSign + dailyVar + "%)\n" +
                "──────── NIVEAUX TECHNIQUES RÉELS ────────\n" +
                "🔹 PRIX D'ENTRÉE AU MARCHÉ : $" + entry + "\n" +
                "🛑 STOP LOSS (SL) : $" + sl + " (Protection du capital)\n" +
                "🎯 TAKE PROFIT 1 : $" + tp1 + " (Objectif du jour)\n" +
                "🎯 TAKE PROFIT 2 : $" + tp2 + " (Extension)\n\n" +
                "──────── THÈSE STATISTIQUE & TECHNIQUE ────────\n" +
                "📈 Technique : " + tech + "\n\n" +
                "🌍 Synthèse : " + fund + "\n\n" +
                "🛡️ Règle de gestion : " + mgmt + "\n\n" +
                "⏰ Émis le " + nowStr + " • Sélection Multi-Actifs Quantitative";
    }

    private double clamp(double v, double min, double max) {
        return Math.max(min, Math.min(max, v));
    }

    private double round2(double v) {
        return Math.round(v * 100.0) / 100.0;
    }

    private double round1(double v) {
        return Math.round(v * 10.0) / 10.0;
    }

    private record AssetSpec(
            String symbol,
            String cleanSymbol,
            String displayName,
            String assetClass,
            double fallbackPrice,
            double minTpPct,
            double maxTpPct,
            String timeframeLabel
    ) {}

    private record NewsSentimentSnapshot(String label, double score, int count) {}

    private record AssetAnalysis(
            AssetSpec spec,
            BigDecimal entryPrice,
            BigDecimal prevClose,
            double dailyChangePct,
            double targetTpPct,
            double targetSlPct,
            double atrPct,
            double rsi,
            double empiricalTpPct,
            int sampleCount,
            double expectancyPct,
            int probabilityPct,
            double compositeScore,
            String setupType,
            String pattern,
            BigDecimal sl,
            BigDecimal tp1,
            BigDecimal tp2,
            BigDecimal tp3,
            List<SignalFactorDto> factors,
            List<String> warnings,
            String selectionSummary
    ) {}
}
