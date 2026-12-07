package com.marketsimulator.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class PortfolioStructurerRequest {
    /** Symbols to structure. When empty, uses user's open positions or a multi-asset defensive basket. */
    private List<String> symbols;

    /** Total capital to allocate (USD). When null, uses live portfolio equity. */
    private Double totalCapital;

    /** Blend coefficient alpha for Minimum Variance (Ledoit-Wolf GMV). */
    private Double alphaGmv;

    /** Blend coefficient beta for Equal Risk Contribution (Risk Parity). */
    private Double betaErc;

    /** Blend coefficient gamma for Min-CVaR 95% Expected Shortfall. */
    private Double gammaCvar;

    /** Blend coefficient lambda for Inverse Downside-Drawdown Parity. */
    private Double lambdaIdd;

    /** Maximum allocation cap per single risky asset in % (10..100). */
    private Double maxSingleAssetWeightPct;

    /** Minimum liquidity reserve floor in % (0..90). */
    private Double minCashFloorPct;

    /** Maximum tolerated daily 95% tail loss (L_max) in % for CPPI cash shield. */
    private Double maxAcceptableTailLossPct;

    /** Ledoit-Wolf shrinkage intensity delta (0..0.7). */
    private Double shrinkageDelta;

    /** Historical lookback horizon in trading days. */
    private Integer lookbackDays;
}
