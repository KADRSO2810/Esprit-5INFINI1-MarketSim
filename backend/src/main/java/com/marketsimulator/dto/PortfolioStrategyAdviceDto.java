package com.marketsimulator.dto;

import com.marketsimulator.domain.SignalType;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

/**
 * Rich quantitative advisory response directly linked to the user's open portfolio positions.
 * Evaluates each held asset across 5 institutional pillars and outputs clear BUY_MORE / HOLD / TRIM / SELL verdicts.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class PortfolioStrategyAdviceDto {

    private Instant evaluatedAt;
    private Long sessionId;
    private BigDecimal totalEquity;
    private BigDecimal cashBalance;
    private BigDecimal cashRatioPct;
    private int totalPositions;
    private int buyMoreCount;
    private int holdCount;
    private int sellOrTrimCount;
    private String activeStrategyCode;
    private String activeStrategyName;
    private StrategyPolicyParams policy;
    private StrategyBenchmarkDto recommendedStrategy;
    private List<StrategyBenchmarkDto> strategyLeaderboard;
    private List<PositionAdviceDto> positions;

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class StrategyPolicyParams {
        private double maxPositionWeightPct;
        private double stopLossPct;
        private double takeProfitPct;
        private double minCashReservePct;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class PositionAdviceDto {
        private String symbol;
        private String assetClass;

        // Real portfolio metrics
        private BigDecimal quantityHeld;
        private BigDecimal avgCost;
        private BigDecimal currentPrice;
        private BigDecimal marketValue;
        private BigDecimal unrealizedPnl;
        private BigDecimal unrealizedPnlPct;
        private BigDecimal portfolioWeightPct;
        private BigDecimal configuredStopLoss;
        private BigDecimal configuredTakeProfit;

        // Final quantitative verdict
        private SignalType signal;            // BUY, HOLD, SELL
        private String actionCode;            // BUY_MORE, HOLD, TRIM_PROFIT, REBALANCE_TRIM, SELL_EXIT
        private String actionLabel;           // Human-readable French action title
        private int compositeScore;           // -100 to +100
        private int confidencePct;            // 40 to 96
        private String riskLevel;             // LOW, MODERATE, HIGH, CRITICAL

        // Actionable sizing & dynamic targets
        private String suggestedOrderSide;    // BUY, SELL, NONE
        private BigDecimal suggestedQuantity;
        private BigDecimal suggestedNotionalUsd;
        private BigDecimal suggestedPercentOfPosition;
        private BigDecimal suggestedStopLoss;
        private BigDecimal suggestedTakeProfit;
        private BigDecimal riskRewardRatio;

        // Explanations & auditability
        private String headlineSummary;
        private String detailedRationale;
        private String actionPlan;
        private String activeStrategyCode;
        private String activeStrategyName;
        private String bestStrategyCode;
        private String bestStrategyName;
        private BigDecimal bestStrategyWinRatePct;
        private List<AssetStrategyVoteDto> strategyComparison;
        private List<PillarScoreDto> pillars;
        private TechnicalSnapshotDto technicals;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class StrategyBenchmarkDto {
        private String strategyCode;          // TREND_MACD_ADX, BOLLINGER_MEAN_REVERSION, DONCHIAN_TURTLE_BREAKOUT, DUAL_MOMENTUM_QUALITY, PORTFOLIO_ADVISOR
        private String strategyName;
        private String category;              // Trend Following, Mean Reversion, Breakout CTA, Dual Momentum, Multi-Facteurs
        private String description;
        private String keyIndicators;
        private boolean recommended;
        private int rank;
        private BigDecimal winRatePct;        // Real audited signal success rate %
        private int totalActionableSignals;
        private int winningSignals;
        private int losingSignals;
        private BigDecimal avgSignalReturnPct;
        private BigDecimal profitFactor;
        private BigDecimal cumulativeReturnPct;
        private BigDecimal maxDrawdownPct;
        private int reliabilityScore;         // 0..100 composite score used to elect the #1 recommended strategy
        private String recommendationReason;
        private int currentBuyCount;
        private int currentHoldCount;
        private int currentSellCount;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class AssetStrategyVoteDto {
        private String strategyCode;
        private String strategyName;
        private SignalType signal;
        private String actionCode;
        private String actionLabel;
        private int score;
        private BigDecimal historicalWinRatePct;
        private int totalHistoricalSignals;
        private int winningHistoricalSignals;
        private BigDecimal avgSignalReturnPct;
        private BigDecimal profitFactor;
        private boolean bestForAsset;
        private String rationale;
        private String keyMetrics;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class PillarScoreDto {
        private String code;          // TREND, MOMENTUM, POSITION_PNL, ALLOCATION, SENTIMENT_VOL
        private String label;
        private int score;
        private int maxAbsScore;
        private String status;        // BULLISH, NEUTRAL, BEARISH, ALERT
        private String metricSummary;
        private String detail;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class TechnicalSnapshotDto {
        private BigDecimal ema9;
        private BigDecimal ema21;
        private BigDecimal sma50;
        private BigDecimal rsi14;
        private BigDecimal macdHistogram;
        private BigDecimal bollingerPctB;
        private BigDecimal atrPct;
        private String trendRegime;       // UPTREND, PULLBACK_IN_UPTREND, SIDEWAYS, DOWNTREND
        private String sentimentLabel;    // POSITIVE, NEUTRAL, NEGATIVE
        private int newsArticles48h;
        private int positiveNews48h;
        private int negativeNews48h;
        private int candlesUsed;
        private String dataSource;
    }
}
