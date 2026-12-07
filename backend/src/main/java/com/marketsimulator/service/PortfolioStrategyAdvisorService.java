package com.marketsimulator.service;

import com.marketsimulator.domain.*;
import com.marketsimulator.dto.*;
import com.marketsimulator.dto.PortfolioStrategyAdviceDto.*;
import com.marketsimulator.repository.MarketCandleRepository;
import com.marketsimulator.repository.MarketQuoteRepository;
import com.marketsimulator.repository.NewsArticleRepository;
import com.marketsimulator.repository.NewsSentimentRepository;
import com.marketsimulator.service.market.MarketDataIngestionService;
import com.marketsimulator.service.multiasset.MultiAssetMarketService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.stream.Collectors;

/**
 * Institutional 5-pillar quantitative advisor directly bound to the user's real open portfolio positions.
 *
 * Evaluates every held asset across:
 *   1. Trend & Price Structure (EMA9, EMA21, SMA50, MACD 12/26/9)
 *   2. Momentum & Mean Reversion (Wilder RSI14, Bollinger %B)
 *   3. Position P&L vs PRU & SL/TP Discipline
 *   4. Portfolio Weight, Concentration Cap & Cash Reserve
 *   5. FinBERT 48h News Sentiment & ATR(14) Volatility Sizing
 *
 * Outputs transparent, quantified actions: BUY_MORE (Renforcer), HOLD (Conserver),
 * TRIM_PROFIT (Prendre profits), REBALANCE_TRIM (Alléger surpondération), or SELL_EXIT (Couper / Stop-Loss).
 */
@Service
@Slf4j
@RequiredArgsConstructor
public class PortfolioStrategyAdvisorService {

    private static final double DEFAULT_MAX_WEIGHT_PCT = 30.0;
    private static final double DEFAULT_STOP_LOSS_PCT = 6.0;
    private static final double DEFAULT_TAKE_PROFIT_PCT = 12.0;
    private static final double DEFAULT_MIN_CASH_PCT = 10.0;

    private final MarketCandleRepository candleRepository;
    private final NewsArticleRepository newsArticleRepository;
    private final NewsSentimentRepository newsSentimentRepository;
    private final MarketDataIngestionService marketDataIngestionService;

    @Lazy
    private final PortfolioService portfolioService;

    @Autowired(required = false)
    private FinnhubCandleService finnhubCandleService;

    @Autowired(required = false)
    @Lazy
    private MultiAssetMarketService multiAssetMarketService;

    @Autowired(required = false)
    private MarketQuoteRepository marketQuoteRepository;

    @Autowired(required = false)
    private QuantStrategySuiteService quantSuiteService;

    private QuantStrategySuiteService suite() {
        return quantSuiteService != null ? quantSuiteService : new QuantStrategySuiteService();
    }

    public PortfolioStrategyAdviceDto analyzeUserPortfolio(
            Long userId,
            Long sessionId,
            Double maxPositionWeightPct,
            Double stopLossPct,
            Double takeProfitPct,
            Double minCashReservePct
    ) {
        return analyzeUserPortfolio(userId, sessionId, maxPositionWeightPct, stopLossPct, takeProfitPct, minCashReservePct, null);
    }

    public PortfolioStrategyAdviceDto analyzeUserPortfolio(
            Long userId,
            Long sessionId,
            Double maxPositionWeightPct,
            Double stopLossPct,
            Double takeProfitPct,
            Double minCashReservePct,
            String requestedStrategyCode
    ) {
        long sId = sessionId != null ? sessionId : 0L;
        StrategyPolicyParams policy = StrategyPolicyParams.builder()
                .maxPositionWeightPct(clamp(maxPositionWeightPct, 10.0, 80.0, DEFAULT_MAX_WEIGHT_PCT))
                .stopLossPct(clamp(stopLossPct, 1.5, 30.0, DEFAULT_STOP_LOSS_PCT))
                .takeProfitPct(clamp(takeProfitPct, 3.0, 60.0, DEFAULT_TAKE_PROFIT_PCT))
                .minCashReservePct(clamp(minCashReservePct, 0.0, 50.0, DEFAULT_MIN_CASH_PCT))
                .build();

        PortfolioSummaryDto summary = portfolioService.getSummary(userId, sId);
        List<PositionDto> openPositions = portfolioService.listPositions(userId, sId).stream()
                .filter(p -> p.getQuantity() != null && p.getQuantity().compareTo(BigDecimal.ZERO) > 0)
                .collect(Collectors.toList());

        BigDecimal equity = safePositive(summary.getEquity(), BigDecimal.valueOf(100_000));
        BigDecimal cash = summary.getCash() != null ? summary.getCash() : BigDecimal.ZERO;
        BigDecimal cashRatioPct = cash.multiply(BigDecimal.valueOf(100))
                .divide(equity, 2, RoundingMode.HALF_UP);

        Instant now = Instant.now();
        QuantStrategySuiteService qs = suite();
        Map<String, List<OhlcBar>> barsBySymbol = new LinkedHashMap<>();
        Map<String, List<AssetStrategyVoteDto>> votesBySymbol = new LinkedHashMap<>();
        Map<String, PositionAdviceDto> baseAdviceBySymbol = new LinkedHashMap<>();
        Map<String, PositionDto> posBySymbol = new LinkedHashMap<>();

        for (PositionDto pos : openPositions) {
            String sym = pos.getSymbol().trim().toUpperCase(Locale.ROOT);
            posBySymbol.put(sym, pos);
            AssetClass assetClass = resolveAssetClass(sym);
            CandleSeries series = loadChronologicalCandles(sym, now);
            BigDecimal livePrice = resolveLivePrice(sym, pos, series.bars());
            List<OhlcBar> syncedBars = syncLastBarWithLivePrice(series.bars(), livePrice);
            SentimentSnapshot sentiment = loadFinbertSentiment(sym, now);

            PositionAdviceDto baseAdvice = evaluateCore(
                    sym, assetClass, pos, livePrice, equity, cash,
                    syncedBars, series.sourceLabel(), sentiment, policy
            );

            QuantStrategySuiteService.StrategySignalResult liveFivePillarVote =
                    new QuantStrategySuiteService.StrategySignalResult(
                            StrategyType.PORTFOLIO_ADVISOR,
                            baseAdvice.getSignal(),
                            baseAdvice.getActionCode(),
                            baseAdvice.getActionLabel(),
                            baseAdvice.getCompositeScore(),
                            baseAdvice.getHeadlineSummary(),
                            String.format(Locale.US, "Score %+d/100 · P&L %+.1f%%",
                                    baseAdvice.getCompositeScore(),
                                    baseAdvice.getUnrealizedPnlPct() != null ? baseAdvice.getUnrealizedPnlPct().doubleValue() : 0.0),
                            Map.of()
                    );

            List<AssetStrategyVoteDto> votes = qs.compareAllStrategiesForAsset(syncedBars, liveFivePillarVote);
            barsBySymbol.put(sym, syncedBars);
            votesBySymbol.put(sym, votes);
            baseAdviceBySymbol.put(sym, baseAdvice);
        }

        // Build global empirical Strategy Leaderboard and elect the #1 Recommended Strategy
        List<StrategyBenchmarkDto> leaderboard = qs.buildPortfolioLeaderboard(barsBySymbol, votesBySymbol);
        StrategyBenchmarkDto recommended = leaderboard.isEmpty() ? null : leaderboard.get(0);

        // Select active strategy: explicit user selection OR automatically the #1 Recommended Strategy!
        StrategyType requestedType = qs.parseSuiteStrategyOrNull(requestedStrategyCode);
        StrategyType activeType = requestedType != null
                ? requestedType
                : (recommended != null
                ? Optional.ofNullable(qs.parseSuiteStrategyOrNull(recommended.getStrategyCode())).orElse(StrategyType.PORTFOLIO_ADVISOR)
                : StrategyType.PORTFOLIO_ADVISOR);
        QuantStrategySuiteService.StrategyMetadata activeMeta = qs.metadataFor(activeType);

        List<PositionAdviceDto> advices = new ArrayList<>();
        int buyCount = 0;
        int holdCount = 0;
        int sellCount = 0;

        for (Map.Entry<String, PositionAdviceDto> entry : baseAdviceBySymbol.entrySet()) {
            String sym = entry.getKey();
            PositionAdviceDto base = entry.getValue();
            List<AssetStrategyVoteDto> votes = votesBySymbol.getOrDefault(sym, List.of());
            AssetStrategyVoteDto bestForAsset = votes.stream().filter(AssetStrategyVoteDto::isBestForAsset).findFirst().orElse(null);
            AssetStrategyVoteDto activeVote = votes.stream()
                    .filter(v -> activeMeta.code().equals(v.getStrategyCode()))
                    .findFirst()
                    .orElse(null);

            PositionAdviceDto finalAdvice = (activeType != StrategyType.PORTFOLIO_ADVISOR && activeVote != null)
                    ? applyQuantStrategyOverlay(base, activeVote, activeMeta, equity, cash, policy)
                    : base;

            finalAdvice.setActiveStrategyCode(activeMeta.code());
            finalAdvice.setActiveStrategyName(activeMeta.name());
            finalAdvice.setStrategyComparison(votes);
            if (bestForAsset != null) {
                finalAdvice.setBestStrategyCode(bestForAsset.getStrategyCode());
                finalAdvice.setBestStrategyName(bestForAsset.getStrategyName());
                finalAdvice.setBestStrategyWinRatePct(bestForAsset.getHistoricalWinRatePct());
            }

            advices.add(finalAdvice);
            if (finalAdvice.getSignal() == SignalType.BUY) buyCount++;
            else if (finalAdvice.getSignal() == SignalType.SELL) sellCount++;
            else holdCount++;
        }

        // Order most urgent actions first (SELL_EXIT -> TRIM/REBALANCE -> BUY_MORE -> HOLD)
        advices.sort(Comparator
                .comparingInt((PositionAdviceDto a) -> actionUrgencyRank(a.getActionCode()))
                .thenComparingInt(a -> -Math.abs(a.getCompositeScore())));

        return PortfolioStrategyAdviceDto.builder()
                .evaluatedAt(now)
                .sessionId(sId)
                .totalEquity(equity.setScale(2, RoundingMode.HALF_UP))
                .cashBalance(cash.setScale(2, RoundingMode.HALF_UP))
                .cashRatioPct(cashRatioPct)
                .totalPositions(advices.size())
                .buyMoreCount(buyCount)
                .holdCount(holdCount)
                .sellOrTrimCount(sellCount)
                .activeStrategyCode(activeMeta.code())
                .activeStrategyName(activeMeta.name())
                .policy(policy)
                .recommendedStrategy(recommended)
                .strategyLeaderboard(leaderboard)
                .positions(advices)
                .build();
    }

    /**
     * Evaluates ANY of the 5 solid suite strategies on a single symbol for live Strategy Lab agents.
     */
    public PositionAdviceDto evaluateQuantStrategyForLiveSymbol(
            StrategyType strategyType,
            String rawSymbol,
            PositionDto heldPosition,
            BigDecimal totalEquity,
            BigDecimal cashBalance,
            StrategyPolicyParams policy,
            Instant now
    ) {
        String symbol = rawSymbol.trim().toUpperCase(Locale.ROOT);
        AssetClass assetClass = resolveAssetClass(symbol);
        CandleSeries series = loadChronologicalCandles(symbol, now);
        BigDecimal livePrice = resolveLivePrice(symbol, heldPosition, series.bars());
        List<OhlcBar> syncedBars = syncLastBarWithLivePrice(series.bars(), livePrice);
        SentimentSnapshot sentiment = loadFinbertSentiment(symbol, now);

        PositionAdviceDto base = evaluateCore(
                symbol, assetClass, heldPosition, livePrice, totalEquity, cashBalance,
                syncedBars, series.sourceLabel(), sentiment, policy
        );

        QuantStrategySuiteService qs = suite();
        QuantStrategySuiteService.StrategyMetadata meta = qs.metadataFor(strategyType);
        QuantStrategySuiteService.StrategySignalResult liveFivePillar = new QuantStrategySuiteService.StrategySignalResult(
                StrategyType.PORTFOLIO_ADVISOR, base.getSignal(), base.getActionCode(), base.getActionLabel(),
                base.getCompositeScore(), base.getHeadlineSummary(), "5 Piliers", Map.of()
        );
        List<AssetStrategyVoteDto> votes = qs.compareAllStrategiesForAsset(syncedBars, liveFivePillar);
        AssetStrategyVoteDto activeVote = votes.stream()
                .filter(v -> meta.code().equals(v.getStrategyCode()))
                .findFirst()
                .orElse(null);

        PositionAdviceDto out = (strategyType != StrategyType.PORTFOLIO_ADVISOR && activeVote != null)
                ? applyQuantStrategyOverlay(base, activeVote, meta, totalEquity, cashBalance, policy)
                : base;
        out.setActiveStrategyCode(meta.code());
        out.setActiveStrategyName(meta.name());
        out.setStrategyComparison(votes);
        votes.stream().filter(AssetStrategyVoteDto::isBestForAsset).findFirst().ifPresent(best -> {
            out.setBestStrategyCode(best.getStrategyCode());
            out.setBestStrategyName(best.getStrategyName());
            out.setBestStrategyWinRatePct(best.getHistoricalWinRatePct());
        });
        return out;
    }

    private List<OhlcBar> syncLastBarWithLivePrice(List<OhlcBar> bars, BigDecimal livePrice) {
        if (bars == null || bars.isEmpty()) return List.of();
        List<OhlcBar> copy = new ArrayList<>(bars);
        if (livePrice != null && livePrice.doubleValue() > 0) {
            double p = livePrice.doubleValue();
            OhlcBar last = copy.get(copy.size() - 1);
            copy.set(copy.size() - 1, new OhlcBar(last.open(), Math.max(last.high(), p), Math.min(last.low(), p), p));
        }
        return copy;
    }

    /**
     * Overlays a specialized institutional strategy's verdict onto a portfolio position while preserving
     * portfolio-level risk controls (weight cap, available cash, and emergency Stop-Loss protection).
     */
    private PositionAdviceDto applyQuantStrategyOverlay(
            PositionAdviceDto base,
            AssetStrategyVoteDto vote,
            QuantStrategySuiteService.StrategyMetadata meta,
            BigDecimal totalEquity,
            BigDecimal cashBalance,
            StrategyPolicyParams policy
    ) {
        double price = base.getCurrentPrice() != null ? base.getCurrentPrice().doubleValue() : 100.0;
        double qtyHeld = base.getQuantityHeld() != null ? base.getQuantityHeld().doubleValue() : 0.0;
        double marketValue = base.getMarketValue() != null ? base.getMarketValue().doubleValue() : 0.0;
        double weightPct = base.getPortfolioWeightPct() != null ? base.getPortfolioWeightPct().doubleValue() : 0.0;
        double pnlPct = base.getUnrealizedPnlPct() != null ? base.getUnrealizedPnlPct().doubleValue() : 0.0;
        double equity = totalEquity != null && totalEquity.doubleValue() > 0 ? totalEquity.doubleValue() : 100_000.0;
        double cash = cashBalance != null ? cashBalance.doubleValue() : 0.0;
        double cashRatioPct = (cash / equity) * 100.0;
        AssetClass assetClass = resolveAssetClass(base.getSymbol());

        // Emergency Stop-Loss override still protects capital if position is deeply breached
        if ("SELL_EXIT".equals(base.getActionCode()) && pnlPct <= -policy.getStopLossPct()) {
            return base;
        }

        SignalType sig = vote.getSignal();
        String actCode = vote.getActionCode();
        String actLabel = vote.getActionLabel();
        String side = "NONE";
        double sugQty = 0.0;
        double sugPct = 0.0;
        String headline = vote.getRationale();
        String plan;

        if (sig == SignalType.BUY) {
            boolean overweight = qtyHeld > 0 && weightPct >= policy.getMaxPositionWeightPct();
            boolean cashLow = cashRatioPct < policy.getMinCashReservePct() || cash < 100.0;
            if (overweight || cashLow) {
                sig = SignalType.HOLD;
                actCode = "HOLD";
                actLabel = overweight ? "CONSERVER (PLAFOND POIDS ATTEINT)" : "CONSERVER (CASH LIMITÉ)";
                headline = String.format(Locale.US,
                        "%s signale un achat (%+d/100) mais %s → conserver sans sur-exposer.",
                        meta.name(), vote.getScore(),
                        overweight ? String.format(Locale.US, "le poids atteint déjà %.1f%% (max %.0f%%)", weightPct, policy.getMaxPositionWeightPct())
                                : String.format(Locale.US, "le cash disponible est bas (%.1f%%)", cashRatioPct));
                plan = String.format(Locale.US, "Conserver vos %.4f %s. Garde-fou portefeuille actif (SL $%.2f · TP $%.2f).",
                        qtyHeld, base.getSymbol(), base.getSuggestedStopLoss().doubleValue(), base.getSuggestedTakeProfit().doubleValue());
            } else {
                side = "BUY";
                double maxVal = equity * (policy.getMaxPositionWeightPct() / 100.0);
                double headroom = Math.max(0.0, maxVal - marketValue);
                double deployable = Math.max(0.0, cash - equity * (policy.getMinCashReservePct() / 100.0));
                double addUsd = Math.min(Math.min(headroom * 0.55, deployable * 0.40), equity * 0.10);
                if (addUsd < price && assetClass == AssetClass.EQUITY && headroom >= price && deployable >= price) {
                    addUsd = price;
                }
                sugQty = roundOrderQty(addUsd / price, assetClass);
                sugPct = qtyHeld > 0 ? (sugQty / qtyHeld) * 100.0 : 100.0;
                plan = String.format(Locale.US,
                        "[%s · %.1f%% succès historique] Renforcer de +%.4f %s (≈ $%.0f). SL dynamique $%.2f · TP $%.2f.",
                        meta.category(),
                        vote.getHistoricalWinRatePct() != null ? vote.getHistoricalWinRatePct().doubleValue() : 0.0,
                        sugQty, base.getSymbol(), sugQty * price,
                        base.getSuggestedStopLoss().doubleValue(), base.getSuggestedTakeProfit().doubleValue());
            }
        } else if (sig == SignalType.SELL && qtyHeld > 0) {
            side = "SELL";
            sugPct = "SELL_EXIT".equals(actCode) ? 75.0 : 50.0;
            sugQty = roundOrderQty(qtyHeld * (sugPct / 100.0), assetClass);
            if (sugQty <= 0) sugQty = qtyHeld;
            plan = String.format(Locale.US,
                    "[%s · %.1f%% succès historique] Vendre %.0f%% de la ligne (%.4f %s ≈ $%.0f) pour protéger/sécuriser le capital.",
                    meta.category(),
                    vote.getHistoricalWinRatePct() != null ? vote.getHistoricalWinRatePct().doubleValue() : 0.0,
                    sugPct, sugQty, base.getSymbol(), sugQty * price);
        } else {
            plan = String.format(Locale.US,
                    "[%s] Conserver vos %.4f %s. %s · SL suggéré $%.2f · TP $%.2f.",
                    meta.category(), qtyHeld, base.getSymbol(), vote.getKeyMetrics(),
                    base.getSuggestedStopLoss().doubleValue(), base.getSuggestedTakeProfit().doubleValue());
        }

        int conf = vote.getTotalHistoricalSignals() >= 3
                ? clampInt((int) Math.round(45 + vote.getHistoricalWinRatePct().doubleValue() * 0.45), 48, 95)
                : base.getConfidencePct();

        base.setSignal(sig);
        base.setActionCode(actCode);
        base.setActionLabel(actLabel);
        base.setCompositeScore(vote.getScore());
        base.setConfidencePct(conf);
        base.setSuggestedOrderSide(side);
        base.setSuggestedQuantity(bd(sugQty, 4));
        base.setSuggestedNotionalUsd(bd(sugQty * price, 2));
        base.setSuggestedPercentOfPosition(bd(sugPct, 1));
        base.setHeadlineSummary(headline);
        base.setDetailedRationale(String.format(Locale.US,
                "%s (%s) — %s | Succès historique sur %s : %.1f%% (%d/%d signaux).",
                meta.name(), vote.getKeyMetrics(), vote.getRationale(), base.getSymbol(),
                vote.getHistoricalWinRatePct() != null ? vote.getHistoricalWinRatePct().doubleValue() : 0.0,
                vote.getWinningHistoricalSignals(), vote.getTotalHistoricalSignals()));
        base.setActionPlan(plan);
        return base;
    }

    /**
     * Evaluates a single symbol (either currently held in the portfolio or watched) using real market candles + sentiment.
     */
    public PositionAdviceDto evaluateLiveSymbolForUser(
            String rawSymbol,
            PositionDto heldPosition,
            BigDecimal totalEquity,
            BigDecimal cashBalance,
            StrategyPolicyParams policy,
            Instant now
    ) {
        String symbol = rawSymbol.trim().toUpperCase(Locale.ROOT);
        AssetClass assetClass = resolveAssetClass(symbol);
        CandleSeries series = loadChronologicalCandles(symbol, now);
        BigDecimal livePrice = resolveLivePrice(symbol, heldPosition, series.bars());
        SentimentSnapshot sentiment = loadFinbertSentiment(symbol, now);

        return evaluateCore(
                symbol,
                assetClass,
                heldPosition,
                livePrice,
                totalEquity,
                cashBalance,
                series.bars(),
                series.sourceLabel(),
                sentiment,
                policy
        );
    }

    /**
     * Pure deterministic 5-pillar quantitative evaluation engine (unit-testable without Spring/DB).
     * Expects bars ordered chronologically oldest -> newest.
     */
    public PositionAdviceDto evaluateCore(
            String symbol,
            AssetClass assetClass,
            PositionDto heldPosition,
            BigDecimal livePrice,
            BigDecimal totalEquity,
            BigDecimal cashBalance,
            List<OhlcBar> bars,
            String dataSource,
            SentimentSnapshot sentiment,
            StrategyPolicyParams policy
    ) {
        StrategyPolicyParams pol = policy != null ? policy : StrategyPolicyParams.builder()
                .maxPositionWeightPct(DEFAULT_MAX_WEIGHT_PCT)
                .stopLossPct(DEFAULT_STOP_LOSS_PCT)
                .takeProfitPct(DEFAULT_TAKE_PROFIT_PCT)
                .minCashReservePct(DEFAULT_MIN_CASH_PCT)
                .build();

        double price = livePrice != null && livePrice.doubleValue() > 0
                ? livePrice.doubleValue()
                : (!bars.isEmpty() ? bars.get(bars.size() - 1).close() : 100.0);

        List<OhlcBar> effectiveBars = new ArrayList<>(bars != null ? bars : List.of());
        if (!effectiveBars.isEmpty()) {
            // Sync last bar close with real-time live price so intraday moves are immediately reflected
            OhlcBar last = effectiveBars.get(effectiveBars.size() - 1);
            effectiveBars.set(effectiveBars.size() - 1, new OhlcBar(
                    last.open(),
                    Math.max(last.high(), price),
                    Math.min(last.low(), price),
                    price
            ));
        }

        double[] closes = effectiveBars.stream().mapToDouble(OhlcBar::close).toArray();
        int n = closes.length;

        double ema9 = n >= 3 ? computeEma(closes, Math.min(9, n)) : price;
        double ema21 = n >= 5 ? computeEma(closes, Math.min(21, n)) : price;
        double sma20 = n >= 5 ? computeSma(closes, Math.min(20, n)) : price;
        double sma50 = n >= 10 ? computeSma(closes, Math.min(50, n)) : sma20;
        double rsi14 = n >= 8 ? computeWilderRsi(closes, Math.min(14, n - 1)) : 50.0;
        double macdHist = n >= 26 ? computeMacdHistogram(closes) : (ema9 - ema21) * 0.25;
        double bbPctB = n >= 10 ? computeBollingerPctB(closes, Math.min(20, n), price) : 0.50;
        double atrPct = n >= 6 ? computeAtrPct(effectiveBars, Math.min(14, n - 1), price) : defaultAtrPct(assetClass);
        atrPct = Math.max(0.35, Math.min(atrPct, 12.0));

        // Position state
        boolean isHeld = heldPosition != null && heldPosition.getQuantity() != null
                && heldPosition.getQuantity().compareTo(BigDecimal.ZERO) > 0;
        double qtyHeld = isHeld ? heldPosition.getQuantity().doubleValue() : 0.0;
        double avgCost = isHeld && heldPosition.getAvgPrice() != null && heldPosition.getAvgPrice().doubleValue() > 0
                ? heldPosition.getAvgPrice().doubleValue()
                : price;
        double marketValue = qtyHeld * price;
        double unrealizedPnl = isHeld ? (price - avgCost) * qtyHeld : 0.0;
        double pnlPct = (isHeld && avgCost > 0) ? ((price - avgCost) / avgCost) * 100.0 : 0.0;

        double equity = totalEquity != null && totalEquity.doubleValue() > 0 ? totalEquity.doubleValue() : 100_000.0;
        double cash = cashBalance != null && cashBalance.doubleValue() > 0 ? cashBalance.doubleValue() : 0.0;
        double weightPct = (marketValue / equity) * 100.0;
        double cashRatioPct = (cash / equity) * 100.0;

        // =========================================================================
        // PILIER 1 : TENDANCE & STRUCTURE DE PRIX (±30 pts)
        // =========================================================================
        double emaSpreadPct = ema21 > 0 ? ((ema9 - ema21) / ema21) * 100.0 : 0.0;
        String trendRegime;
        int trendScore = 0;
        String trendDetail;

        if (price > ema9 && ema9 > ema21) {
            trendRegime = "UPTREND";
            trendScore = 18 + (price > sma50 ? 6 : 0) + (macdHist >= 0 ? 6 : -2);
            trendDetail = String.format(Locale.US,
                    "Structure haussière alignée : cours ($%.2f) > EMA9 ($%.2f) > EMA21 ($%.2f, écart +%.2f%%), MACD %s.",
                    price, ema9, ema21, emaSpreadPct, macdHist >= 0 ? "positif" : "en décélération");
        } else if (ema9 > ema21 && price <= ema9 && price >= ema21 * 0.985) {
            trendRegime = "PULLBACK_IN_UPTREND";
            trendScore = 14 + (price > sma50 ? 6 : 0) + (macdHist >= 0 ? 3 : 0);
            trendDetail = String.format(Locale.US,
                    "Repli technique sain en tendance haussière : EMA9 ($%.2f) > EMA21 ($%.2f), retour vers zone d'appui.",
                    ema9, ema21);
        } else if (price < ema9 && ema9 < ema21) {
            trendRegime = "DOWNTREND";
            trendScore = -18 + (price < sma50 ? -6 : 0) + (macdHist <= 0 ? -6 : 2);
            trendDetail = String.format(Locale.US,
                    "Tendance baissière active : cours ($%.2f) < EMA9 ($%.2f) < EMA21 ($%.2f, écart %.2f%%), MACD %s.",
                    price, ema9, ema21, emaSpreadPct, macdHist <= 0 ? "négatif" : "en stabilisation");
        } else {
            trendRegime = "SIDEWAYS";
            trendScore = (int) Math.round(clampVal(emaSpreadPct * 4.0 + (macdHist >= 0 ? 3.0 : -3.0), -10.0, 10.0));
            trendDetail = String.format(Locale.US,
                    "Consolidation / transition : EMA9 ($%.2f) proche de EMA21 ($%.2f, écart %+.2f%%), pas de cassure nette.",
                    ema9, ema21, emaSpreadPct);
        }
        trendScore = clampInt(trendScore, -30, 30);

        PillarScoreDto pTrend = PillarScoreDto.builder()
                .code("TREND")
                .label("Tendance & Structure (EMA/MACD)")
                .score(trendScore)
                .maxAbsScore(30)
                .status(statusFromScore(trendScore, 8))
                .metricSummary(String.format(Locale.US, "EMA9/21 %+.2f%% · %s", emaSpreadPct, frenchTrendLabel(trendRegime)))
                .detail(trendDetail)
                .build();

        // =========================================================================
        // PILIER 2 : MOMENTUM & RETOUR À LA MOYENNE (RSI 14 + BOLLINGER %B, ±25 pts)
        // =========================================================================
        int momScore;
        String momDetail;
        if (rsi14 < 30.0) {
            momScore = 22;
            momDetail = String.format(Locale.US, "RSI(14) en forte survente (%.1f < 30) et Bollinger %%B à %.0f%% : zone de rebond attractif.", rsi14, bbPctB * 100);
        } else if (rsi14 < 38.0) {
            momScore = 14;
            momDetail = String.format(Locale.US, "RSI(14) bas (%.1f) proche de la survente : point d'accumulation discipliné.", rsi14);
        } else if (rsi14 <= 62.0) {
            momScore = 6;
            momDetail = String.format(Locale.US, "RSI(14) équilibré (%.1f) dans la zone saine [38–62], Bollinger %%B à %.0f%%.", rsi14, bbPctB * 100);
        } else if (rsi14 <= 70.0) {
            momScore = -4;
            momDetail = String.format(Locale.US, "RSI(14) élevé (%.1f) approchant le surachat : prudence sur tout nouvel achat.", rsi14);
        } else if (rsi14 <= 78.0) {
            momScore = -16;
            momDetail = String.format(Locale.US, "RSI(14) en surachat (%.1f > 70) et Bollinger %%B à %.0f%% : prise de profits recommandée.", rsi14, bbPctB * 100);
        } else {
            momScore = -22;
            momDetail = String.format(Locale.US, "RSI(14) en surchauffe extrême (%.1f > 78) : risque élevé de correction technique.", rsi14);
        }
        if (bbPctB < 0.12) momScore += 4;
        else if (bbPctB > 0.95) momScore -= 4;
        momScore = clampInt(momScore, -25, 25);

        PillarScoreDto pMom = PillarScoreDto.builder()
                .code("MOMENTUM")
                .label("Momentum & Surachat (RSI / Bollinger)")
                .score(momScore)
                .maxAbsScore(25)
                .status(statusFromScore(momScore, 8))
                .metricSummary(String.format(Locale.US, "RSI %.1f · BB %%B %.0f%%", rsi14, bbPctB * 100))
                .detail(momDetail)
                .build();

        // =========================================================================
        // PILIER 3 : POSITION, PRU & DISCIPLINE STOP-LOSS / TAKE-PROFIT (±25 pts)
        // =========================================================================
        boolean stopLossBreached = false;
        boolean takeProfitTriggered = false;
        int pnlScore = 0;
        String pnlDetail;
        String pnlMetric;

        if (!isHeld) {
            pnlMetric = "Hors portefeuille (observation)";
            pnlDetail = "Actif non encore détenu : l'évaluation se concentre sur la qualité du point d'entrée technique et le sentiment.";
        } else {
            Double cfgSl = heldPosition.getStopLoss() != null ? heldPosition.getStopLoss().doubleValue() : null;
            Double cfgTp = heldPosition.getTakeProfit() != null ? heldPosition.getTakeProfit().doubleValue() : null;

            boolean hitConfiguredSl = cfgSl != null && cfgSl > 0 && price <= cfgSl * 1.005;
            boolean hitPolicySl = pnlPct <= -pol.getStopLossPct();
            boolean hitConfiguredTp = cfgTp != null && cfgTp > 0 && price >= cfgTp * 0.995;
            boolean hitPolicyTp = pnlPct >= pol.getTakeProfitPct();

            pnlMetric = String.format(Locale.US, "P&L %+.2f%% (PRU $%.2f)", pnlPct, avgCost);

            if (hitConfiguredSl || hitPolicySl) {
                stopLossBreached = true;
                pnlScore = -25;
                pnlDetail = String.format(Locale.US,
                        "Alerte Stop-Loss : perte latente de %.2f%% vs PRU ($%.2f) dépassant le seuil de protection (-%.1f%%). Coupure défensive prioritaire.",
                        pnlPct, avgCost, pol.getStopLossPct());
            } else if (hitConfiguredTp || hitPolicyTp) {
                if (rsi14 >= 62.0 || macdHist < 0 || "DOWNTREND".equals(trendRegime)) {
                    takeProfitTriggered = true;
                    pnlScore = -20;
                    pnlDetail = String.format(Locale.US,
                            "Objectif Take-Profit atteint (%+.2f%% >= +%.1f%%) avec momentum tendu (RSI %.1f) : sécuriser une partie des profits.",
                            pnlPct, pol.getTakeProfitPct(), rsi14);
                } else {
                    takeProfitTriggered = true;
                    pnlScore = -12;
                    pnlDetail = String.format(Locale.US,
                            "Objectif Take-Profit atteint (%+.2f%%) : prendre 40–50%% de bénéfices et remonter le Stop-Loss au PRU ($%.2f).",
                            pnlPct, avgCost);
                }
            } else if (pnlPct >= 2.0) {
                if ("UPTREND".equals(trendRegime) || "PULLBACK_IN_UPTREND".equals(trendRegime)) {
                    pnlScore = 8;
                    pnlDetail = String.format(Locale.US,
                            "Position gagnante (%+.2f%%) en tendance porteuse : laisser courir les gains tant que l'objectif (+%.1f%%) n'est pas atteint.",
                            pnlPct, pol.getTakeProfitPct());
                } else {
                    pnlScore = -6;
                    pnlDetail = String.format(Locale.US,
                            "Gain latent de %+.2f%% mais dynamique en perte de vitesse : surveiller une sécurisation rapide.",
                            pnlPct);
                }
            } else if (pnlPct <= -1.5) {
                if (!"DOWNTREND".equals(trendRegime) && rsi14 < 42.0) {
                    pnlScore = 10;
                    pnlDetail = String.format(Locale.US,
                            "Repli contrôlé (%.2f%% vs PRU $%.2f) dans la tolérance SL (-%.1f%%) avec RSI bas : opportunité de réduire le PRU.",
                            pnlPct, avgCost, pol.getStopLossPct());
                } else if ("DOWNTREND".equals(trendRegime)) {
                    pnlScore = -12;
                    pnlDetail = String.format(Locale.US,
                            "Position en perte (%.2f%%) sur tendance baissière : ne jamais moyenner à la baisse tant que le retournement n'est pas validé.",
                            pnlPct);
                } else {
                    pnlScore = -2;
                    pnlDetail = String.format(Locale.US,
                            "Léger repli (%.2f%% vs PRU) dans la marge de respiration normale (SL fixé à -%.1f%%).",
                            pnlPct, pol.getStopLossPct());
                }
            } else {
                pnlScore = 3;
                pnlDetail = String.format(Locale.US,
                        "Cours proche du PRU (%+.2f%%) : zone neutre de construction de position.", pnlPct);
            }
        }

        PillarScoreDto pPnl = PillarScoreDto.builder()
                .code("POSITION_PNL")
                .label("Position, PRU & Protection SL/TP")
                .score(pnlScore)
                .maxAbsScore(25)
                .status(stopLossBreached ? "ALERT" : statusFromScore(pnlScore, 6))
                .metricSummary(pnlMetric)
                .detail(pnlDetail)
                .build();

        // =========================================================================
        // PILIER 4 : ALLOCATION, CONCENTRATION & LIQUIDITÉS (±15 pts)
        // =========================================================================
        boolean overweight = isHeld && weightPct > pol.getMaxPositionWeightPct();
        boolean severeOverweight = isHeld && weightPct > pol.getMaxPositionWeightPct() + 5.0;
        boolean cashConstrained = cashRatioPct < pol.getMinCashReservePct() || cash < 100.0;
        int allocScore;
        String allocDetail;

        if (severeOverweight) {
            allocScore = -15;
            allocDetail = String.format(Locale.US,
                    "Surpondération forte : %.1f%% du portefeuille (plafond %.0f%%). Rééquilibrage recommandé pour limiter le risque spécifique.",
                    weightPct, pol.getMaxPositionWeightPct());
        } else if (overweight) {
            allocScore = -10;
            allocDetail = String.format(Locale.US,
                    "Exposition au-dessus du plafond cible (%.1f%% > %.0f%%) : tout renforcement est bloqué.",
                    weightPct, pol.getMaxPositionWeightPct());
        } else if (cashConstrained) {
            allocScore = -5;
            allocDetail = String.format(Locale.US,
                    "Poids sain (%.1f%% / max %.0f%%) mais réserve de liquidités faible (%.1f%% < plancher %.0f%%) : préserver le cash.",
                    weightPct, pol.getMaxPositionWeightPct(), cashRatioPct, pol.getMinCashReservePct());
        } else if (weightPct < pol.getMaxPositionWeightPct() * 0.55) {
            allocScore = 10;
            allocDetail = String.format(Locale.US,
                    "Marge d'allocation confortable : poids %.1f%% (plafond %.0f%%) et liquidités disponibles (%.1f%% du capital).",
                    weightPct, pol.getMaxPositionWeightPct(), cashRatioPct);
        } else {
            allocScore = 4;
            allocDetail = String.format(Locale.US,
                    "Allocation équilibrée : %.1f%% du portefeuille (plafond %.0f%%), risque bien maîtrisé.",
                    weightPct, pol.getMaxPositionWeightPct());
        }

        PillarScoreDto pAlloc = PillarScoreDto.builder()
                .code("ALLOCATION")
                .label("Allocation & Budget de Risque")
                .score(allocScore)
                .maxAbsScore(15)
                .status(severeOverweight ? "ALERT" : statusFromScore(allocScore, 5))
                .metricSummary(String.format(Locale.US, "Poids %.1f%% / Max %.0f%% · Cash %.1f%%",
                        weightPct, pol.getMaxPositionWeightPct(), cashRatioPct))
                .detail(allocDetail)
                .build();

        // =========================================================================
        // PILIER 5 : SENTIMENT FINBERT (48H) & VOLATILITÉ ATR(14) (±15 pts)
        // =========================================================================
        SentimentSnapshot sent = sentiment != null ? sentiment : new SentimentSnapshot("NEUTRAL", 0, 0, 0);
        int sentScore = 0;
        if ("POSITIVE".equals(sent.label())) {
            sentScore += Math.min(12, 6 + (sent.positive() - sent.negative()) * 2);
        } else if ("NEGATIVE".equals(sent.label())) {
            sentScore -= Math.min(13, 7 + (sent.negative() - sent.positive()) * 2);
        }
        if (atrPct <= 3.0) sentScore += 3;
        else if (atrPct >= 5.5) sentScore -= 4;
        sentScore = clampInt(sentScore, -15, 15);

        String sentDetail = sent.total() > 0
                ? String.format(Locale.US, "Flux FinBERT 48h : %s (%d pos / %d nég sur %d articles). Volatilité ATR(14) = %.2f%%/jour.",
                        frenchSentimentLabel(sent.label()), sent.positive(), sent.negative(), sent.total(), atrPct)
                : String.format(Locale.US, "Pas d'actualité polarisée récente (sentiment neutre). Volatilité ATR(14) mesurée à %.2f%%/jour.", atrPct);

        PillarScoreDto pSent = PillarScoreDto.builder()
                .code("SENTIMENT_VOL")
                .label("Sentiment FinBERT & Volatilité ATR")
                .score(sentScore)
                .maxAbsScore(15)
                .status(statusFromScore(sentScore, 5))
                .metricSummary(String.format(Locale.US, "FinBERT %s · ATR %.2f%%", frenchSentimentLabel(sent.label()), atrPct))
                .detail(sentDetail)
                .build();

        // =========================================================================
        // SYNTHÈSE QUANTITATIVE & VERDICT ACTIONNABLE
        // =========================================================================
        int compositeScore = clampInt(trendScore + momScore + pnlScore + allocScore + sentScore, -100, 100);

        // Dynamic ATR Stop-Loss & Take-Profit targets
        double slDistancePct = Math.max(2.0, Math.min(pol.getStopLossPct(), atrPct * 1.8));
        double tpDistancePct = Math.max(slDistancePct * 1.75, Math.min(pol.getTakeProfitPct(), atrPct * 3.2));
        double suggestedSl = price * (1.0 - slDistancePct / 100.0);
        double suggestedTp = price * (1.0 + tpDistancePct / 100.0);
        double rrRatio = slDistancePct > 0 ? tpDistancePct / slDistancePct : 1.8;

        SignalType finalSignal;
        String actionCode;
        String actionLabel;
        String riskLevel;
        String suggestedSide = "NONE";
        double suggestedQty = 0.0;
        double suggestedPctPos = 0.0;
        String headlineSummary;
        String actionPlan;

        if (isHeld && (stopLossBreached || (compositeScore <= -38 && pnlPct < -2.0 && "DOWNTREND".equals(trendRegime)))) {
            finalSignal = SignalType.SELL;
            actionCode = "SELL_EXIT";
            actionLabel = "VENDRE / COUPER (STOP-LOSS)";
            riskLevel = "CRITICAL";
            suggestedSide = "SELL";
            suggestedPctPos = 100.0;
            suggestedQty = qtyHeld;
            headlineSummary = String.format(Locale.US,
                    "Protection du capital requise sur %s (P&L %.2f%%, score %d/100).", symbol, pnlPct, compositeScore);
            actionPlan = String.format(Locale.US,
                    "Clôturer 100%% de la position (%.4f %s ≈ $%.0f) pour stopper le drawdown. Ré-entrée uniquement après retour au-dessus de EMA21 ($%.2f).",
                    suggestedQty, symbol, suggestedQty * price, ema21);
        } else if (isHeld && severeOverweight && compositeScore < 35) {
            finalSignal = SignalType.SELL;
            actionCode = "REBALANCE_TRIM";
            actionLabel = "ALLÉGER (SURPONDÉRATION)";
            riskLevel = "HIGH";
            suggestedSide = "SELL";
            double targetValue = equity * (pol.getMaxPositionWeightPct() / 100.0);
            double excessValue = Math.max(0.0, marketValue - targetValue);
            suggestedQty = roundOrderQty(Math.min(qtyHeld, excessValue / price), assetClass);
            suggestedPctPos = qtyHeld > 0 ? Math.min(100.0, (suggestedQty / qtyHeld) * 100.0) : 0.0;
            headlineSummary = String.format(Locale.US,
                    "%s pèse %.1f%% de votre portefeuille (plafond %.0f%%) : allègement discipliné conseillé.",
                    symbol, weightPct, pol.getMaxPositionWeightPct());
            actionPlan = String.format(Locale.US,
                    "Vendre %.4f %s (≈ $%.0f, soit %.0f%% de la ligne) pour ramener le poids vers %.0f%% et sécuriser le risque global.",
                    suggestedQty, symbol, suggestedQty * price, suggestedPctPos, pol.getMaxPositionWeightPct());
        } else if (isHeld && (takeProfitTriggered || (compositeScore <= -18 && pnlPct >= 3.0) || compositeScore <= -26)) {
            finalSignal = SignalType.SELL;
            actionCode = "TRIM_PROFIT";
            actionLabel = pnlPct >= 0 ? "ALLÉGER / PRENDRE PROFITS" : "ALLÉGER (FAIBLESSE TECHNIQUE)";
            riskLevel = "MODERATE";
            suggestedSide = "SELL";
            suggestedPctPos = pnlPct >= pol.getTakeProfitPct() ? 50.0 : 40.0;
            suggestedQty = roundOrderQty(qtyHeld * (suggestedPctPos / 100.0), assetClass);
            if (suggestedQty <= 0 && qtyHeld > 0) suggestedQty = qtyHeld;
            headlineSummary = pnlPct >= 0
                    ? String.format(Locale.US, "Zone de prise de bénéfices sur %s (%+.2f%%, RSI %.1f, score %d/100).",
                        symbol, pnlPct, rsi14, compositeScore)
                    : String.format(Locale.US, "Dégradation technique sur %s (score %d/100, %s) : réduire l'exposition.",
                        symbol, compositeScore, frenchTrendLabel(trendRegime));
            actionPlan = String.format(Locale.US,
                    "Vendre %.0f%% de la ligne (%.4f %s ≈ $%.0f) pour verrouiller le capital et placer un Stop-Loss à $%.2f sur le solde.",
                    suggestedPctPos, suggestedQty, symbol, suggestedQty * price, pnlPct >= 4.0 ? avgCost : suggestedSl);
        } else if (compositeScore >= 24 && !overweight && !cashConstrained
                && !"DOWNTREND".equals(trendRegime) && !"NEGATIVE".equals(sent.label())) {
            finalSignal = SignalType.BUY;
            actionCode = "BUY_MORE";
            actionLabel = isHeld ? "ACHETER PLUS (RENFORCER)" : "ACHETER (ENTRÉE)";
            riskLevel = atrPct > 4.0 ? "MODERATE" : "LOW";
            suggestedSide = "BUY";
            double maxValueAllowed = equity * (pol.getMaxPositionWeightPct() / 100.0);
            double weightHeadroomUsd = Math.max(0.0, maxValueAllowed - marketValue);
            double deployableCash = Math.max(0.0, cash - equity * (pol.getMinCashReservePct() / 100.0));
            double targetAddUsd = Math.min(Math.min(weightHeadroomUsd * 0.55, deployableCash * 0.40), equity * 0.10);
            if (targetAddUsd < price && assetClass == AssetClass.EQUITY && weightHeadroomUsd >= price && deployableCash >= price) {
                targetAddUsd = price;
            }
            suggestedQty = roundOrderQty(targetAddUsd / price, assetClass);
            if (suggestedQty <= 0) {
                // Not enough budget for minimum lot -> degrade cleanly to HOLD
                finalSignal = SignalType.HOLD;
                actionCode = "HOLD";
                actionLabel = "CONSERVER (BUDGET ATTEINT)";
                suggestedSide = "NONE";
                headlineSummary = String.format(Locale.US, "Signaux favorables sur %s (score +%d/100) mais plafond/cash quasi atteint.", symbol, compositeScore);
                actionPlan = String.format(Locale.US, "Conserver la position actuelle sans dépasser %.0f%% de poids ni entamer la réserve cash.", pol.getMaxPositionWeightPct());
            } else {
                suggestedPctPos = qtyHeld > 0 ? (suggestedQty / qtyHeld) * 100.0 : 100.0;
                headlineSummary = String.format(Locale.US,
                        "Convergence haussière solide sur %s (score +%d/100, %s, RSI %.1f) avec marge d'allocation.",
                        symbol, compositeScore, frenchTrendLabel(trendRegime), rsi14);
                actionPlan = String.format(Locale.US,
                        "Renforcer de +%.4f %s (≈ $%.0f) pour porter la position vers %.1f%% du portefeuille. Stop-Loss suggéré $%.2f · Take-Profit $%.2f (R/R 1:%.1f).",
                        suggestedQty, symbol, suggestedQty * price,
                        ((marketValue + suggestedQty * price) / equity) * 100.0,
                        suggestedSl, suggestedTp, rrRatio);
            }
        } else {
            finalSignal = SignalType.HOLD;
            actionCode = "HOLD";
            actionLabel = "CONSERVER (HOLD)";
            riskLevel = "DOWNTREND".equals(trendRegime) || pnlPct < -3.0 ? "MODERATE" : "LOW";
            headlineSummary = buildRationalHoldHeadline(symbol, trendRegime, rsi14, pnlPct, weightPct, pol.getMaxPositionWeightPct(), compositeScore, overweight, cashConstrained);
            actionPlan = String.format(Locale.US,
                    "Conserver vos %.4f %s. Renforcer si repli vers EMA21 ($%.2f) avec RSI < 42 ; alléger au-dessus de $%.2f ou couper sous le Stop-Loss $%.2f.",
                    qtyHeld, symbol, ema21, suggestedTp, suggestedSl);
        }

        int confidencePct = computeConfidence(compositeScore, n, stopLossBreached || takeProfitTriggered || severeOverweight);
        List<PillarScoreDto> pillars = List.of(pTrend, pMom, pPnl, pAlloc, pSent);

        String detailedRationale = String.format(Locale.US,
                "Score quantitatif %+d/100 (%d%% confiance) — Tendance %s (%+d pts), RSI %.1f (%+d pts), %s (%+d pts), Poids %.1f%% (%+d pts), Sentiment %s (%+d pts).",
                compositeScore, confidencePct, frenchTrendLabel(trendRegime), trendScore,
                rsi14, momScore, pnlMetric, pnlScore, weightPct, allocScore, frenchSentimentLabel(sent.label()), sentScore);

        return PositionAdviceDto.builder()
                .symbol(symbol)
                .assetClass(assetClass.name())
                .quantityHeld(bd(qtyHeld, 4))
                .avgCost(bd(avgCost, 4))
                .currentPrice(bd(price, 4))
                .marketValue(bd(marketValue, 2))
                .unrealizedPnl(bd(unrealizedPnl, 2))
                .unrealizedPnlPct(bd(pnlPct, 2))
                .portfolioWeightPct(bd(weightPct, 2))
                .configuredStopLoss(isHeld ? heldPosition.getStopLoss() : null)
                .configuredTakeProfit(isHeld ? heldPosition.getTakeProfit() : null)
                .signal(finalSignal)
                .actionCode(actionCode)
                .actionLabel(actionLabel)
                .compositeScore(compositeScore)
                .confidencePct(confidencePct)
                .riskLevel(riskLevel)
                .suggestedOrderSide(suggestedSide)
                .suggestedQuantity(bd(suggestedQty, 4))
                .suggestedNotionalUsd(bd(suggestedQty * price, 2))
                .suggestedPercentOfPosition(bd(suggestedPctPos, 1))
                .suggestedStopLoss(bd(suggestedSl, 2))
                .suggestedTakeProfit(bd(suggestedTp, 2))
                .riskRewardRatio(bd(rrRatio, 2))
                .headlineSummary(headlineSummary)
                .detailedRationale(detailedRationale)
                .actionPlan(actionPlan)
                .pillars(pillars)
                .technicals(TechnicalSnapshotDto.builder()
                        .ema9(bd(ema9, 4))
                        .ema21(bd(ema21, 4))
                        .sma50(bd(sma50, 4))
                        .rsi14(bd(rsi14, 2))
                        .macdHistogram(bd(macdHist, 4))
                        .bollingerPctB(bd(bbPctB * 100.0, 1))
                        .atrPct(bd(atrPct, 2))
                        .trendRegime(trendRegime)
                        .sentimentLabel(sent.label())
                        .newsArticles48h(sent.total())
                        .positiveNews48h(sent.positive())
                        .negativeNews48h(sent.negative())
                        .candlesUsed(n)
                        .dataSource(dataSource)
                        .build())
                .build();
    }

    /**
     * Converts a PositionAdviceDto into the structured XAI explanation map stored inside StrategySignal.explanationJson.
     */
    public Map<String, Object> toSignalExplanationMap(PositionAdviceDto advice) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("strategy", advice.getActiveStrategyCode() != null ? advice.getActiveStrategyCode() : "PORTFOLIO_ADVISOR");
        map.put("strategyName", advice.getActiveStrategyName() != null ? advice.getActiveStrategyName() : "Multi-Facteurs Portefeuille");
        map.put("actionCode", advice.getActionCode());
        map.put("actionLabel", advice.getActionLabel());
        map.put("compositeScore", advice.getCompositeScore());
        map.put("confidencePct", advice.getConfidencePct());
        map.put("riskLevel", advice.getRiskLevel());
        map.put("rule", advice.getHeadlineSummary());
        map.put("detailedRationale", advice.getDetailedRationale());
        map.put("actionPlan", advice.getActionPlan());
        map.put("bestStrategyCode", advice.getBestStrategyCode());
        map.put("bestStrategyName", advice.getBestStrategyName());
        map.put("bestStrategyWinRatePct", advice.getBestStrategyWinRatePct());
        map.put("strategyComparison", advice.getStrategyComparison());
        map.put("suggestedOrderSide", advice.getSuggestedOrderSide());
        map.put("suggestedQuantity", advice.getSuggestedQuantity());
        map.put("suggestedNotionalUsd", advice.getSuggestedNotionalUsd());
        map.put("suggestedStopLoss", advice.getSuggestedStopLoss());
        map.put("suggestedTakeProfit", advice.getSuggestedTakeProfit());
        map.put("riskRewardRatio", advice.getRiskRewardRatio());

        Map<String, Object> posInfo = new LinkedHashMap<>();
        posInfo.put("quantityHeld", advice.getQuantityHeld());
        posInfo.put("avgCost", advice.getAvgCost());
        posInfo.put("marketValue", advice.getMarketValue());
        posInfo.put("unrealizedPnl", advice.getUnrealizedPnl());
        posInfo.put("unrealizedPnlPct", advice.getUnrealizedPnlPct());
        posInfo.put("portfolioWeightPct", advice.getPortfolioWeightPct());
        map.put("positionContext", posInfo);

        map.put("pillars", advice.getPillars());
        map.put("technicals", advice.getTechnicals());
        return map;
    }

    // =========================================================================
    // Data Hydration Helpers (Multi-Asset Safe: Stocks, Gold/Commodities, Crypto, FX, Bonds)
    // =========================================================================

    private CandleSeries loadChronologicalCandles(String symbol, Instant now) {
        // 1. Prefer Daily ("D") candles (~6 months real history) via FinnhubCandleService for clean swing/portfolio decisions
        if (finnhubCandleService != null) {
            try {
                List<MarketCandle> daily = finnhubCandleService.ensureCandles(
                        symbol, "D", now.minus(180, ChronoUnit.DAYS), now, false);
                if (daily != null && daily.size() >= 15) {
                    return new CandleSeries(toOhlcBarsAscending(daily), "Bougies Journalières Réelles (" + daily.size() + "j)");
                }
            } catch (Exception ex) {
                log.debug("[ADVISOR] Fallback DB candles pour {}: {}", symbol, ex.getMessage());
            }
        }

        // 2. Fallback to persisted DB candles (D -> 15 -> 5 -> 1)
        for (String res : List.of("D", "60", "15", "5", "1")) {
            try {
                List<MarketCandle> desc = candleRepository.findBySymbolAndResolutionOrderByTsDesc(
                        symbol, res, PageRequest.of(0, 90));
                if (desc != null && desc.size() >= 10) {
                    List<MarketCandle> asc = new ArrayList<>(desc);
                    Collections.reverse(asc);
                    return new CandleSeries(toOhlcBarsAscending(asc), "Historique DB (" + res + " · " + asc.size() + " barres)");
                }
            } catch (Exception ignored) {}
        }

        // 3. Fallback to MarketQuote ticks in DB
        if (marketQuoteRepository != null) {
            try {
                List<MarketQuote> descQuotes = marketQuoteRepository.findBySymbolOrderByTsDesc(symbol, PageRequest.of(0, 60));
                if (descQuotes != null && descQuotes.size() >= 5) {
                    List<MarketQuote> ascQuotes = new ArrayList<>(descQuotes);
                    Collections.reverse(ascQuotes);
                    List<OhlcBar> bars = ascQuotes.stream()
                            .filter(q -> q.getPrice() != null && q.getPrice().doubleValue() > 0)
                            .map(q -> {
                                double p = q.getPrice().doubleValue();
                                return new OhlcBar(p, p * 1.003, p * 0.997, p);
                            })
                            .collect(Collectors.toList());
                    if (bars.size() >= 5) {
                        return new CandleSeries(bars, "Flux Quotes Live (" + bars.size() + " ticks)");
                    }
                }
            } catch (Exception ignored) {}
        }

        return new CandleSeries(List.of(), "Cotation Spot Instantanée");
    }

    private List<OhlcBar> toOhlcBarsAscending(List<MarketCandle> candles) {
        List<OhlcBar> out = new ArrayList<>(candles.size());
        for (MarketCandle c : candles) {
            if (c.getClose() == null || c.getClose().doubleValue() <= 0) continue;
            double cl = c.getClose().doubleValue();
            double op = c.getOpen() != null && c.getOpen().doubleValue() > 0 ? c.getOpen().doubleValue() : cl;
            double hi = c.getHigh() != null && c.getHigh().doubleValue() > 0 ? c.getHigh().doubleValue() : Math.max(op, cl);
            double lo = c.getLow() != null && c.getLow().doubleValue() > 0 ? c.getLow().doubleValue() : Math.min(op, cl);
            out.add(new OhlcBar(op, hi, lo, cl));
        }
        return out;
    }

    private BigDecimal resolveLivePrice(String symbol, PositionDto pos, List<OhlcBar> bars) {
        try {
            MarketQuoteDto q = marketDataIngestionService.getLatestQuote(symbol);
            if (q != null && q.getPrice() != null && q.getPrice().compareTo(BigDecimal.ZERO) > 0) {
                return q.getPrice();
            }
        } catch (Exception ignored) {}
        if (multiAssetMarketService != null) {
            try {
                BigDecimal p = multiAssetMarketService.resolveExecutionPrice(symbol, "SELL");
                if (p != null && p.compareTo(BigDecimal.ZERO) > 0) return p;
            } catch (Exception ignored) {}
        }
        if (pos != null && pos.getLastPrice() != null && pos.getLastPrice().compareTo(BigDecimal.ZERO) > 0) {
            return pos.getLastPrice();
        }
        if (!bars.isEmpty()) {
            return BigDecimal.valueOf(bars.get(bars.size() - 1).close());
        }
        return pos != null && pos.getAvgPrice() != null ? pos.getAvgPrice() : BigDecimal.valueOf(100.0);
    }

    private AssetClass resolveAssetClass(String symbol) {
        if (multiAssetMarketService != null) {
            try {
                return multiAssetMarketService.resolveAssetClass(symbol);
            } catch (Exception ignored) {}
        }
        return AssetClass.fromSymbol(symbol);
    }

    private SentimentSnapshot loadFinbertSentiment(String symbol, Instant now) {
        try {
            LocalDateTime toDate = LocalDateTime.ofInstant(now, ZoneOffset.UTC);
            LocalDateTime fromDate = toDate.minusHours(48);
            List<NewsArticle> articles = newsArticleRepository
                    .findBySymbolAndPublishedAtBetweenOrderByPublishedAtDesc(symbol, fromDate, toDate);
            if (articles == null || articles.isEmpty()) {
                return new SentimentSnapshot("NEUTRAL", 0, 0, 0);
            }
            int pos = 0, neg = 0, neu = 0;
            for (NewsArticle art : articles) {
                List<NewsSentiment> sents = newsSentimentRepository.findByArticle(art);
                if (!sents.isEmpty() && sents.get(0).getLabel() != null) {
                    String lbl = sents.get(0).getLabel().toUpperCase(Locale.ROOT);
                    if ("POSITIVE".equals(lbl)) pos++;
                    else if ("NEGATIVE".equals(lbl)) neg++;
                    else neu++;
                }
            }
            String label = pos > neg ? "POSITIVE" : (neg > pos ? "NEGATIVE" : "NEUTRAL");
            return new SentimentSnapshot(label, pos, neg, pos + neg + neu);
        } catch (Exception ex) {
            return new SentimentSnapshot("NEUTRAL", 0, 0, 0);
        }
    }

    // =========================================================================
    // Technical Indicator Mathematics (Wilder RSI, EMA, MACD, Bollinger %B, ATR)
    // =========================================================================

    static double computeSma(double[] closes, int period) {
        int n = closes.length;
        int p = Math.min(period, n);
        double sum = 0.0;
        for (int i = n - p; i < n; i++) sum += closes[i];
        return sum / p;
    }

    static double computeEma(double[] closes, int period) {
        int n = closes.length;
        int p = Math.max(1, Math.min(period, n));
        double k = 2.0 / (p + 1.0);
        double ema = 0.0;
        for (int i = 0; i < p; i++) ema += closes[i];
        ema /= p;
        for (int i = p; i < n; i++) {
            ema = closes[i] * k + ema * (1.0 - k);
        }
        return ema;
    }

    static double computeMacdHistogram(double[] closes) {
        int n = closes.length;
        if (n < 26) return 0.0;
        double k12 = 2.0 / 13.0;
        double k26 = 2.0 / 27.0;
        double k9 = 2.0 / 10.0;
        double ema12 = closes[0];
        double ema26 = closes[0];
        double signal = 0.0;
        boolean signalInit = false;
        double lastHist = 0.0;
        for (int i = 1; i < n; i++) {
            ema12 = closes[i] * k12 + ema12 * (1.0 - k12);
            ema26 = closes[i] * k26 + ema26 * (1.0 - k26);
            double macd = ema12 - ema26;
            if (!signalInit && i >= 25) {
                signal = macd;
                signalInit = true;
            } else if (signalInit) {
                signal = macd * k9 + signal * (1.0 - k9);
            }
            lastHist = macd - signal;
        }
        return lastHist;
    }

    static double computeWilderRsi(double[] closes, int period) {
        int n = closes.length;
        if (n < period + 1) return 50.0;
        double avgGain = 0.0;
        double avgLoss = 0.0;
        for (int i = 1; i <= period; i++) {
            double diff = closes[i] - closes[i - 1];
            if (diff > 0) avgGain += diff;
            else avgLoss += Math.abs(diff);
        }
        avgGain /= period;
        avgLoss /= period;
        for (int i = period + 1; i < n; i++) {
            double diff = closes[i] - closes[i - 1];
            double gain = Math.max(0.0, diff);
            double loss = Math.max(0.0, -diff);
            avgGain = ((avgGain * (period - 1)) + gain) / period;
            avgLoss = ((avgLoss * (period - 1)) + loss) / period;
        }
        if (avgLoss < 1e-12) return avgGain > 1e-12 ? 98.0 : 50.0;
        double rs = avgGain / avgLoss;
        return 100.0 - (100.0 / (1.0 + rs));
    }

    static double computeBollingerPctB(double[] closes, int period, double currentPrice) {
        int n = closes.length;
        int p = Math.min(period, n);
        double mean = computeSma(closes, p);
        double sq = 0.0;
        for (int i = n - p; i < n; i++) {
            double d = closes[i] - mean;
            sq += d * d;
        }
        double std = Math.sqrt(sq / p);
        if (std < 1e-9) return 0.50;
        double upper = mean + 2.0 * std;
        double lower = mean - 2.0 * std;
        return (currentPrice - lower) / (upper - lower);
    }

    static double computeAtrPct(List<OhlcBar> bars, int period, double currentPrice) {
        int n = bars.size();
        if (n < 2 || currentPrice <= 0) return 1.8;
        int p = Math.min(period, n - 1);
        double sumTr = 0.0;
        for (int i = n - p; i < n; i++) {
            OhlcBar cur = bars.get(i);
            double prevClose = bars.get(i - 1).close();
            double tr = Math.max(cur.high() - cur.low(),
                    Math.max(Math.abs(cur.high() - prevClose), Math.abs(cur.low() - prevClose)));
            sumTr += tr;
        }
        return ((sumTr / p) / currentPrice) * 100.0;
    }

    // =========================================================================
    // Formatting & Helpers
    // =========================================================================

    private String buildRationalHoldHeadline(String symbol, String trendRegime, double rsi14,
                                             double pnlPct, double weightPct, double maxWeightPct,
                                             int score, boolean overweight, boolean cashConstrained) {
        if (overweight) {
            return String.format(Locale.US, "Conserver %s sans renforcer : poids (%.1f%%) au plafond de %.0f%%.", symbol, weightPct, maxWeightPct);
        }
        if (cashConstrained && score >= 15) {
            return String.format(Locale.US, "Conserver %s (score %+d/100) : tendance favorable mais liquidités à préserver.", symbol, score);
        }
        if ("UPTREND".equals(trendRegime) || "PULLBACK_IN_UPTREND".equals(trendRegime)) {
            return String.format(Locale.US, "Conserver %s : tendance haussière intacte, RSI équilibré (%.1f) et P&L %+.2f%%.", symbol, rsi14, pnlPct);
        }
        if ("DOWNTREND".equals(trendRegime)) {
            return String.format(Locale.US, "Conserver sous surveillance sur %s : repli baissier encore dans la marge du Stop-Loss (P&L %+.2f%%).", symbol, pnlPct);
        }
        return String.format(Locale.US, "Conserver %s : phase de consolidation neutre (RSI %.1f, score %+d/100), aucun signal de rupture.", symbol, rsi14, score);
    }

    private double roundOrderQty(double rawQty, AssetClass assetClass) {
        if (rawQty <= 0) return 0.0;
        if (assetClass == AssetClass.CRYPTO) {
            return BigDecimal.valueOf(rawQty).setScale(4, RoundingMode.HALF_DOWN).doubleValue();
        }
        if (assetClass == AssetClass.FOREX) {
            return BigDecimal.valueOf(rawQty).setScale(2, RoundingMode.HALF_DOWN).doubleValue();
        }
        // Equities, ETFs (GLD, TLT), Commodities -> clean 2-decimal fractional or integer >= 1
        if (rawQty >= 5.0) {
            return Math.floor(rawQty);
        }
        return BigDecimal.valueOf(rawQty).setScale(2, RoundingMode.HALF_DOWN).doubleValue();
    }

    private double defaultAtrPct(AssetClass ac) {
        return switch (ac) {
            case CRYPTO -> 3.8;
            case COMMODITY -> 1.3;
            case FOREX -> 0.7;
            case BOND -> 0.8;
            default -> 2.0;
        };
    }

    private int computeConfidence(int score, int candlesCount, boolean hardRuleTriggered) {
        int base = 52 + Math.min(34, Math.abs(score) / 2);
        if (hardRuleTriggered) base = Math.max(base, 86);
        if (candlesCount < 15) base -= 10;
        return clampInt(base, 45, 96);
    }

    private String statusFromScore(int score, int threshold) {
        if (score >= threshold) return "BULLISH";
        if (score <= -threshold) return "BEARISH";
        return "NEUTRAL";
    }

    private String frenchTrendLabel(String regime) {
        return switch (regime) {
            case "UPTREND" -> "Haussière";
            case "PULLBACK_IN_UPTREND" -> "Repli en tendance haussière";
            case "DOWNTREND" -> "Baissière";
            default -> "Consolidation";
        };
    }

    private String frenchSentimentLabel(String s) {
        return switch (s) {
            case "POSITIVE" -> "Positif";
            case "NEGATIVE" -> "Négatif";
            default -> "Neutre";
        };
    }

    private int actionUrgencyRank(String code) {
        return switch (code) {
            case "SELL_EXIT" -> 1;
            case "REBALANCE_TRIM" -> 2;
            case "TRIM_PROFIT" -> 3;
            case "BUY_MORE" -> 4;
            default -> 5;
        };
    }

    private BigDecimal bd(double v, int scale) {
        if (Double.isNaN(v) || Double.isInfinite(v)) return BigDecimal.ZERO.setScale(scale, RoundingMode.HALF_UP);
        return BigDecimal.valueOf(v).setScale(scale, RoundingMode.HALF_UP);
    }

    private BigDecimal safePositive(BigDecimal val, BigDecimal fallback) {
        return (val != null && val.compareTo(BigDecimal.ZERO) > 0) ? val : fallback;
    }

    private double clamp(Double v, double min, double max, double def) {
        if (v == null || v.isNaN() || v.isInfinite()) return def;
        return Math.max(min, Math.min(max, v));
    }

    private double clampVal(double v, double min, double max) {
        return Math.max(min, Math.min(max, v));
    }

    private int clampInt(int v, int min, int max) {
        return Math.max(min, Math.min(max, v));
    }

    public record OhlcBar(double open, double high, double low, double close) {}
    public record SentimentSnapshot(String label, int positive, int negative, int total) {}
    private record CandleSeries(List<OhlcBar> bars, String sourceLabel) {}
}
