package com.marketsimulator.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.Instant;
import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class PortfolioStructurerResponse {

    private String objectiveTitle;
    private String baselineMode; // CURRENT_PORTFOLIO or EQUAL_WEIGHT_BENCHMARK
    private int observationDays;
    private Instant calculatedAt;

    // Normalized blend weights (alpha + beta + gamma + lambda = 1)
    private double alphaGmv;
    private double betaErc;
    private double gammaCvar;
    private double lambdaIdd;
    private double shrinkageDelta;

    // CPPI Cash Shield & Sizing parameters
    private double totalCapital;
    private double riskyCapital;
    private double cashShieldPct;
    private double cashShieldAmount;
    private double thetaRisky;
    private double minCashFloorPct;
    private double maxSingleAssetWeightPct;
    private double maxAcceptableTailLossPct;
    private double rawEnsembleCvar95Pct;
    private double shockMultiplier;

    // Detailed mathematical formula specification & live numerical substitution
    private String masterFormulaLatex;
    private String numericalSubstitutionText;
    private List<FormulaStepDto> formulaSteps;

    // Risk & Loss Minimization metrics comparison
    private PortfolioRiskProfileDto baselineMetrics;
    private PortfolioRiskProfileDto structuredMetrics;
    private LossReductionSummaryDto lossReduction;

    // Per-asset optimization table & rebalancing plan
    private List<StructuredAssetAllocationDto> allocations;

    // Stress & Equity backtest trajectory (Baseline vs Structured)
    private List<SimulationPointDto> simulationCurve;

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class FormulaStepDto {
        private int stepNumber;
        private String title;
        private String symbolTag;
        private String equation;
        private String explanation;
        private String numericResult;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class PortfolioRiskProfileDto {
        private double annualVolatilityPct;
        private double downsideDeviationPct;
        private double var95Pct;
        private double var95Amount;
        private double cvar95Pct;
        private double cvar95Amount;
        private double maxDrawdownPct;
        private double annualizedReturnPct;
        private double sharpeRatio;
        private double sortinoRatio;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class LossReductionSummaryDto {
        private double cvarReductionPct;
        private double varReductionPct;
        private double volatilityReductionPct;
        private double drawdownReductionPct;
        private double savedTailLossAmount;
        private double diversificationScore;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class StructuredAssetAllocationDto {
        private String symbol;
        private String assetClass;
        private String sectorDomain;
        private double currentPrice;
        private double annualVolatilityPct;
        private double downsideDevPct;
        private double assetMaxDrawdownPct;
        private double betaVsSpy;

        // Per-algorithm risky weights (% summing to 100 across assets)
        private double gmvWeightPct;
        private double ercWeightPct;
        private double minCvarWeightPct;
        private double iddWeightPct;
        private double ensembleRiskyWeightPct;

        // Final shielded weight (% of total capital, including cash shield)
        private double finalWeightPct;
        private double targetValue;
        private double targetUnits;

        // Current portfolio comparison for rebalancing
        private double currentValue;
        private double currentWeightPct;
        private double deltaValue;
        private String rebalanceAction; // BUY, SELL, HOLD
        private String dataSource; // REAL_CANDLES or MULTI_FACTOR_CALIBRATED
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class SimulationPointDto {
        private int dayIndex;
        private String label;
        private double baselineEquity;
        private double structuredEquity;
        private double baselineDrawdownPct;
        private double structuredDrawdownPct;
    }
}
