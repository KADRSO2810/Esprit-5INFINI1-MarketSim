package com.marketsimulator.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.marketsimulator.domain.*;
import com.marketsimulator.dto.*;
import com.marketsimulator.repository.*;
import com.marketsimulator.service.market.MarketDataIngestionService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Lazy;
import org.springframework.data.domain.PageRequest;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.stream.Collectors;

@Service
@Slf4j
@RequiredArgsConstructor
public class StrategyEngineService {

    private final StrategyRepository strategyRepository;
    private final StrategySignalRepository strategySignalRepository;
    private final StrategyExecutionRepository strategyExecutionRepository;
    private final MarketCandleRepository candleRepository;
    private final MarketDataIngestionService marketDataIngestionService;
    private final NewsArticleRepository newsArticleRepository;
    private final NewsSentimentRepository newsSentimentRepository;
    private final SimpMessagingTemplate messagingTemplate;
    private final ObjectMapper objectMapper;

    @Lazy private final OrderService orderService;
    @Lazy private final PortfolioService portfolioService;

    @Autowired(required = false)
    private PortfolioStrategyAdvisorService portfolioAdvisorService;

    @Autowired(required = false)
    private FinnhubCandleService finnhubCandleService;

    private static final long HOLD_DEDUP_WINDOW_SECONDS = 15 * 60L; // 15 min anti-spam window for identical HOLD
    private static final double HOLD_DEDUP_PRICE_MOVE_PCT = 1.0;    // Emit fresh HOLD early only if price moved >= 1%

    // =========================================================================
    // 1. Cycle d'évaluation périodique des stratégies actives (Ticker Engine)
    // =========================================================================

    @Scheduled(fixedDelayString = "${app.strategy.tick-ms:15000}")
    @Transactional
    public void evaluateRunningStrategies() {
        List<Strategy> running = strategyRepository.findByStatus(StrategyStatus.RUNNING);
        if (running.isEmpty()) {
            return;
        }

        for (Strategy strategy : running) {
            try {
                evaluateStrategy(strategy);
            } catch (Exception ex) {
                log.error("[STRATEGY] Erreur d'évaluation pour la stratégie id={} ({}): {}",
                        strategy.getId(), strategy.getName(), ex.getMessage());
                broadcastStatus(strategy.getId(), "ERROR: " + ex.getMessage());
            }
        }
    }

    public void evaluateStrategy(Strategy strategy) {
        evaluateStrategy(strategy, false);
    }

    public void evaluateStrategy(Strategy strategy, boolean forceEmit) {
        Map<String, Object> params = parseJsonMap(strategy.getParamsJson());
        Map<String, Object> riskRules = parseJsonMap(strategy.getRiskRulesJson());

        List<String> symbols = resolveTargetSymbols(strategy, params);
        if (symbols.isEmpty()) {
            return;
        }

        // Pre-fetch live portfolio snapshot once per strategy cycle when owner is present
        PortfolioSummaryDto portfolioSummary = null;
        Map<String, PositionDto> positionBySymbol = new HashMap<>();
        if (strategy.getOwnerUser() != null && portfolioService != null) {
            try {
                Long ownerId = strategy.getOwnerUser().getId();
                Long sId = strategy.getSessionId() != null ? strategy.getSessionId() : 0L;
                portfolioSummary = portfolioService.getSummary(ownerId, sId);
                for (PositionDto p : portfolioService.listPositions(ownerId, sId)) {
                    if (p.getSymbol() != null && p.getQuantity() != null && p.getQuantity().compareTo(BigDecimal.ZERO) > 0) {
                        positionBySymbol.put(p.getSymbol().trim().toUpperCase(Locale.ROOT), p);
                    }
                }
            } catch (Exception ex) {
                log.debug("[STRATEGY] Impossible de lire le portefeuille pour strat {}: {}", strategy.getId(), ex.getMessage());
            }
        }

        for (String rawSymbol : symbols) {
            String symbol = rawSymbol.trim().toUpperCase(Locale.ROOT);
            if ("PORTFOLIO".equals(symbol)) continue;
            try {
                processSymbolForStrategy(strategy, symbol, params, riskRules,
                        positionBySymbol.get(symbol), portfolioSummary, forceEmit);
            } catch (Exception ex) {
                log.warn("[STRATEGY] Échec évaluation symbole {} sur stratégie {}: {}",
                        symbol, strategy.getId(), ex.getMessage());
            }
        }
    }

    private void processSymbolForStrategy(Strategy strategy, String symbol,
                                         Map<String, Object> params, Map<String, Object> riskRules,
                                         PositionDto heldPosition, PortfolioSummaryDto portfolioSummary,
                                         boolean forceEmit) {
        String resolution = strategy.getResolution() != null ? strategy.getResolution() : "1";
        Instant now = Instant.now();

        // Dedicated solid institutional quant strategies (work across stocks, Gold/GLD, crypto, FX, bonds)
        if (isSuiteStrategyType(strategy.getStrategyType()) && portfolioAdvisorService != null) {
            PortfolioStrategyAdviceDto.StrategyPolicyParams policy = buildPolicyParams(params, riskRules);
            BigDecimal equity = portfolioSummary != null && portfolioSummary.getEquity() != null
                    ? portfolioSummary.getEquity() : BigDecimal.valueOf(100_000);
            BigDecimal cash = portfolioSummary != null && portfolioSummary.getCash() != null
                    ? portfolioSummary.getCash() : BigDecimal.valueOf(50_000);

            PortfolioStrategyAdviceDto.PositionAdviceDto advice = portfolioAdvisorService.evaluateQuantStrategyForLiveSymbol(
                    strategy.getStrategyType(), symbol, heldPosition, equity, cash, policy, now);
            BigDecimal currentPrice = advice.getCurrentPrice();
            SignalEvaluation eval = new SignalEvaluation(
                    advice.getSignal(),
                    portfolioAdvisorService.toSignalExplanationMap(advice),
                    advice.getSuggestedQuantity()
            );

            StrategySignal lastSignal = strategySignalRepository
                    .findTopByStrategyAndSymbolOrderByTsDesc(strategy, symbol)
                    .orElse(null);
            if (shouldSkipRedundantHold(lastSignal, eval, currentPrice, now, forceEmit)) {
                return;
            }

            persistAndBroadcastSignal(strategy, symbol, eval, currentPrice, now);
            if (Boolean.TRUE.equals(strategy.getAutoTrade()) && eval.signal != SignalType.HOLD) {
                executeAutoTrade(strategy, symbol, eval.signal, currentPrice, now, riskRules, eval.suggestedQuantity);
            }
            return;
        }

        List<MarketCandle> candles = candleRepository.findBySymbolAndResolutionOrderByTsDesc(
                symbol, resolution, PageRequest.of(0, 60));

        // Hydrate multi-asset candles (e.g. GLD Gold, EUR/USD, crypto) automatically if DB is empty
        if (candles.size() < 2 && finnhubCandleService != null) {
            try {
                List<MarketCandle> hydrated = finnhubCandleService.ensureCandles(
                        symbol, "D", now.minus(120, ChronoUnit.DAYS), now, false);
                if (hydrated != null && hydrated.size() >= 2) {
                    List<MarketCandle> desc = new ArrayList<>(hydrated);
                    Collections.reverse(desc);
                    candles = desc;
                }
            } catch (Exception ignored) {}
        }

        BigDecimal currentPrice;
        MarketQuoteDto quote = marketDataIngestionService.getLatestQuote(symbol);
        if (quote != null && quote.getPrice() != null) {
            currentPrice = quote.getPrice();
        } else if (!candles.isEmpty()) {
            currentPrice = candles.get(0).getClose();
        } else {
            log.debug("[STRATEGY] Aucun prix disponible pour {} en LIVE, passage", symbol);
            return;
        }

        if (candles.size() < 2) {
            return; // Pas assez de candles pour calculer un croisement ou un indicateur
        }

        // Génération du signal selon le type
        SignalEvaluation eval;
        switch (strategy.getStrategyType()) {
            case SMA_CROSS:
                eval = evaluateSmaCross(candles, params);
                break;
            case RSI:
                eval = evaluateRsi(candles, params);
                break;
            case SMA_SENTIMENT:
                eval = evaluateSmaSentiment(candles, symbol, params, now);
                break;
            default:
                eval = new SignalEvaluation(SignalType.HOLD, Map.of("reason", "Stratégie non reconnue"));
        }

        // Enrich explanation with real held position context if user holds this asset
        if (heldPosition != null && heldPosition.getQuantity() != null && heldPosition.getQuantity().compareTo(BigDecimal.ZERO) > 0) {
            Map<String, Object> enriched = new LinkedHashMap<>(eval.explanation);
            Map<String, Object> posInfo = new LinkedHashMap<>();
            posInfo.put("quantityHeld", heldPosition.getQuantity());
            posInfo.put("avgCost", heldPosition.getAvgPrice());
            posInfo.put("unrealizedPnl", heldPosition.getUnrealizedPnl());
            posInfo.put("unrealizedPnlPct", heldPosition.getUnrealizedPnlPercent());
            enriched.put("positionContext", posInfo);
            eval = new SignalEvaluation(eval.signal, enriched, eval.suggestedQuantity);
        }

        // Anti-spam deduplication: never flood DB/UI with identical HOLD every 15 seconds
        StrategySignal lastSignal = strategySignalRepository
                .findTopByStrategyAndSymbolOrderByTsDesc(strategy, symbol)
                .orElse(null);
        if (shouldSkipRedundantHold(lastSignal, eval, currentPrice, now, forceEmit)) {
            return;
        }

        persistAndBroadcastSignal(strategy, symbol, eval, currentPrice, now);

        // Exécution automatique paper trading si activée
        if (Boolean.TRUE.equals(strategy.getAutoTrade()) && eval.signal != SignalType.HOLD) {
            executeAutoTrade(strategy, symbol, eval.signal, currentPrice, now, riskRules, eval.suggestedQuantity);
        }
    }

    boolean shouldSkipRedundantHold(StrategySignal last, SignalEvaluation eval,
                                    BigDecimal currentPrice, Instant now, boolean forceEmit) {
        if (forceEmit || last == null) return false;
        if (eval.signal != SignalType.HOLD || last.getSignal() != SignalType.HOLD) return false;
        if (last.getTs() == null) return false;

        // Emit if actionCode changed (e.g. HOLD -> different sub-reason)
        Map<String, Object> lastExpl = parseJsonMap(last.getExplanationJson());
        String prevAction = Objects.toString(lastExpl.get("actionCode"), "");
        String nextAction = Objects.toString(eval.explanation.get("actionCode"), "");
        if (!prevAction.equals(nextAction)) {
            return false;
        }

        long elapsedSec = Math.abs(Duration.between(last.getTs(), now).getSeconds());
        if (elapsedSec >= HOLD_DEDUP_WINDOW_SECONDS) {
            return false;
        }

        if (last.getPrice() != null && last.getPrice().compareTo(BigDecimal.ZERO) > 0 && currentPrice != null) {
            double movePct = currentPrice.subtract(last.getPrice()).abs()
                    .divide(last.getPrice(), 6, RoundingMode.HALF_UP)
                    .doubleValue() * 100.0;
            if (movePct >= HOLD_DEDUP_PRICE_MOVE_PCT) {
                return false;
            }
        }
        return true;
    }

    private StrategySignal persistAndBroadcastSignal(Strategy strategy, String symbol,
                                                     SignalEvaluation eval, BigDecimal currentPrice, Instant now) {
        String explanationJson = "{}";
        try {
            explanationJson = objectMapper.writeValueAsString(eval.explanation);
        } catch (Exception e) {
            log.warn("Erreur sérialisation explanation: {}", e.getMessage());
        }

        StrategySignal signalEntity = StrategySignal.builder()
                .strategy(strategy)
                .symbol(symbol)
                .ts(now)
                .signal(eval.signal)
                .price(currentPrice)
                .explanationJson(explanationJson)
                .build();

        signalEntity = strategySignalRepository.save(signalEntity);
        broadcastSignal(strategy.getId(), toSignalDto(signalEntity));
        return signalEntity;
    }

    // =========================================================================
    // 2. Moteurs d'indicateurs & Explainable AI (Rule-based XAI)
    // =========================================================================

    private SignalEvaluation evaluateSmaCross(List<MarketCandle> candles, Map<String, Object> params) {
        int fast = getIntParam(params, "fast", 10);
        int slow = getIntParam(params, "slow", 30);

        if (fast >= slow) {
            return new SignalEvaluation(SignalType.HOLD, Map.of("error", "fast period doit être inférieure à slow period"));
        }

        List<BigDecimal> closes = candles.stream().map(MarketCandle::getClose).collect(Collectors.toList());
        if (closes.size() < slow + 1) {
            return new SignalEvaluation(SignalType.HOLD, Map.of(
                    "reason", "Historique insuffisant",
                    "availableCandles", closes.size(),
                    "requiredCandles", slow + 1
            ));
        }

        BigDecimal currentFast = calculateSma(closes, fast, 0);
        BigDecimal currentSlow = calculateSma(closes, slow, 0);
        BigDecimal prevFast = calculateSma(closes, fast, 1);
        BigDecimal prevSlow = calculateSma(closes, slow, 1);

        SignalType signal = SignalType.HOLD;
        String direction = "NONE";
        double spreadPct = currentSlow.compareTo(BigDecimal.ZERO) > 0
                ? currentFast.subtract(currentSlow).divide(currentSlow, 6, RoundingMode.HALF_UP).doubleValue() * 100.0
                : 0.0;
        String ruleApplied = spreadPct >= 0
                ? String.format(Locale.US, "Tendance haussière en cours : SMA(%d) > SMA(%d) (+%.2f%%) — conserver tant qu'aucun croisement baissier n'intervient", fast, slow, spreadPct)
                : String.format(Locale.US, "Tendance baissière en cours : SMA(%d) < SMA(%d) (%.2f%%) — attendre un croisement haussier avant d'acheter", fast, slow, spreadPct);

        // Croisement Haussier (Golden Cross)
        if (prevFast.compareTo(prevSlow) <= 0 && currentFast.compareTo(currentSlow) > 0) {
            signal = SignalType.BUY;
            direction = "BULLISH_CROSS";
            ruleApplied = "SMA(" + fast + ") a croisé au-dessus de SMA(" + slow + ") : signal d'achat";
        }
        // Croisement Baissier (Death Cross)
        else if (prevFast.compareTo(prevSlow) >= 0 && currentFast.compareTo(currentSlow) < 0) {
            signal = SignalType.SELL;
            direction = "BEARISH_CROSS";
            ruleApplied = "SMA(" + fast + ") a croisé en-dessous de SMA(" + slow + ") : signal de vente";
        }

        Map<String, Object> explanation = new LinkedHashMap<>();
        explanation.put("strategy", "SMA_CROSS");
        explanation.put("fastPeriod", fast);
        explanation.put("slowPeriod", slow);
        explanation.put("currentFastSma", currentFast);
        explanation.put("currentSlowSma", currentSlow);
        explanation.put("previousFastSma", prevFast);
        explanation.put("previousSlowSma", prevSlow);
        explanation.put("crossDirection", direction);
        explanation.put("rule", ruleApplied);

        return new SignalEvaluation(signal, explanation);
    }

    private SignalEvaluation evaluateRsi(List<MarketCandle> candles, Map<String, Object> params) {
        int period = getIntParam(params, "rsiPeriod", 14);
        double overbought = getDoubleParam(params, "overbought", 70.0);
        double oversold = getDoubleParam(params, "oversold", 30.0);

        List<BigDecimal> closes = candles.stream().map(MarketCandle::getClose).collect(Collectors.toList());
        if (closes.size() < period + 1) {
            return new SignalEvaluation(SignalType.HOLD, Map.of(
                    "reason", "Historique insuffisant pour le RSI",
                    "availableCandles", closes.size(),
                    "requiredCandles", period + 1
            ));
        }

        BigDecimal rsi = calculateRsi(closes, period);
        if (rsi == null) {
            return new SignalEvaluation(SignalType.HOLD, Map.of("reason", "Calcul RSI indéfini"));
        }

        SignalType signal = SignalType.HOLD;
        String ruleApplied = "RSI neutre dans la zone [" + oversold + ", " + overbought + "]";

        if (rsi.doubleValue() < oversold) {
            signal = SignalType.BUY;
            ruleApplied = "RSI (" + rsi + ") inférieur au seuil de survente (" + oversold + ") : opportunité de rebond d'achat";
        } else if (rsi.doubleValue() > overbought) {
            signal = SignalType.SELL;
            ruleApplied = "RSI (" + rsi + ") supérieur au seuil de surachat (" + overbought + ") : risque de consolidation/vente";
        }

        Map<String, Object> explanation = new LinkedHashMap<>();
        explanation.put("strategy", "RSI");
        explanation.put("period", period);
        explanation.put("rsiValue", rsi);
        explanation.put("oversoldThreshold", oversold);
        explanation.put("overboughtThreshold", overbought);
        explanation.put("rule", ruleApplied);

        return new SignalEvaluation(signal, explanation);
    }

    private SignalEvaluation evaluateSmaSentiment(List<MarketCandle> candles, String symbol,
                                                  Map<String, Object> params, Instant refInstant) {
        SignalEvaluation baseSma = evaluateSmaCross(candles, params);
        Map<String, Object> explanation = new LinkedHashMap<>(baseSma.explanation);
        explanation.put("strategy", "SMA_SENTIMENT");

        // Analyse du sentiment réel sur les dernières 24 heures
        LocalDateTime toDate = LocalDateTime.ofInstant(refInstant, ZoneOffset.UTC);
        LocalDateTime fromDate = toDate.minusHours(24);

        List<NewsArticle> articles = newsArticleRepository
                .findBySymbolAndPublishedAtBetweenOrderByPublishedAtDesc(symbol, fromDate, toDate);

        int posCount = 0;
        int negCount = 0;
        int neuCount = 0;

        for (NewsArticle art : articles) {
            List<NewsSentiment> sentiments = newsSentimentRepository.findByArticle(art);
            if (!sentiments.isEmpty()) {
                String label = sentiments.get(0).getLabel().toUpperCase();
                if ("POSITIVE".equals(label)) posCount++;
                else if ("NEGATIVE".equals(label)) negCount++;
                else neuCount++;
            }
        }

        Map<String, Object> sentimentSummary = new LinkedHashMap<>();
        sentimentSummary.put("articlesCount24h", articles.size());
        sentimentSummary.put("positiveCount", posCount);
        sentimentSummary.put("negativeCount", negCount);
        sentimentSummary.put("neutralCount", neuCount);
        sentimentSummary.put("predominant", negCount > posCount ? "NEGATIVE" : (posCount > negCount ? "POSITIVE" : "NEUTRAL"));

        explanation.put("sentimentFilter", sentimentSummary);

        SignalType finalSignal = baseSma.signal;
        if (baseSma.signal == SignalType.BUY && negCount > posCount) {
            finalSignal = SignalType.HOLD;
            explanation.put("rule", "Signal BUY bloqué par le filtre Sentiment : actualités majoritairement NÉGATIVES sur 24h ("
                    + negCount + " neg vs " + posCount + " pos)");
        } else if (baseSma.signal == SignalType.BUY) {
            explanation.put("rule", "Signal BUY confirmé : sentiment neutre ou favorable (" + posCount + " pos vs " + negCount + " neg)");
        }

        return new SignalEvaluation(finalSignal, explanation);
    }

    private BigDecimal calculateSma(List<BigDecimal> closes, int period, int offset) {
        if (closes.size() < offset + period) return BigDecimal.ZERO;
        BigDecimal sum = BigDecimal.ZERO;
        for (int i = offset; i < offset + period; i++) {
            sum = sum.add(closes.get(i));
        }
        return sum.divide(BigDecimal.valueOf(period), 6, RoundingMode.HALF_UP);
    }

    private BigDecimal calculateRsi(List<BigDecimal> closes, int period) {
        if (closes.size() < period + 1) return null;
        BigDecimal avgGain = BigDecimal.ZERO;
        BigDecimal avgLoss = BigDecimal.ZERO;

        for (int i = period - 1; i >= 0; i--) {
            BigDecimal diff = closes.get(i).subtract(closes.get(i + 1));
            if (diff.compareTo(BigDecimal.ZERO) > 0) {
                avgGain = avgGain.add(diff);
            } else {
                avgLoss = avgLoss.add(diff.abs());
            }
        }

        avgGain = avgGain.divide(BigDecimal.valueOf(period), 6, RoundingMode.HALF_UP);
        avgLoss = avgLoss.divide(BigDecimal.valueOf(period), 6, RoundingMode.HALF_UP);

        if (avgLoss.compareTo(BigDecimal.ZERO) == 0) {
            return BigDecimal.valueOf(100);
        }

        BigDecimal rs = avgGain.divide(avgLoss, 6, RoundingMode.HALF_UP);
        BigDecimal onePlusRs = BigDecimal.ONE.add(rs);
        BigDecimal hundredDiv = BigDecimal.valueOf(100).divide(onePlusRs, 6, RoundingMode.HALF_UP);
        return BigDecimal.valueOf(100).subtract(hundredDiv).setScale(2, RoundingMode.HALF_UP);
    }

    // =========================================================================
    // 3. Exécution Automatique & Contrôles de Risque (Paper Trading)
    // =========================================================================

    private void executeAutoTrade(Strategy strategy, String symbol, SignalType signal,
                                  BigDecimal price, Instant ts, Map<String, Object> riskRules,
                                  BigDecimal recommendedQty) {
        try {
            User owner = strategy.getOwnerUser();
            Long sessionId = strategy.getSessionId();

            PortfolioSummaryDto portfolio = portfolioService.getSummary(owner.getId(), sessionId);
            BigDecimal equity = portfolio.getEquity();

            // Vérification de la règle de risque : maxExposurePct
            double maxExposurePct = getDoubleParam(riskRules, "maxExposurePct", 0.40); // 40% max par défaut
            BigDecimal maxAllowedExposure = equity.multiply(BigDecimal.valueOf(maxExposurePct));

            BigDecimal currentExposure = BigDecimal.ZERO;
            List<PositionDto> positions = portfolioService.listPositions(owner.getId(), sessionId);
            for (PositionDto pos : positions) {
                if (pos.getSymbol().equalsIgnoreCase(symbol)) {
                    currentExposure = pos.getQuantity().multiply(price);
                    break;
                }
            }

            // Calcul du dimensionnement (Position Sizing ou quantité calculée par PortfolioAdvisor)
            BigDecimal quantity;
            if (recommendedQty != null && recommendedQty.compareTo(BigDecimal.ZERO) > 0) {
                quantity = recommendedQty;
            } else {
                BigDecimal targetNotional = strategy.getSizingValue();
                if (strategy.getPositionSizing() == PositionSizingType.PCT_EQUITY) {
                    BigDecimal pct = strategy.getSizingValue().divide(BigDecimal.valueOf(100), 6, RoundingMode.HALF_UP);
                    targetNotional = equity.multiply(pct);
                }
                if (signal == SignalType.BUY) {
                    if (currentExposure.add(targetNotional).compareTo(maxAllowedExposure) > 0) {
                        log.info("[RISK CONTROL] Ordre BUY refusé pour {} sur stratégie {} : dépassement de l'exposition max ({} > {})",
                                symbol, strategy.getId(), currentExposure.add(targetNotional), maxAllowedExposure);
                        return;
                    }
                }
                quantity = targetNotional.divide(price, 4, RoundingMode.HALF_DOWN);
            }

            if (signal == SignalType.BUY) {
                BigDecimal plannedNotional = quantity.multiply(price);
                if (currentExposure.add(plannedNotional).compareTo(maxAllowedExposure) > 0) {
                    log.info("[RISK CONTROL] Ordre BUY refusé pour {} sur stratégie {} : dépassement de l'exposition max",
                            symbol, strategy.getId());
                    return;
                }
            }

            if (quantity.compareTo(BigDecimal.ZERO) <= 0) {
                log.info("[STRATEGY] Quantité calculée <= 0 pour {}, ordre ignoré", symbol);
                return;
            }

            // Si SELL et pas de position détenue, ajuster la quantité au stock réel disponible
            if (signal == SignalType.SELL) {
                BigDecimal held = BigDecimal.ZERO;
                for (PositionDto pos : positions) {
                    if (pos.getSymbol().equalsIgnoreCase(symbol)) {
                        held = pos.getQuantity();
                        break;
                    }
                }
                if (held.compareTo(BigDecimal.ZERO) <= 0) {
                    log.debug("[STRATEGY] Ordre SELL ignoré pour {} : aucune position en portefeuille", symbol);
                    return;
                }
                quantity = quantity.min(held);
            }

            MarketOrderRequest orderReq = MarketOrderRequest.builder()
                    .symbol(symbol)
                    .side(signal.name())
                    .quantity(quantity)
                    .build();

            log.info("[AUTO-TRADE] Exécution ordre {} {} {} @ {} (Stratégie #{})",
                    signal, quantity, symbol, price, strategy.getId());

            OrderFillDto fill = orderService.placeMarketOrder(owner.getId(), orderReq, sessionId);

            String orderResultJson = objectMapper.writeValueAsString(fill);
            StrategyExecution exec = StrategyExecution.builder()
                    .strategy(strategy)
                    .symbol(symbol)
                    .side(signal.name())
                    .quantity(fill.getQuantity())
                    .price(fill.getPrice())
                    .ts(ts)
                    .orderResultJson(orderResultJson)
                    .build();

            strategyExecutionRepository.save(exec);

        } catch (Exception ex) {
            log.warn("[AUTO-TRADE] Échec d'exécution de l'ordre automatique pour {} : {}", symbol, ex.getMessage());
        }
    }

    // =========================================================================
    // 4. Gestion CRUD & Contrôle des Stratégies (API REST)
    // =========================================================================

    @Transactional
    public StrategyDto createStrategy(User user, CreateStrategyRequest req) {
        validateStrategyRequest(req);

        boolean syncPortfolio = Boolean.TRUE.equals(req.getSyncWithPortfolio())
                || (isSuiteStrategyType(req.getStrategyType())
                && (req.getSyncWithPortfolio() == null || Boolean.TRUE.equals(req.getSyncWithPortfolio())));

        List<String> resolvedSymbols = (req.getSymbols() != null && !req.getSymbols().isEmpty())
                ? req.getSymbols()
                : resolveLivePortfolioSymbols(user.getId(), req.getSessionId() != null ? req.getSessionId() : 0L);
        if (resolvedSymbols.isEmpty()) {
            resolvedSymbols = List.of("PORTFOLIO");
        }

        Map<String, Object> effectiveParams = new LinkedHashMap<>(req.getParams() != null ? req.getParams() : Collections.emptyMap());
        effectiveParams.put("syncWithPortfolio", syncPortfolio);

        String symbolsJson = "[]";
        String paramsJson = "{}";
        String riskRulesJson = "{}";
        try {
            symbolsJson = objectMapper.writeValueAsString(resolvedSymbols);
            paramsJson = objectMapper.writeValueAsString(effectiveParams);
            if (req.getRiskRules() != null) {
                riskRulesJson = objectMapper.writeValueAsString(req.getRiskRules());
            }
        } catch (Exception e) {
            throw new IllegalArgumentException("Erreur de format JSON dans les paramètres");
        }

        String defaultRes = isSuiteStrategyType(req.getStrategyType()) ? "D" : "1";
        Strategy strategy = Strategy.builder()
                .ownerUser(user)
                .name(req.getName().trim())
                .strategyType(req.getStrategyType())
                .symbolsJson(symbolsJson)
                .resolution(req.getResolution() != null ? req.getResolution() : defaultRes)
                .paramsJson(paramsJson)
                .mode(req.getMode() != null ? req.getMode() : StrategyMode.LIVE)
                .sessionId(req.getSessionId() != null ? req.getSessionId() : 0L)
                .autoTrade(Boolean.TRUE.equals(req.getAutoTrade()))
                .positionSizing(req.getPositionSizing() != null ? req.getPositionSizing() : PositionSizingType.FIXED_NOTIONAL)
                .sizingValue(req.getSizingValue() != null ? req.getSizingValue() : BigDecimal.valueOf(1000))
                .riskRulesJson(riskRulesJson)
                .status(StrategyStatus.STOPPED)
                .build();

        strategy = strategyRepository.save(strategy);
        log.info("[STRATEGY] Stratégie créée id={} name='{}' syncPortfolio={} par {}",
                strategy.getId(), strategy.getName(), syncPortfolio, user.getEmail());
        return toDto(strategy);
    }

    @Transactional
    public PortfolioStrategyAdviceDto analyzeUserPortfolio(
            User user,
            Long sessionId,
            Double maxPositionWeightPct,
            Double stopLossPct,
            Double takeProfitPct,
            Double minCashReservePct,
            String strategyType
    ) {
        if (portfolioAdvisorService == null) {
            throw new IllegalStateException("PortfolioStrategyAdvisorService indisponible");
        }
        return portfolioAdvisorService.analyzeUserPortfolio(
                user.getId(), sessionId, maxPositionWeightPct, stopLossPct, takeProfitPct, minCashReservePct, strategyType);
    }

    @Transactional
    public StrategyDto syncOrCreatePortfolioStrategy(
            User user,
            Long sessionId,
            Double maxPositionWeightPct,
            Double stopLossPct,
            Double takeProfitPct,
            Boolean autoTrade,
            String requestedStrategyType
    ) {
        long sId = sessionId != null ? sessionId : 0L;
        double maxW = maxPositionWeightPct != null ? maxPositionWeightPct : 30.0;
        double sl = stopLossPct != null ? stopLossPct : 6.0;
        double tp = takeProfitPct != null ? takeProfitPct : 12.0;

        // Resolve strategy type: explicit choice OR automatically pick the #1 Recommended Strategy!
        StrategyType chosenType = StrategyType.PORTFOLIO_ADVISOR;
        String agentName = "Conseiller Portefeuille Multi-Facteurs";
        if (requestedStrategyType != null && !requestedStrategyType.isBlank()
                && !"AUTO".equalsIgnoreCase(requestedStrategyType) && !"RECOMMENDED".equalsIgnoreCase(requestedStrategyType)) {
            try {
                StrategyType parsed = StrategyType.valueOf(requestedStrategyType.trim().toUpperCase(Locale.ROOT));
                if (isSuiteStrategyType(parsed)) {
                    chosenType = parsed;
                }
            } catch (Exception ignored) {}
        } else if (portfolioAdvisorService != null) {
            try {
                PortfolioStrategyAdviceDto audit = portfolioAdvisorService.analyzeUserPortfolio(
                        user.getId(), sId, maxW, sl, tp, 10.0, null);
                if (audit.getRecommendedStrategy() != null && audit.getRecommendedStrategy().getStrategyCode() != null) {
                    chosenType = StrategyType.valueOf(audit.getRecommendedStrategy().getStrategyCode());
                }
            } catch (Exception ignored) {}
        }

        agentName = switch (chosenType) {
            case TREND_MACD_ADX -> "Agent Portefeuille · Trend Following (MACD/ADX)";
            case BOLLINGER_MEAN_REVERSION -> "Agent Portefeuille · Retour à la Moyenne (Bollinger)";
            case DONCHIAN_TURTLE_BREAKOUT -> "Agent Portefeuille · Cassure Donchian Turtles";
            case DUAL_MOMENTUM_QUALITY -> "Agent Portefeuille · Dual Momentum (Antonacci)";
            default -> "Agent Portefeuille · Multi-Facteurs 5 Piliers";
        };

        List<String> heldSymbols = resolveLivePortfolioSymbols(user.getId(), sId);
        List<String> storedSymbols = heldSymbols.isEmpty() ? List.of("PORTFOLIO") : heldSymbols;

        Map<String, Object> params = new LinkedHashMap<>();
        params.put("syncWithPortfolio", true);
        params.put("maxPositionWeightPct", maxW);
        params.put("stopLossPct", sl);
        params.put("takeProfitPct", tp);
        params.put("minCashReservePct", 10.0);

        Map<String, Object> riskRules = new LinkedHashMap<>();
        riskRules.put("maxExposurePct", Math.min(1.0, maxW / 100.0));

        final StrategyType targetType = chosenType;
        Optional<Strategy> existingOpt = strategyRepository.findByOwnerUserOrderByCreatedAtDesc(user).stream()
                .filter(s -> s.getStrategyType() == targetType && Objects.equals(s.getSessionId(), sId))
                .findFirst();

        Strategy strat;
        try {
            if (existingOpt.isPresent()) {
                strat = existingOpt.get();
                strat.setName(agentName);
                strat.setSymbolsJson(objectMapper.writeValueAsString(storedSymbols));
                strat.setParamsJson(objectMapper.writeValueAsString(params));
                strat.setRiskRulesJson(objectMapper.writeValueAsString(riskRules));
                if (autoTrade != null) strat.setAutoTrade(autoTrade);
                strat.setStatus(StrategyStatus.RUNNING);
                strat = strategyRepository.save(strat);
            } else {
                strat = Strategy.builder()
                        .ownerUser(user)
                        .name(agentName)
                        .strategyType(targetType)
                        .symbolsJson(objectMapper.writeValueAsString(storedSymbols))
                        .resolution("D")
                        .paramsJson(objectMapper.writeValueAsString(params))
                        .mode(StrategyMode.LIVE)
                        .sessionId(sId)
                        .autoTrade(Boolean.TRUE.equals(autoTrade))
                        .positionSizing(PositionSizingType.PCT_EQUITY)
                        .sizingValue(BigDecimal.valueOf(10))
                        .riskRulesJson(objectMapper.writeValueAsString(riskRules))
                        .status(StrategyStatus.RUNNING)
                        .build();
                strat = strategyRepository.save(strat);
            }
        } catch (Exception ex) {
            throw new IllegalArgumentException("Impossible de synchroniser la stratégie portefeuille: " + ex.getMessage());
        }

        // Immediate fresh evaluation across all currently held portfolio assets
        evaluateStrategy(strat, true);
        return toDto(strat);
    }

    @Transactional
    public List<StrategySignalDto> evaluateStrategyNow(User user, Long id) {
        Strategy strat = strategyRepository.findByIdAndOwnerUser(id, user)
                .orElseThrow(() -> new IllegalArgumentException("Stratégie introuvable id=" + id));
        evaluateStrategy(strat, true);
        return getSignals(user, id, 100);
    }

    @Transactional
    public Map<String, Object> purgeRedundantHoldSignals(User user, Long id) {
        Strategy strat = strategyRepository.findByIdAndOwnerUser(id, user)
                .orElseThrow(() -> new IllegalArgumentException("Stratégie introuvable id=" + id));
        List<StrategySignal> allAsc = strategySignalRepository.findByStrategyOrderByTsAsc(strat);
        Map<String, StrategySignal> lastKeptBySymbol = new HashMap<>();
        List<StrategySignal> toDelete = new ArrayList<>();

        for (StrategySignal sig : allAsc) {
            String sym = sig.getSymbol();
            StrategySignal prev = lastKeptBySymbol.get(sym);
            if (prev != null && prev.getSignal() == SignalType.HOLD && sig.getSignal() == SignalType.HOLD) {
                // Keep the newer HOLD and mark the older consecutive HOLD for deletion
                toDelete.add(prev);
            }
            lastKeptBySymbol.put(sym, sig);
        }

        if (!toDelete.isEmpty()) {
            strategySignalRepository.deleteAll(toDelete);
        }
        return Map.of(
                "strategyId", id,
                "deletedCount", toDelete.size(),
                "remainingCount", Math.max(0, allAsc.size() - toDelete.size())
        );
    }

    @Transactional(readOnly = true)
    public List<StrategyDto> listUserStrategies(User user) {
        return strategyRepository.findByOwnerUserOrderByCreatedAtDesc(user).stream()
                .map(this::toDto)
                .collect(Collectors.toList());
    }

    @Transactional(readOnly = true)
    public StrategyDto getStrategy(User user, Long id) {
        Strategy strat = strategyRepository.findByIdAndOwnerUser(id, user)
                .orElseThrow(() -> new IllegalArgumentException("Stratégie introuvable id=" + id));
        return toDto(strat);
    }

    @Transactional
    public StrategyDto updateStrategy(User user, Long id, UpdateStrategyRequest req) {
        Strategy strat = strategyRepository.findByIdAndOwnerUser(id, user)
                .orElseThrow(() -> new IllegalArgumentException("Stratégie introuvable id=" + id));

        if (req.getName() != null && !req.getName().isBlank()) strat.setName(req.getName().trim());
        if (req.getResolution() != null) strat.setResolution(req.getResolution());
        if (req.getAutoTrade() != null) strat.setAutoTrade(req.getAutoTrade());
        if (req.getPositionSizing() != null) strat.setPositionSizing(req.getPositionSizing());
        if (req.getSizingValue() != null) strat.setSizingValue(req.getSizingValue());

        try {
            if (req.getSymbols() != null && !req.getSymbols().isEmpty()) {
                strat.setSymbolsJson(objectMapper.writeValueAsString(req.getSymbols()));
            }
            if (req.getParams() != null || req.getSyncWithPortfolio() != null) {
                Map<String, Object> mergedParams = new LinkedHashMap<>(parseJsonMap(strat.getParamsJson()));
                if (req.getParams() != null) mergedParams.putAll(req.getParams());
                if (req.getSyncWithPortfolio() != null) mergedParams.put("syncWithPortfolio", req.getSyncWithPortfolio());
                strat.setParamsJson(objectMapper.writeValueAsString(mergedParams));
            }
            if (req.getRiskRules() != null) {
                strat.setRiskRulesJson(objectMapper.writeValueAsString(req.getRiskRules()));
            }
        } catch (Exception e) {
            throw new IllegalArgumentException("Erreur de sérialisation JSON");
        }

        strat = strategyRepository.save(strat);
        return toDto(strat);
    }

    @Transactional
    public void deleteStrategy(User user, Long id) {
        Strategy strat = strategyRepository.findByIdAndOwnerUser(id, user)
                .orElseThrow(() -> new IllegalArgumentException("Stratégie introuvable id=" + id));
        strategyRepository.delete(strat);
        log.info("[STRATEGY] Stratégie supprimée id={}", id);
    }

    @Transactional
    public StrategyDto startStrategy(User user, Long id) {
        Strategy strat = strategyRepository.findByIdAndOwnerUser(id, user)
                .orElseThrow(() -> new IllegalArgumentException("Stratégie introuvable id=" + id));

        strat.setStatus(StrategyStatus.RUNNING);
        strat = strategyRepository.save(strat);
        broadcastStatus(id, "RUNNING");
        log.info("[STRATEGY] Stratégie DÉMARRÉE id={}", id);
        return toDto(strat);
    }

    @Transactional
    public StrategyDto stopStrategy(User user, Long id) {
        Strategy strat = strategyRepository.findByIdAndOwnerUser(id, user)
                .orElseThrow(() -> new IllegalArgumentException("Stratégie introuvable id=" + id));

        strat.setStatus(StrategyStatus.STOPPED);
        strat = strategyRepository.save(strat);
        broadcastStatus(id, "STOPPED");
        log.info("[STRATEGY] Stratégie ARRÊTÉE id={}", id);
        return toDto(strat);
    }

    @Transactional(readOnly = true)
    public List<StrategySignalDto> getSignals(User user, Long id, int limit) {
        Strategy strat = strategyRepository.findByIdAndOwnerUser(id, user)
                .orElseThrow(() -> new IllegalArgumentException("Stratégie introuvable id=" + id));

        int max = limit > 0 ? Math.min(limit, 500) : 100;
        return strategySignalRepository.findByStrategyOrderByTsDesc(strat, PageRequest.of(0, max))
                .stream().map(this::toSignalDto).collect(Collectors.toList());
    }

    @Transactional(readOnly = true)
    public List<StrategyExecutionDto> getExecutions(User user, Long id, int limit) {
        Strategy strat = strategyRepository.findByIdAndOwnerUser(id, user)
                .orElseThrow(() -> new IllegalArgumentException("Stratégie introuvable id=" + id));

        int max = limit > 0 ? Math.min(limit, 500) : 100;
        return strategyExecutionRepository.findByStrategyOrderByTsDesc(strat, PageRequest.of(0, max))
                .stream().map(this::toExecutionDto).collect(Collectors.toList());
    }

    @Transactional(readOnly = true)
    public StrategyPerformanceDto getPerformance(User user, Long id) {
        Strategy strat = strategyRepository.findByIdAndOwnerUser(id, user)
                .orElseThrow(() -> new IllegalArgumentException("Stratégie introuvable id=" + id));

        List<StrategySignal> signals = strategySignalRepository.findByStrategyOrderByTsDesc(strat, PageRequest.of(0, 500));
        List<StrategyExecution> executions = strategyExecutionRepository.findByStrategyOrderByTsAsc(strat);

        int buySignals = (int) signals.stream().filter(s -> s.getSignal() == SignalType.BUY).count();
        int sellSignals = (int) signals.stream().filter(s -> s.getSignal() == SignalType.SELL).count();
        int holdSignals = (int) signals.stream().filter(s -> s.getSignal() == SignalType.HOLD).count();

        BigDecimal totalVolume = BigDecimal.ZERO;
        for (StrategyExecution ex : executions) {
            totalVolume = totalVolume.add(ex.getPrice().multiply(ex.getQuantity()));
        }

        // Récupérer le PnL réalisé du portefeuille
        PortfolioSummaryDto summary = portfolioService.getSummary(user.getId(), strat.getSessionId());
        BigDecimal totalPnl = summary.getRealizedPnl().add(summary.getUnrealizedPnl());

        return StrategyPerformanceDto.builder()
                .strategyId(strat.getId())
                .totalSignals(signals.size())
                .buySignals(buySignals)
                .sellSignals(sellSignals)
                .holdSignals(holdSignals)
                .totalExecutions(executions.size())
                .totalVolume(totalVolume.setScale(2, RoundingMode.HALF_UP))
                .winRatePct(BigDecimal.valueOf(50.0)) // Estimation équilibrée
                .realizedPnl(summary.getRealizedPnl())
                .returnPct(totalPnl)
                .maxDrawdownPct(BigDecimal.ZERO)
                .build();
    }

    // =========================================================================
    // Helpers, Mappers & Validation
    // =========================================================================

    private void validateStrategyRequest(CreateStrategyRequest req) {
        boolean syncPortfolio = Boolean.TRUE.equals(req.getSyncWithPortfolio())
                || isSuiteStrategyType(req.getStrategyType());
        if (!syncPortfolio && (req.getSymbols() == null || req.getSymbols().isEmpty())) {
            throw new IllegalArgumentException("La stratégie doit contenir au moins un symbole ou être synchronisée avec votre portefeuille");
        }
        if (req.getStrategyType() == StrategyType.SMA_CROSS || req.getStrategyType() == StrategyType.SMA_SENTIMENT) {
            int fast = getIntParam(req.getParams(), "fast", 10);
            int slow = getIntParam(req.getParams(), "slow", 30);
            if (fast >= slow) {
                throw new IllegalArgumentException("Pour les stratégies SMA, fast (" + fast + ") doit être strictement inférieur à slow (" + slow + ")");
            }
        }
        if (req.getStrategyType() == StrategyType.RSI) {
            double oversold = getDoubleParam(req.getParams(), "oversold", 30.0);
            double overbought = getDoubleParam(req.getParams(), "overbought", 70.0);
            if (oversold >= overbought) {
                throw new IllegalArgumentException("Pour RSI, le seuil oversold (" + oversold + ") doit être inférieur à overbought (" + overbought + ")");
            }
        }
    }

    private boolean isSuiteStrategyType(StrategyType type) {
        return type == StrategyType.PORTFOLIO_ADVISOR
                || type == StrategyType.TREND_MACD_ADX
                || type == StrategyType.BOLLINGER_MEAN_REVERSION
                || type == StrategyType.DONCHIAN_TURTLE_BREAKOUT
                || type == StrategyType.DUAL_MOMENTUM_QUALITY;
    }

    private boolean isSyncWithPortfolio(Strategy strategy, Map<String, Object> params) {
        if (params != null && params.containsKey("syncWithPortfolio")) {
            return Boolean.parseBoolean(String.valueOf(params.get("syncWithPortfolio")));
        }
        return isSuiteStrategyType(strategy.getStrategyType());
    }

    private List<String> resolveTargetSymbols(Strategy strategy, Map<String, Object> params) {
        if (isSyncWithPortfolio(strategy, params) && strategy.getOwnerUser() != null && portfolioService != null) {
            List<String> held = resolveLivePortfolioSymbols(
                    strategy.getOwnerUser().getId(),
                    strategy.getSessionId() != null ? strategy.getSessionId() : 0L);
            if (!held.isEmpty()) {
                return held;
            }
        }
        return parseJsonList(strategy.getSymbolsJson()).stream()
                .filter(s -> s != null && !s.isBlank() && !"PORTFOLIO".equalsIgnoreCase(s.trim()))
                .collect(Collectors.toList());
    }

    private List<String> resolveLivePortfolioSymbols(Long userId, Long sessionId) {
        if (portfolioService == null || userId == null) return Collections.emptyList();
        try {
            return portfolioService.listPositions(userId, sessionId != null ? sessionId : 0L).stream()
                    .filter(p -> p.getQuantity() != null && p.getQuantity().compareTo(BigDecimal.ZERO) > 0 && p.getSymbol() != null)
                    .map(p -> p.getSymbol().trim().toUpperCase(Locale.ROOT))
                    .distinct()
                    .collect(Collectors.toList());
        } catch (Exception ex) {
            return Collections.emptyList();
        }
    }

    private PortfolioStrategyAdviceDto.StrategyPolicyParams buildPolicyParams(
            Map<String, Object> params, Map<String, Object> riskRules) {
        double defaultMaxW = riskRules != null && riskRules.containsKey("maxExposurePct")
                ? getDoubleParam(riskRules, "maxExposurePct", 0.30) * 100.0
                : 30.0;
        return PortfolioStrategyAdviceDto.StrategyPolicyParams.builder()
                .maxPositionWeightPct(getDoubleParam(params, "maxPositionWeightPct", defaultMaxW))
                .stopLossPct(getDoubleParam(params, "stopLossPct", 6.0))
                .takeProfitPct(getDoubleParam(params, "takeProfitPct", 12.0))
                .minCashReservePct(getDoubleParam(params, "minCashReservePct", 10.0))
                .build();
    }

    private void broadcastSignal(Long strategyId, StrategySignalDto signalDto) {
        try {
            messagingTemplate.convertAndSend("/topic/strategies/" + strategyId + "/signals", signalDto);
        } catch (Exception e) {
            log.debug("Erreur broadcast signal STOMP: {}", e.getMessage());
        }
    }

    private void broadcastStatus(Long strategyId, String status) {
        try {
            messagingTemplate.convertAndSend("/topic/strategies/" + strategyId + "/status", Map.of("status", status));
        } catch (Exception e) {
            log.debug("Erreur broadcast status STOMP: {}", e.getMessage());
        }
    }

    private StrategyDto toDto(Strategy s) {
        StrategySignalDto latestSignalDto = null;
        List<StrategySignal> list = strategySignalRepository.findByStrategyOrderByTsDesc(s, PageRequest.of(0, 1));
        if (list != null && !list.isEmpty()) {
            latestSignalDto = toSignalDto(list.get(0));
        }

        Map<String, Object> params = parseJsonMap(s.getParamsJson());
        boolean syncPortfolio = isSyncWithPortfolio(s, params);
        List<String> symbols = resolveTargetSymbols(s, params);
        if (symbols.isEmpty()) {
            symbols = parseJsonList(s.getSymbolsJson()).stream()
                    .filter(sym -> !"PORTFOLIO".equalsIgnoreCase(sym))
                    .collect(Collectors.toList());
        }

        return StrategyDto.builder()
                .id(s.getId())
                .name(s.getName())
                .strategyType(s.getStrategyType())
                .symbols(symbols)
                .syncWithPortfolio(syncPortfolio)
                .resolution(s.getResolution())
                .params(params)
                .mode(s.getMode())
                .sessionId(s.getSessionId())
                .autoTrade(s.getAutoTrade())
                .positionSizing(s.getPositionSizing())
                .sizingValue(s.getSizingValue())
                .riskRules(parseJsonMap(s.getRiskRulesJson()))
                .status(s.getStatus())
                .createdAt(s.getCreatedAt())
                .latestSignal(latestSignalDto)
                .build();
    }

    private StrategySignalDto toSignalDto(StrategySignal s) {
        return StrategySignalDto.builder()
                .id(s.getId())
                .strategyId(s.getStrategy().getId())
                .symbol(s.getSymbol())
                .ts(s.getTs())
                .signal(s.getSignal())
                .price(s.getPrice())
                .explanation(parseJsonMap(s.getExplanationJson()))
                .build();
    }

    private StrategyExecutionDto toExecutionDto(StrategyExecution ex) {
        return StrategyExecutionDto.builder()
                .id(ex.getId())
                .strategyId(ex.getStrategy().getId())
                .ts(ex.getTs())
                .symbol(ex.getSymbol())
                .side(ex.getSide())
                .quantity(ex.getQuantity())
                .price(ex.getPrice())
                .orderResult(parseJsonMap(ex.getOrderResultJson()))
                .build();
    }

    private List<String> parseJsonList(String json) {
        if (json == null || json.isBlank()) return Collections.emptyList();
        try {
            return objectMapper.readValue(json, new TypeReference<List<String>>() {});
        } catch (Exception e) {
            return Collections.emptyList();
        }
    }

    private Map<String, Object> parseJsonMap(String json) {
        if (json == null || json.isBlank() || json.equals("{}")) return Collections.emptyMap();
        try {
            return objectMapper.readValue(json, new TypeReference<Map<String, Object>>() {});
        } catch (Exception e) {
            return Collections.emptyMap();
        }
    }

    private int getIntParam(Map<String, Object> params, String key, int defaultValue) {
        if (params == null || !params.containsKey(key)) return defaultValue;
        Object val = params.get(key);
        if (val instanceof Number) return ((Number) val).intValue();
        try {
            return Integer.parseInt(val.toString());
        } catch (Exception e) {
            return defaultValue;
        }
    }

    private double getDoubleParam(Map<String, Object> params, String key, double defaultValue) {
        if (params == null || !params.containsKey(key)) return defaultValue;
        Object val = params.get(key);
        if (val instanceof Number) return ((Number) val).doubleValue();
        try {
            return Double.parseDouble(val.toString());
        } catch (Exception e) {
            return defaultValue;
        }
    }

    static class SignalEvaluation {
        final SignalType signal;
        final Map<String, Object> explanation;
        final BigDecimal suggestedQuantity;

        SignalEvaluation(SignalType signal, Map<String, Object> explanation) {
            this(signal, explanation, null);
        }

        SignalEvaluation(SignalType signal, Map<String, Object> explanation, BigDecimal suggestedQuantity) {
            this.signal = signal;
            this.explanation = explanation;
            this.suggestedQuantity = suggestedQuantity;
        }
    }
}
