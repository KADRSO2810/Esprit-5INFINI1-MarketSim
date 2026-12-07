package com.marketsimulator.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.marketsimulator.domain.AssetClass;
import com.marketsimulator.domain.SignalType;
import com.marketsimulator.domain.StrategySignal;
import com.marketsimulator.dto.PortfolioStrategyAdviceDto.PositionAdviceDto;
import com.marketsimulator.dto.PortfolioStrategyAdviceDto.StrategyPolicyParams;
import com.marketsimulator.dto.PositionDto;
import com.marketsimulator.service.PortfolioStrategyAdvisorService.OhlcBar;
import com.marketsimulator.service.PortfolioStrategyAdvisorService.SentimentSnapshot;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class PortfolioStrategyAdvisorTest {

    private final PortfolioStrategyAdvisorService advisor = new PortfolioStrategyAdvisorService(
            null, null, null, null, null
    );

    private final StrategyPolicyParams defaultPolicy = StrategyPolicyParams.builder()
            .maxPositionWeightPct(30.0)
            .stopLossPct(6.0)
            .takeProfitPct(12.0)
            .minCashReservePct(10.0)
            .build();

    private List<OhlcBar> buildTrendBars(double start, double stepPerDay, int count, double waveAmp) {
        List<OhlcBar> bars = new ArrayList<>(count);
        for (int i = 0; i < count; i++) {
            double c = Math.max(5.0, start + i * stepPerDay + Math.sin(i * 0.9) * waveAmp);
            double o = c - stepPerDay * 0.4;
            double h = Math.max(o, c) * 1.008;
            double l = Math.min(o, c) * 0.992;
            bars.add(new OhlcBar(o, h, l, c));
        }
        return bars;
    }

    @Test
    void appleBullishUptrendWithAllocationHeadroom_shouldRecommendBuyMore() {
        // Gentle steady uptrend with mild pullback at the end so RSI stays healthy (not overbought)
        List<OhlcBar> bars = buildTrendBars(190.0, 0.70, 55, 2.2);
        double lastClose = bars.get(bars.size() - 1).close();
        // Slight constructive pullback (-0.4%)
        BigDecimal livePrice = BigDecimal.valueOf(lastClose * 0.996);

        // User holds 30 AAPL (~$6,800 = 6.8% of $100k portfolio, plenty of cash $70k)
        PositionDto aaplPos = PositionDto.builder()
                .symbol("AAPL")
                .quantity(BigDecimal.valueOf(30))
                .avgPrice(BigDecimal.valueOf(livePrice.doubleValue() * 0.96)) // +4% healthy profit
                .lastPrice(livePrice)
                .build();

        PositionAdviceDto res = advisor.evaluateCore(
                "AAPL", AssetClass.EQUITY, aaplPos, livePrice,
                BigDecimal.valueOf(100_000), BigDecimal.valueOf(70_000),
                bars, "Daily Test",
                new SentimentSnapshot("POSITIVE", 4, 0, 5),
                defaultPolicy
        );

        assertThat(res.getSignal()).isEqualTo(SignalType.BUY);
        assertThat(res.getActionCode()).isEqualTo("BUY_MORE");
        assertThat(res.getCompositeScore()).isGreaterThanOrEqualTo(24);
        assertThat(res.getSuggestedOrderSide()).isEqualTo("BUY");
        assertThat(res.getSuggestedQuantity().doubleValue()).isGreaterThan(0.0);
        assertThat(res.getPillars()).hasSize(5);
        assertThat(res.getSuggestedStopLoss().doubleValue()).isLessThan(livePrice.doubleValue());
        assertThat(res.getSuggestedTakeProfit().doubleValue()).isGreaterThan(livePrice.doubleValue());
    }

    @Test
    void goldSidewaysConsolidationWithHealthyWeight_shouldRecommendRationalHold() {
        List<OhlcBar> bars = buildTrendBars(245.0, 0.02, 55, 1.5);
        BigDecimal livePrice = BigDecimal.valueOf(bars.get(bars.size() - 1).close());

        // User holds 80 GLD (~$19,600 = 19.6% of $100k portfolio) near breakeven
        PositionDto gldPos = PositionDto.builder()
                .symbol("GLD")
                .quantity(BigDecimal.valueOf(80))
                .avgPrice(BigDecimal.valueOf(livePrice.doubleValue() * 0.99))
                .lastPrice(livePrice)
                .build();

        PositionAdviceDto res = advisor.evaluateCore(
                "GLD", AssetClass.COMMODITY, gldPos, livePrice,
                BigDecimal.valueOf(100_000), BigDecimal.valueOf(40_000),
                bars, "Daily Test",
                new SentimentSnapshot("NEUTRAL", 1, 1, 2),
                defaultPolicy
        );

        assertThat(res.getSignal()).isEqualTo(SignalType.HOLD);
        assertThat(res.getActionCode()).isEqualTo("HOLD");
        assertThat(res.getSuggestedOrderSide()).isEqualTo("NONE");
        assertThat(res.getHeadlineSummary()).contains("Conserver").contains("GLD");
        assertThat(res.getDetailedRationale()).contains("Score quantitatif");
        assertThat(res.getPillars()).hasSize(5);
    }

    @Test
    void stopLossBreachedInDowntrend_shouldRecommendFullProtectiveSellExit() {
        List<OhlcBar> bars = buildTrendBars(260.0, -1.1, 55, 1.0);
        BigDecimal livePrice = BigDecimal.valueOf(bars.get(bars.size() - 1).close());

        // Bought ~9% higher than current price -> breaches -6% policy Stop-Loss
        PositionDto losingPos = PositionDto.builder()
                .symbol("AAPL")
                .quantity(BigDecimal.valueOf(50))
                .avgPrice(BigDecimal.valueOf(livePrice.doubleValue() * 1.095))
                .lastPrice(livePrice)
                .build();

        PositionAdviceDto res = advisor.evaluateCore(
                "AAPL", AssetClass.EQUITY, losingPos, livePrice,
                BigDecimal.valueOf(100_000), BigDecimal.valueOf(50_000),
                bars, "Daily Test",
                new SentimentSnapshot("NEGATIVE", 0, 3, 3),
                defaultPolicy
        );

        assertThat(res.getSignal()).isEqualTo(SignalType.SELL);
        assertThat(res.getActionCode()).isEqualTo("SELL_EXIT");
        assertThat(res.getRiskLevel()).isEqualTo("CRITICAL");
        assertThat(res.getSuggestedOrderSide()).isEqualTo("SELL");
        assertThat(res.getSuggestedPercentOfPosition().doubleValue()).isEqualTo(100.0);
        assertThat(res.getSuggestedQuantity().doubleValue()).isEqualTo(50.0);
    }

    @Test
    void takeProfitReachedWithOverboughtRsi_shouldRecommendPartialTrim() {
        // Steep rally -> RSI > 75 + P&L +16%
        List<OhlcBar> bars = buildTrendBars(180.0, 1.6, 55, 0.3);
        BigDecimal livePrice = BigDecimal.valueOf(bars.get(bars.size() - 1).close());

        PositionDto winnerPos = PositionDto.builder()
                .symbol("GLD")
                .quantity(BigDecimal.valueOf(60))
                .avgPrice(BigDecimal.valueOf(livePrice.doubleValue() / 1.16))
                .lastPrice(livePrice)
                .build();

        PositionAdviceDto res = advisor.evaluateCore(
                "GLD", AssetClass.COMMODITY, winnerPos, livePrice,
                BigDecimal.valueOf(100_000), BigDecimal.valueOf(40_000),
                bars, "Daily Test",
                new SentimentSnapshot("NEUTRAL", 0, 0, 0),
                defaultPolicy
        );

        assertThat(res.getSignal()).isEqualTo(SignalType.SELL);
        assertThat(res.getActionCode()).isEqualTo("TRIM_PROFIT");
        assertThat(res.getSuggestedOrderSide()).isEqualTo("SELL");
        assertThat(res.getSuggestedPercentOfPosition().doubleValue()).isBetween(40.0, 55.0);
        assertThat(res.getSuggestedQuantity().doubleValue()).isBetween(24.0, 35.0);
    }

    @Test
    void severelyOverweightPosition_shouldRecommendRebalanceTrimNotBuy() {
        List<OhlcBar> bars = buildTrendBars(200.0, 0.1, 55, 1.0);
        BigDecimal livePrice = BigDecimal.valueOf(bars.get(bars.size() - 1).close());

        // Position worth ~$45,000 = 45% of $100k portfolio (exceeds 30% max by +15%)
        double qty = 45_000.0 / livePrice.doubleValue();
        PositionDto heavyPos = PositionDto.builder()
                .symbol("AAPL")
                .quantity(BigDecimal.valueOf(qty))
                .avgPrice(livePrice)
                .lastPrice(livePrice)
                .build();

        PositionAdviceDto res = advisor.evaluateCore(
                "AAPL", AssetClass.EQUITY, heavyPos, livePrice,
                BigDecimal.valueOf(100_000), BigDecimal.valueOf(55_000),
                bars, "Daily Test",
                new SentimentSnapshot("NEUTRAL", 0, 0, 0),
                defaultPolicy
        );

        assertThat(res.getSignal()).isEqualTo(SignalType.SELL);
        assertThat(res.getActionCode()).isEqualTo("REBALANCE_TRIM");
        assertThat(res.getSuggestedOrderSide()).isEqualTo("SELL");
        assertThat(res.getSuggestedQuantity().doubleValue()).isGreaterThan(0.0);
    }

    @Test
    void holdAntiSpamDeduplication_skipsIdentical15sHoldsButAllowsRealChanges() {
        StrategyEngineService engine = new StrategyEngineService(
                null, null, null, null, null, null, null, null, new ObjectMapper(), null, null
        );
        Instant t0 = Instant.now();
        StrategySignal prevHold = StrategySignal.builder()
                .symbol("AAPL")
                .signal(SignalType.HOLD)
                .price(BigDecimal.valueOf(230.00))
                .ts(t0)
                .explanationJson("{\"actionCode\":\"HOLD\",\"rule\":\"Conserver AAPL\"}")
                .build();

        StrategyEngineService.SignalEvaluation sameHold = new StrategyEngineService.SignalEvaluation(
                SignalType.HOLD, Map.of("actionCode", "HOLD", "rule", "Conserver AAPL")
        );
        StrategyEngineService.SignalEvaluation buySignal = new StrategyEngineService.SignalEvaluation(
                SignalType.BUY, Map.of("actionCode", "BUY_MORE", "rule", "Renforcer AAPL")
        );

        // 15 seconds later, tiny price move -> MUST SKIP (prevents 15s spam!)
        assertThat(engine.shouldSkipRedundantHold(prevHold, sameHold, BigDecimal.valueOf(230.15), t0.plusSeconds(15), false))
                .isTrue();

        // Transition HOLD -> BUY -> MUST EMIT
        assertThat(engine.shouldSkipRedundantHold(prevHold, buySignal, BigDecimal.valueOf(230.15), t0.plusSeconds(15), false))
                .isFalse();

        // Significant price move (>= 1%) -> MUST EMIT fresh HOLD snapshot
        assertThat(engine.shouldSkipRedundantHold(prevHold, sameHold, BigDecimal.valueOf(233.50), t0.plusSeconds(30), false))
                .isFalse();

        // After 16 minutes -> MUST EMIT periodic heartbeat HOLD
        assertThat(engine.shouldSkipRedundantHold(prevHold, sameHold, BigDecimal.valueOf(230.05), t0.plusSeconds(16 * 60), false))
                .isFalse();

        // Explicit manual evaluation (forceEmit = true) -> MUST EMIT
        assertThat(engine.shouldSkipRedundantHold(prevHold, sameHold, BigDecimal.valueOf(230.05), t0.plusSeconds(5), true))
                .isFalse();
    }
}
