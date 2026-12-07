package com.marketsimulator.dto.signal;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * Transparent per-factor quantitative breakdown explaining why a signal is favored
 * (or penalized) to reach its Take-Profit level during the current trading session.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class SignalFactorDto {
    private String key;           // INTRADAY, TREND, RSI, TP_BACKTEST, VOLATILITY_RR, NEWS_FLOW
    private String label;         // Human-readable factor title
    private String measuredValue; // Real observed metric (e.g. "RSI 54.2", "Var -8.10%", "68% sur 25j")
    private int score;            // Normalized 0..100
    private int weightPct;        // Weight in global conviction score (sum = 100)
    private String impact;        // FAVORABLE, NEUTRE, PRUDENCE
    private String explanation;   // Concrete 1-sentence justification tied to TP probability
}
