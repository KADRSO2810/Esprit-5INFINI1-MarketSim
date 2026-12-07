package com.marketsimulator.service;

import com.marketsimulator.domain.SignalType;
import com.marketsimulator.domain.StrategyType;
import com.marketsimulator.dto.PortfolioStrategyAdviceDto.AssetStrategyVoteDto;
import com.marketsimulator.dto.PortfolioStrategyAdviceDto.StrategyBenchmarkDto;
import com.marketsimulator.service.PortfolioStrategyAdvisorService.OhlcBar;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.*;

/**
 * Institutional Quantitative Strategy Suite & Empirical Walk-Forward Signal Backtester.
 *
 * Implements 5 distinct, battle-tested quantitative methodologies:
 *   1. TREND_MACD_ADX           — Institutional Trend Following (EMA 9/21/50 + MACD + Wilder ADX/DI)
 *   2. BOLLINGER_MEAN_REVERSION — Statistical Mean Reversion (Bollinger 20/2σ + Z-Score + RSI14 + Stochastic %K)
 *   3. DONCHIAN_TURTLE_BREAKOUT — CTA Donchian Channel Breakout ("Turtles" 20/10 + ROC + ATR)
 *   4. DUAL_MOMENTUM_QUALITY    — Antonacci Dual Momentum (10/21/63d Returns + Vol-Adjusted Sharpe + Peak Drawdown)
 *   5. PORTFOLIO_ADVISOR        — Multi-Factor 5-Pillar Portfolio Model (Trend + Momentum + PRU/SL/TP + Risk + FinBERT)
 *
 * Performs strict zero-look-ahead walk-forward historical signal evaluation on every held asset
 * to rank strategies by real signal success rate (Win Rate %, Profit Factor, Expectancy) and elect
 * the #1 Recommended Strategy.
 */
@Service
public class QuantStrategySuiteService {

    public static final List<StrategyType> SUITE_STRATEGIES = List.of(
            StrategyType.TREND_MACD_ADX,
            StrategyType.BOLLINGER_MEAN_REVERSION,
            StrategyType.DONCHIAN_TURTLE_BREAKOUT,
            StrategyType.DUAL_MOMENTUM_QUALITY,
            StrategyType.PORTFOLIO_ADVISOR
    );

    private static final int FORWARD_HORIZON_BARS = 5;
    private static final int SIGNAL_COOLDOWN_BARS = 3;

    public StrategyMetadata metadataFor(StrategyType type) {
        return switch (type) {
            case TREND_MACD_ADX -> new StrategyMetadata(
                    "TREND_MACD_ADX",
                    "Trend Following Institutionnel (EMA / MACD / ADX)",
                    "Suivi de Tendance",
                    "Suit les tendances directionnelles confirmées par la force ADX(14) et +DI/-DI ; évite les faux signaux en marché plat.",
                    "EMA 9/21 · SMA 50 · MACD(12,26,9) · ADX(14) & ±DI"
            );
            case BOLLINGER_MEAN_REVERSION -> new StrategyMetadata(
                    "BOLLINGER_MEAN_REVERSION",
                    "Retour à la Moyenne Statistique (Bollinger & Z-Score)",
                    "Mean Reversion",
                    "Achète les excès baissiers statistiquement rares (Z-Score ≤ -1,35σ, RSI & Stochastique bas) et prend profits sur surachat (≥ +1,50σ).",
                    "Bollinger(20, 2σ) · Z-Score · RSI(14) · Stochastique %K(14)"
            );
            case DONCHIAN_TURTLE_BREAKOUT -> new StrategyMetadata(
                    "DONCHIAN_TURTLE_BREAKOUT",
                    "Cassure Donchian « Turtles » (Canal 20/10 & ROC)",
                    "Breakout CTA",
                    "Inspirée du système hedge-fund Turtles : renforce sur cassure / pression haute 20 jours et sort rapidement sous le plancher 10 jours.",
                    "Canal Donchian 20j / Sortie 10j · ROC(10) · ATR(14)"
            );
            case DUAL_MOMENTUM_QUALITY -> new StrategyMetadata(
                    "DUAL_MOMENTUM_QUALITY",
                    "Dual Momentum & Régime Volatilité (Antonacci)",
                    "Dual Momentum",
                    "Combine le momentum absolu multi-horizons (10j/21j/63j), le Sharpe Momentum ajusté de la volatilité et un bouclier anti-drawdown 60j.",
                    "ROC 10/21/63j · Volatilité 20j · Sharpe Mom. · Drawdown Pic 60j"
            );
            default -> new StrategyMetadata(
                    "PORTFOLIO_ADVISOR",
                    "Multi-Facteurs Portefeuille (5 Piliers + FinBERT)",
                    "Multi-Facteurs",
                    "Synthèse équilibrée croisant tendance, momentum, P&L par rapport à votre PRU, budget de risque portefeuille et sentiment FinBERT.",
                    "EMA/MACD · RSI/BB · PRU/SL/TP · Poids Max · FinBERT + ATR"
            );
        };
    }

    public StrategyType parseSuiteStrategyOrNull(String code) {
        if (code == null || code.isBlank() || "AUTO".equalsIgnoreCase(code) || "RECOMMENDED".equalsIgnoreCase(code)) {
            return null;
        }
        try {
            StrategyType t = StrategyType.valueOf(code.trim().toUpperCase(Locale.ROOT));
            return SUITE_STRATEGIES.contains(t) ? t : null;
        } catch (Exception ignored) {
            return null;
        }
    }

    // =========================================================================
    // 1. Live Signal Evaluation for each Solid Institutional Strategy
    // =========================================================================

    public StrategySignalResult evaluateStrategy(StrategyType type, List<OhlcBar> bars) {
        if (bars == null || bars.size() < 12) {
            return new StrategySignalResult(
                    type, SignalType.HOLD, "HOLD", "CONSERVER (HISTORIQUE COURT)",
                    0, "Historique de bougies insuffisant pour valider un signal robuste.",
                    "Barres disponibles : " + (bars != null ? bars.size() : 0),
                    Map.of("candlesUsed", bars != null ? bars.size() : 0)
            );
        }
        return switch (type) {
            case TREND_MACD_ADX -> evaluateTrendMacdAdx(bars);
            case BOLLINGER_MEAN_REVERSION -> evaluateBollingerMeanReversion(bars);
            case DONCHIAN_TURTLE_BREAKOUT -> evaluateDonchianTurtleBreakout(bars);
            case DUAL_MOMENTUM_QUALITY -> evaluateDualMomentumQuality(bars);
            default -> evaluateMultiFactorTechnicalCore(bars);
        };
    }

    /**
     * Strategy 1: Institutional Trend Following — EMA(9/21), SMA(50), MACD(12,26,9) & Wilder ADX(14)/±DI.
     */
    private StrategySignalResult evaluateTrendMacdAdx(List<OhlcBar> bars) {
        double[] closes = toCloses(bars);
        int n = closes.length;
        double price = closes[n - 1];
        double ema9 = PortfolioStrategyAdvisorService.computeEma(closes, Math.min(9, n));
        double ema21 = PortfolioStrategyAdvisorService.computeEma(closes, Math.min(21, n));
        double sma50 = PortfolioStrategyAdvisorService.computeSma(closes, Math.min(50, n));
        double macdHist = PortfolioStrategyAdvisorService.computeMacdHistogram(closes);
        double prevMacdHist = n > 27
                ? PortfolioStrategyAdvisorService.computeMacdHistogram(Arrays.copyOf(closes, n - 1))
                : macdHist;
        AdxResult adx = computeWilderAdx(bars, Math.min(14, n - 2));

        double emaSpreadPct = ema21 > 0 ? ((ema9 - ema21) / ema21) * 100.0 : 0.0;
        boolean macdRising = macdHist >= prevMacdHist;
        boolean strongTrend = adx.adx() >= 20.0;

        int score = 0;
        if (ema9 > ema21) score += 22; else score -= 22;
        if (price > sma50) score += 16; else score -= 16;
        if (macdHist > 0) score += (macdRising ? 18 : 8); else score -= (!macdRising ? 18 : 8);
        if (adx.plusDi() > adx.minusDi()) score += (strongTrend ? 24 : 10);
        else score -= (strongTrend ? 24 : 10);
        if (price > ema9 && ema9 > ema21) score += 10;
        else if (price < ema9 && ema9 < ema21) score -= 10;
        score = clampInt(score, -100, 100);

        SignalType signal;
        String actionCode;
        String actionLabel;
        String rationale;

        if (!strongTrend && Math.abs(score) < 55) {
            signal = SignalType.HOLD;
            actionCode = "HOLD";
            actionLabel = "CONSERVER (MARCHÉ SANS TENDANCE)";
            rationale = String.format(Locale.US,
                    "ADX(14) faible à %.1f (< 20) : marché en dérive horizontale. Le suivi de tendance filtre le bruit et recommande d'attendre une impulsion directionnelle.",
                    adx.adx());
        } else if (score >= 38 && ema9 > ema21 && adx.plusDi() > adx.minusDi() && macdHist >= 0) {
            signal = SignalType.BUY;
            actionCode = "BUY_MORE";
            actionLabel = "ACHETER PLUS (TENDANCE FORTE)";
            rationale = String.format(Locale.US,
                    "Tendance haussière confirmée : EMA9 ($%.2f) > EMA21 ($%.2f, %+.2f%%), cours > SMA50, ADX=%.1f (+DI %.1f > -DI %.1f) et MACD positif.",
                    ema9, ema21, emaSpreadPct, adx.adx(), adx.plusDi(), adx.minusDi());
        } else if (score <= -38 && ema9 < ema21 && adx.minusDi() > adx.plusDi() && macdHist <= 0) {
            signal = SignalType.SELL;
            actionCode = "TRIM_PROFIT";
            actionLabel = "VENDRE / ALLÉGER (RUPTURE TENDANCE)";
            rationale = String.format(Locale.US,
                    "Rupture de tendance baissière confirmée : EMA9 ($%.2f) < EMA21 ($%.2f, %.2f%%), ADX=%.1f (-DI %.1f > +DI %.1f) et MACD négatif.",
                    ema9, ema21, emaSpreadPct, adx.adx(), adx.minusDi(), adx.plusDi());
        } else {
            signal = SignalType.HOLD;
            actionCode = "HOLD";
            actionLabel = "CONSERVER (TENDANCE EN COURS)";
            rationale = String.format(Locale.US,
                    "Tendance %s (EMA9/21 %+.2f%%, ADX=%.1f, +DI=%.1f / -DI=%.1f) sans signal complet d'entrée ou de retournement.",
                    ema9 >= ema21 ? "haussière" : "baissière", emaSpreadPct, adx.adx(), adx.plusDi(), adx.minusDi());
        }

        String metrics = String.format(Locale.US, "ADX %.1f · +DI %.0f / -DI %.0f · EMA %+.2f%%",
                adx.adx(), adx.plusDi(), adx.minusDi(), emaSpreadPct);
        Map<String, Object> indicatorMap = new LinkedHashMap<>();
        indicatorMap.put("ema9", round(ema9, 4));
        indicatorMap.put("ema21", round(ema21, 4));
        indicatorMap.put("sma50", round(sma50, 4));
        indicatorMap.put("macdHistogram", round(macdHist, 4));
        indicatorMap.put("adx14", round(adx.adx(), 2));
        indicatorMap.put("plusDi14", round(adx.plusDi(), 2));
        indicatorMap.put("minusDi14", round(adx.minusDi(), 2));

        return new StrategySignalResult(StrategyType.TREND_MACD_ADX, signal, actionCode, actionLabel, score, rationale, metrics, indicatorMap);
    }

    /**
     * Strategy 2: Statistical Mean Reversion — Bollinger(20, 2σ), Z-Score, Wilder RSI(14) & Stochastic %K(14).
     */
    private StrategySignalResult evaluateBollingerMeanReversion(List<OhlcBar> bars) {
        double[] closes = toCloses(bars);
        int n = closes.length;
        double price = closes[n - 1];
        int p = Math.min(20, n);
        double mean = PortfolioStrategyAdvisorService.computeSma(closes, p);
        double std = computeStdDev(closes, p, mean);
        double zScore = std > 1e-9 ? (price - mean) / std : 0.0;
        double upperBand = mean + 2.0 * std;
        double lowerBand = mean - 2.0 * std;
        double rsi14 = PortfolioStrategyAdvisorService.computeWilderRsi(closes, Math.min(14, n - 1));
        double stochK = computeStochasticK(bars, Math.min(14, n));

        int score = 0;
        // Mean reversion: negative Z-score / low RSI / low Stoch = bullish bounce opportunity!
        if (zScore <= -1.8) score += 40;
        else if (zScore <= -1.25) score += 26;
        else if (zScore >= 1.8) score -= 40;
        else if (zScore >= 1.35) score -= 26;
        else score += (int) Math.round(-zScore * 10.0);

        if (rsi14 <= 30) score += 32;
        else if (rsi14 <= 38) score += 18;
        else if (rsi14 >= 72) score -= 32;
        else if (rsi14 >= 65) score -= 16;

        if (stochK <= 20) score += 22;
        else if (stochK >= 82) score -= 22;
        score = clampInt(score, -100, 100);

        SignalType signal;
        String actionCode;
        String actionLabel;
        String rationale;

        if (score >= 34 && (zScore <= -1.15 || rsi14 <= 36.0)) {
            signal = SignalType.BUY;
            actionCode = "BUY_MORE";
            actionLabel = "ACHETER PLUS (EXCÈS BAISSIER)";
            rationale = String.format(Locale.US,
                    "Sous-évaluation statistique détectée : Z-Score = %.2fσ sous la moyenne 20j ($%.2f), RSI=%.1f et Stochastique %%K=%.0f%% → forte probabilité de retour vers $%.2f.",
                    zScore, mean, rsi14, stochK, mean);
        } else if (score <= -34 && (zScore >= 1.25 || rsi14 >= 69.0)) {
            signal = SignalType.SELL;
            actionCode = "TRIM_PROFIT";
            actionLabel = "VENDRE / ALLÉGER (SURACHAT STATISTIQUE)";
            rationale = String.format(Locale.US,
                    "Extension statistique excessive : Z-Score = %+.2fσ proche de la bande haute ($%.2f), RSI=%.1f et Stochastique %%K=%.0f%% → sécuriser les profits avant retour à la moyenne.",
                    zScore, upperBand, rsi14, stochK);
        } else {
            signal = SignalType.HOLD;
            actionCode = "HOLD";
            actionLabel = "CONSERVER (BANDE D'ÉQUILIBRE)";
            rationale = String.format(Locale.US,
                    "Cours dans sa bande d'équilibre statistique (Z-Score %+.2fσ, RSI %.1f, Stoch %%K %.0f%%) entre $%.2f et $%.2f.",
                    zScore, rsi14, stochK, lowerBand, upperBand);
        }

        String metrics = String.format(Locale.US, "Z-Score %+.2fσ · RSI %.1f · Stoch %.0f%%", zScore, rsi14, stochK);
        Map<String, Object> indicatorMap = new LinkedHashMap<>();
        indicatorMap.put("mean20", round(mean, 4));
        indicatorMap.put("zScore20", round(zScore, 2));
        indicatorMap.put("bollingerLower", round(lowerBand, 4));
        indicatorMap.put("bollingerUpper", round(upperBand, 4));
        indicatorMap.put("rsi14", round(rsi14, 2));
        indicatorMap.put("stochasticK14", round(stochK, 1));

        return new StrategySignalResult(StrategyType.BOLLINGER_MEAN_REVERSION, signal, actionCode, actionLabel, score, rationale, metrics, indicatorMap);
    }

    /**
     * Strategy 3: CTA Donchian Channel Breakout ("Turtles" 20/10 + ROC(10) + ATR).
     */
    private StrategySignalResult evaluateDonchianTurtleBreakout(List<OhlcBar> bars) {
        int n = bars.size();
        double price = bars.get(n - 1).close();
        int lookback20 = Math.min(20, n - 1);
        int lookback10 = Math.min(10, n - 1);

        // Strictly prior bars [n-1-lookback .. n-2] so breakout is genuine (no self-inclusion)
        double upper20 = Double.NEGATIVE_INFINITY;
        double lower20 = Double.POSITIVE_INFINITY;
        for (int i = n - 1 - lookback20; i < n - 1; i++) {
            upper20 = Math.max(upper20, bars.get(i).high());
            lower20 = Math.min(lower20, bars.get(i).low());
        }
        double exitLow10 = Double.POSITIVE_INFINITY;
        double exitHigh10 = Double.NEGATIVE_INFINITY;
        for (int i = n - 1 - lookback10; i < n - 1; i++) {
            exitLow10 = Math.min(exitLow10, bars.get(i).low());
            exitHigh10 = Math.max(exitHigh10, bars.get(i).high());
        }

        double range20 = Math.max(1e-9, upper20 - lower20);
        double channelPos = (price - lower20) / range20; // >1.0 = breakout above 20d high!
        double mid20 = (upper20 + lower20) / 2.0;
        double roc10 = computeRoc(bars, Math.min(10, n - 1));
        double atrPct = PortfolioStrategyAdvisorService.computeAtrPct(bars, Math.min(14, n - 1), price);

        int score = (int) Math.round((channelPos - 0.5) * 90.0);
        if (price >= upper20) score += 28;
        else if (price <= exitLow10) score -= 35;
        if (roc10 > 2.0) score += 16;
        else if (roc10 < -2.0) score -= 16;
        score = clampInt(score, -100, 100);

        SignalType signal;
        String actionCode;
        String actionLabel;
        String rationale;

        if ((price >= upper20 * 0.994 || channelPos >= 0.90) && roc10 > 1.0) {
            signal = SignalType.BUY;
            actionCode = "BUY_MORE";
            actionLabel = "ACHETER PLUS (CASSURE DONCHIAN 20J)";
            rationale = String.format(Locale.US,
                    "Cassure haussière Turtles : cours ($%.2f) au sommet du canal 20j ($%.2f, position %.0f%%) avec impulsion ROC(10) = %+.2f%%.",
                    price, upper20, channelPos * 100.0, roc10);
        } else if (price <= exitLow10 * 1.005 || (channelPos <= 0.14 && roc10 < -1.2)) {
            signal = SignalType.SELL;
            actionCode = "SELL_EXIT";
            actionLabel = "VENDRE / ALLÉGER (CASSURE PLANCHER 10J)";
            rationale = String.format(Locale.US,
                    "Signal de sortie Turtles : rupture du plancher Donchian 10j ($%.2f) au cours de $%.2f avec ROC(10) = %.2f%%.",
                    exitLow10, price, roc10);
        } else {
            signal = SignalType.HOLD;
            actionCode = "HOLD";
            actionLabel = "CONSERVER (DANS LE CANAL DONCHIAN)";
            rationale = String.format(Locale.US,
                    "Cours ($%.2f) à l'intérieur du canal 20j [$%.2f – $%.2f] (position %.0f%%, sortie basse à $%.2f). Laisser évoluer la tendance.",
                    price, lower20, upper20, clampVal(channelPos * 100.0, 0.0, 100.0), exitLow10);
        }

        String metrics = String.format(Locale.US, "Canal 20j %.0f%% · Sortie 10j $%.2f · ROC10 %+.1f%%",
                clampVal(channelPos * 100.0, 0.0, 120.0), exitLow10, roc10);
        Map<String, Object> indicatorMap = new LinkedHashMap<>();
        indicatorMap.put("donchianUpper20", round(upper20, 4));
        indicatorMap.put("donchianMid20", round(mid20, 4));
        indicatorMap.put("donchianLower20", round(lower20, 4));
        indicatorMap.put("donchianExitLow10", round(exitLow10, 4));
        indicatorMap.put("channelPositionPct", round(channelPos * 100.0, 1));
        indicatorMap.put("roc10Pct", round(roc10, 2));
        indicatorMap.put("atrPct", round(atrPct, 2));

        return new StrategySignalResult(StrategyType.DONCHIAN_TURTLE_BREAKOUT, signal, actionCode, actionLabel, score, rationale, metrics, indicatorMap);
    }

    /**
     * Strategy 4: Antonacci Dual Momentum & Volatility Regime (ROC 10/21/63d + Sharpe Momentum + 60d Peak Drawdown).
     */
    private StrategySignalResult evaluateDualMomentumQuality(List<OhlcBar> bars) {
        double[] closes = toCloses(bars);
        int n = closes.length;
        double price = closes[n - 1];
        double roc10 = computeRoc(bars, Math.min(10, n - 1));
        double roc21 = computeRoc(bars, Math.min(21, n - 1));
        double roc63 = computeRoc(bars, Math.min(63, n - 1));
        double annualVolPct = computeAnnualizedVolPct(closes, Math.min(20, n - 1));

        int peakWindow = Math.min(60, n);
        double peak60 = Double.NEGATIVE_INFINITY;
        for (int i = n - peakWindow; i < n; i++) {
            peak60 = Math.max(peak60, bars.get(i).high());
        }
        double drawdownFromPeakPct = peak60 > 0 ? ((price - peak60) / peak60) * 100.0 : 0.0;

        // Volatility-adjusted Dual Momentum (monthly-normalized Sharpe proxy)
        double monthlyVol = Math.max(1.2, annualVolPct / Math.sqrt(12.0));
        double blendedMom = 0.25 * roc10 + 0.45 * roc21 + 0.30 * roc63;
        double sharpeMomentum = blendedMom / monthlyVol;

        int score = (int) Math.round(clampVal(sharpeMomentum * 38.0, -55.0, 55.0));
        if (roc21 > 1.5 && roc63 > 1.5) score += 20;
        else if (roc21 < -1.5 && roc63 < -1.5) score -= 22;
        if (drawdownFromPeakPct <= -8.5) score -= 25;
        else if (drawdownFromPeakPct >= -3.5 && roc10 > 0) score += 12;
        if (annualVolPct > 45.0) score -= 10;
        score = clampInt(score, -100, 100);

        SignalType signal;
        String actionCode;
        String actionLabel;
        String rationale;

        if (score >= 34 && roc21 > 1.2 && roc10 > 0.3 && drawdownFromPeakPct > -6.0) {
            signal = SignalType.BUY;
            actionCode = "BUY_MORE";
            actionLabel = "ACHETER PLUS (DUAL MOMENTUM POSITIF)";
            rationale = String.format(Locale.US,
                    "Momentum absolu multi-horizons solide : ROC21=%+.1f%%, ROC63=%+.1f%%, Sharpe Momentum=%.2f avec volatilité maîtrisée (%.1f%%/an) et drawdown pic %.1f%%.",
                    roc21, roc63, sharpeMomentum, annualVolPct, drawdownFromPeakPct);
        } else if (drawdownFromPeakPct <= -9.0 || (score <= -30 && roc21 < -1.5 && roc10 < -0.5)) {
            signal = SignalType.SELL;
            actionCode = "TRIM_PROFIT";
            actionLabel = "VENDRE / RÉDUIRE (RÉGIME MOMENTUM NÉGATIF)";
            rationale = String.format(Locale.US,
                    "Dégradation du régime Dual Momentum : ROC10=%.1f%%, ROC21=%.1f%%, Sharpe Mom.=%.2f et drawdown pic 60j à %.1f%% → rotation défensive vers le cash.",
                    roc10, roc21, sharpeMomentum, drawdownFromPeakPct);
        } else {
            signal = SignalType.HOLD;
            actionCode = "HOLD";
            actionLabel = "CONSERVER (RÉGIME STABLE)";
            rationale = String.format(Locale.US,
                    "Régime Dual Momentum équilibré (ROC21 %+.1f%%, ROC63 %+.1f%%, vol %.1f%%/an, drawdown %.1f%%) sans rupture de régime.",
                    roc21, roc63, annualVolPct, drawdownFromPeakPct);
        }

        String metrics = String.format(Locale.US, "ROC21 %+.1f%% · Sharpe %.2f · DD %.1f%%",
                roc21, sharpeMomentum, drawdownFromPeakPct);
        Map<String, Object> indicatorMap = new LinkedHashMap<>();
        indicatorMap.put("roc10Pct", round(roc10, 2));
        indicatorMap.put("roc21Pct", round(roc21, 2));
        indicatorMap.put("roc63Pct", round(roc63, 2));
        indicatorMap.put("annualizedVolPct", round(annualVolPct, 1));
        indicatorMap.put("sharpeMomentum", round(sharpeMomentum, 2));
        indicatorMap.put("drawdownFromPeak60Pct", round(drawdownFromPeakPct, 2));

        return new StrategySignalResult(StrategyType.DUAL_MOMENTUM_QUALITY, signal, actionCode, actionLabel, score, rationale, metrics, indicatorMap);
    }

    /**
     * Technical core of Strategy 5 (PORTFOLIO_ADVISOR) used during walk-forward historical bar simulation.
     */
    private StrategySignalResult evaluateMultiFactorTechnicalCore(List<OhlcBar> bars) {
        double[] closes = toCloses(bars);
        int n = closes.length;
        double price = closes[n - 1];
        double ema9 = PortfolioStrategyAdvisorService.computeEma(closes, Math.min(9, n));
        double ema21 = PortfolioStrategyAdvisorService.computeEma(closes, Math.min(21, n));
        double sma50 = PortfolioStrategyAdvisorService.computeSma(closes, Math.min(50, n));
        double rsi14 = PortfolioStrategyAdvisorService.computeWilderRsi(closes, Math.min(14, n - 1));
        double macdHist = PortfolioStrategyAdvisorService.computeMacdHistogram(closes);
        double bbPctB = PortfolioStrategyAdvisorService.computeBollingerPctB(closes, Math.min(20, n), price);

        int trend = 0;
        if (price > ema9 && ema9 > ema21) trend = 20 + (price > sma50 ? 6 : 0) + (macdHist >= 0 ? 6 : -2);
        else if (ema9 > ema21 && price >= ema21 * 0.985) trend = 16 + (price > sma50 ? 6 : 0);
        else if (price < ema9 && ema9 < ema21) trend = -20 + (price < sma50 ? -6 : 0) + (macdHist <= 0 ? -6 : 2);

        int mom = 0;
        if (rsi14 < 34) mom = 22;
        else if (rsi14 < 42) mom = 12;
        else if (rsi14 <= 62) mom = 6;
        else if (rsi14 > 74) mom = -24;
        else if (rsi14 > 68) mom = -14;
        if (bbPctB < 0.15) mom += 5;
        else if (bbPctB > 0.92) mom -= 5;

        int score = clampInt(trend + mom, -100, 100);
        SignalType sig = score >= 28 ? SignalType.BUY : (score <= -24 ? SignalType.SELL : SignalType.HOLD);
        String actCode = sig == SignalType.BUY ? "BUY_MORE" : (sig == SignalType.SELL ? "TRIM_PROFIT" : "HOLD");
        String actLbl = sig == SignalType.BUY ? "ACHETER PLUS (5 PILIERS)" : (sig == SignalType.SELL ? "ALLÉGER / VENDRE (5 PILIERS)" : "CONSERVER (5 PILIERS)");
        String metrics = String.format(Locale.US, "EMA9/21 · RSI %.1f · BB %.0f%%", rsi14, bbPctB * 100.0);
        return new StrategySignalResult(StrategyType.PORTFOLIO_ADVISOR, sig, actCode, actLbl, score,
                "Synthèse technique Multi-Facteurs (EMA/MACD + RSI/Bollinger).", metrics,
                Map.of("ema9", round(ema9, 4), "ema21", round(ema21, 4), "rsi14", round(rsi14, 2)));
    }

    // =========================================================================
    // 2. Empirical Walk-Forward Signal Backtester (Zero Look-Ahead Bias!)
    // =========================================================================

    public BacktestAuditResult backtestStrategyOnBars(StrategyType type, List<OhlcBar> bars) {
        if (bars == null || bars.size() < 28) {
            return BacktestAuditResult.empty(type);
        }

        int n = bars.size();
        int warmup = Math.min(26, Math.max(14, n / 3));
        int lastEvalIdx = n - FORWARD_HORIZON_BARS - 1;
        if (lastEvalIdx <= warmup) {
            return BacktestAuditResult.empty(type);
        }

        int totalSignals = 0;
        int wins = 0;
        int losses = 0;
        double sumSignedReturnPct = 0.0;
        double grossProfitPct = 0.0;
        double grossLossPct = 0.0;
        double equity = 100.0;
        double peakEquity = 100.0;
        double maxDrawdownPct = 0.0;

        int cooldown = 0;
        for (int t = warmup; t <= lastEvalIdx; t++) {
            if (cooldown > 0) {
                cooldown--;
                continue;
            }
            List<OhlcBar> historicalSlice = bars.subList(0, t + 1);
            StrategySignalResult res = evaluateStrategy(type, historicalSlice);
            if (res.signal() == SignalType.HOLD) {
                continue;
            }

            double entryPrice = bars.get(t).close();
            double exitPrice = bars.get(t + FORWARD_HORIZON_BARS).close();
            if (entryPrice <= 0 || exitPrice <= 0) continue;

            double rawForwardPct = ((exitPrice - entryPrice) / entryPrice) * 100.0;
            double signedPct = (res.signal() == SignalType.BUY) ? rawForwardPct : -rawForwardPct;

            // Check intraday path within horizon for early +2.5% target hit before -2.5% stop
            boolean earlyWin = false;
            boolean earlyLoss = false;
            for (int h = 1; h <= FORWARD_HORIZON_BARS; h++) {
                OhlcBar fwd = bars.get(t + h);
                if (res.signal() == SignalType.BUY) {
                    double hiPct = ((fwd.high() - entryPrice) / entryPrice) * 100.0;
                    double loPct = ((fwd.low() - entryPrice) / entryPrice) * 100.0;
                    if (hiPct >= 2.5 && loPct > -2.5) { earlyWin = true; break; }
                    if (loPct <= -2.5 && hiPct < 2.5) { earlyLoss = true; break; }
                } else {
                    double dropPct = ((entryPrice - fwd.low()) / entryPrice) * 100.0;
                    double risePct = ((fwd.high() - entryPrice) / entryPrice) * 100.0;
                    if (dropPct >= 2.5 && risePct < 2.5) { earlyWin = true; break; }
                    if (risePct >= 2.5 && dropPct < 2.5) { earlyLoss = true; break; }
                }
            }

            boolean isWin = earlyWin || (!earlyLoss && signedPct > 0.10);
            totalSignals++;
            if (isWin) wins++; else losses++;

            double effectivePct = earlyWin ? Math.max(signedPct, 2.2) : (earlyLoss ? Math.min(signedPct, -2.2) : signedPct);
            sumSignedReturnPct += effectivePct;
            if (effectivePct > 0) grossProfitPct += effectivePct;
            else grossLossPct += Math.abs(effectivePct);

            equity *= (1.0 + Math.max(-0.20, Math.min(0.25, effectivePct / 100.0)));
            if (equity > peakEquity) peakEquity = equity;
            double dd = peakEquity > 0 ? ((peakEquity - equity) / peakEquity) * 100.0 : 0.0;
            if (dd > maxDrawdownPct) maxDrawdownPct = dd;

            cooldown = SIGNAL_COOLDOWN_BARS;
        }

        if (totalSignals == 0) {
            return BacktestAuditResult.empty(type);
        }

        double winRatePct = (wins * 100.0) / totalSignals;
        double avgRetPct = sumSignedReturnPct / totalSignals;
        double profitFactor = grossLossPct > 0.05 ? (grossProfitPct / grossLossPct) : (grossProfitPct > 0 ? 3.5 : 1.0);
        profitFactor = Math.min(5.0, profitFactor);
        double cumRetPct = equity - 100.0;
        int reliabilityScore = computeReliabilityScore(winRatePct, profitFactor, avgRetPct, totalSignals);

        return new BacktestAuditResult(
                type, totalSignals, wins, losses,
                winRatePct, avgRetPct, profitFactor, cumRetPct, maxDrawdownPct, reliabilityScore
        );
    }

    /**
     * Evaluates & audits all 5 strategies on one asset and returns the ranked AssetStrategyVoteDto list.
     */
    public List<AssetStrategyVoteDto> compareAllStrategiesForAsset(
            List<OhlcBar> bars,
            StrategySignalResult livePortfolioAdvisorOverride
    ) {
        List<AssetAuditPair> pairs = new ArrayList<>();
        for (StrategyType type : SUITE_STRATEGIES) {
            StrategySignalResult live = (type == StrategyType.PORTFOLIO_ADVISOR && livePortfolioAdvisorOverride != null)
                    ? livePortfolioAdvisorOverride
                    : evaluateStrategy(type, bars);
            BacktestAuditResult audit = backtestStrategyOnBars(type, bars);
            pairs.add(new AssetAuditPair(type, live, audit));
        }

        StrategyType bestType = pairs.stream()
                .max(Comparator
                        .comparingInt((AssetAuditPair p) -> p.audit().reliabilityScore())
                        .thenComparingDouble(p -> p.audit().winRatePct())
                        .thenComparingDouble(p -> p.audit().avgSignalReturnPct()))
                .map(AssetAuditPair::type)
                .orElse(StrategyType.PORTFOLIO_ADVISOR);

        List<AssetStrategyVoteDto> votes = new ArrayList<>();
        for (AssetAuditPair pair : pairs) {
            StrategyMetadata meta = metadataFor(pair.type());
            votes.add(AssetStrategyVoteDto.builder()
                    .strategyCode(meta.code())
                    .strategyName(meta.name())
                    .signal(pair.live().signal())
                    .actionCode(pair.live().actionCode())
                    .actionLabel(pair.live().actionLabel())
                    .score(pair.live().score())
                    .historicalWinRatePct(round(pair.audit().winRatePct(), 1))
                    .totalHistoricalSignals(pair.audit().totalSignals())
                    .winningHistoricalSignals(pair.audit().wins())
                    .avgSignalReturnPct(round(pair.audit().avgSignalReturnPct(), 2))
                    .profitFactor(round(pair.audit().profitFactor(), 2))
                    .bestForAsset(pair.type() == bestType)
                    .rationale(pair.live().rationale())
                    .keyMetrics(pair.live().keyMetrics())
                    .build());
        }

        votes.sort(Comparator
                .comparing((AssetStrategyVoteDto v) -> !v.isBestForAsset())
                .thenComparing(v -> v.getHistoricalWinRatePct() != null ? -v.getHistoricalWinRatePct().doubleValue() : 0.0));
        return votes;
    }

    /**
     * Aggregates historical signal audits across ALL held portfolio assets to build the global
     * Strategy Leaderboard and elect the #1 Recommended Strategy!
     */
    public List<StrategyBenchmarkDto> buildPortfolioLeaderboard(
            Map<String, List<OhlcBar>> barsBySymbol,
            Map<String, List<AssetStrategyVoteDto>> liveVotesBySymbol
    ) {
        List<StrategyBenchmarkDto> board = new ArrayList<>();

        for (StrategyType type : SUITE_STRATEGIES) {
            StrategyMetadata meta = metadataFor(type);
            int totalSignals = 0;
            int totalWins = 0;
            int totalLosses = 0;
            double weightedReturnSum = 0.0;
            double cumReturnSum = 0.0;
            double maxDd = 0.0;
            double grossGainSum = 0.0;
            double grossLossSum = 0.0;
            int assetsAudited = 0;

            for (List<OhlcBar> bars : barsBySymbol.values()) {
                BacktestAuditResult a = backtestStrategyOnBars(type, bars);
                if (a.totalSignals() > 0) {
                    totalSignals += a.totalSignals();
                    totalWins += a.wins();
                    totalLosses += a.losses();
                    weightedReturnSum += a.avgSignalReturnPct() * a.totalSignals();
                    cumReturnSum += a.cumulativeReturnPct();
                    maxDd = Math.max(maxDd, a.maxDrawdownPct());
                    if (a.avgSignalReturnPct() > 0) {
                        grossGainSum += a.profitFactor() * a.totalSignals();
                        grossLossSum += a.totalSignals();
                    } else {
                        grossGainSum += a.profitFactor() * a.totalSignals();
                        grossLossSum += a.totalSignals();
                    }
                    assetsAudited++;
                }
            }

            int buyNow = 0, holdNow = 0, sellNow = 0;
            for (List<AssetStrategyVoteDto> votes : liveVotesBySymbol.values()) {
                for (AssetStrategyVoteDto v : votes) {
                    if (meta.code().equals(v.getStrategyCode())) {
                        if (v.getSignal() == SignalType.BUY) buyNow++;
                        else if (v.getSignal() == SignalType.SELL) sellNow++;
                        else holdNow++;
                    }
                }
            }

            double winRate = totalSignals > 0 ? (totalWins * 100.0) / totalSignals : 0.0;
            double avgRet = totalSignals > 0 ? weightedReturnSum / totalSignals : 0.0;
            double profitFactor = grossLossSum > 0 ? (grossGainSum / grossLossSum) : 1.0;
            double avgCumRet = assetsAudited > 0 ? (cumReturnSum / assetsAudited) : 0.0;
            int reliability = computeReliabilityScore(winRate, profitFactor, avgRet, totalSignals);

            board.add(StrategyBenchmarkDto.builder()
                    .strategyCode(meta.code())
                    .strategyName(meta.name())
                    .category(meta.category())
                    .description(meta.description())
                    .keyIndicators(meta.keyIndicators())
                    .recommended(false)
                    .rank(0)
                    .winRatePct(round(winRate, 1))
                    .totalActionableSignals(totalSignals)
                    .winningSignals(totalWins)
                    .losingSignals(totalLosses)
                    .avgSignalReturnPct(round(avgRet, 2))
                    .profitFactor(round(profitFactor, 2))
                    .cumulativeReturnPct(round(avgCumRet, 2))
                    .maxDrawdownPct(round(maxDd, 2))
                    .reliabilityScore(reliability)
                    .currentBuyCount(buyNow)
                    .currentHoldCount(holdNow)
                    .currentSellCount(sellNow)
                    .build());
        }

        // Rank descending by empirical reliability score, then Win Rate %, then Avg Return %
        board.sort(Comparator
                .comparingInt((StrategyBenchmarkDto b) -> -b.getReliabilityScore())
                .thenComparingDouble(b -> -b.getWinRatePct().doubleValue())
                .thenComparingDouble(b -> -b.getAvgSignalReturnPct().doubleValue()));

        for (int i = 0; i < board.size(); i++) {
            StrategyBenchmarkDto item = board.get(i);
            item.setRank(i + 1);
            if (i == 0) {
                item.setRecommended(true);
                StrategyBenchmarkDto runnerUp = board.size() > 1 ? board.get(1) : null;
                if (item.getTotalActionableSignals() > 0) {
                    String vsText = runnerUp != null && runnerUp.getTotalActionableSignals() > 0
                            ? String.format(Locale.US, " devant %s (%.1f%%)", runnerUp.getStrategyName(), runnerUp.getWinRatePct().doubleValue())
                            : "";
                    item.setRecommendationReason(String.format(Locale.US,
                            "N°1 sur votre portefeuille avec %.1f%% de signaux gagnants (%d/%d), un Profit Factor de %.2fx et un gain moyen de %+.2f%%/signal%s.",
                            item.getWinRatePct().doubleValue(), item.getWinningSignals(), item.getTotalActionableSignals(),
                            item.getProfitFactor().doubleValue(), item.getAvgSignalReturnPct().doubleValue(), vsText));
                } else {
                    item.setRecommendationReason(
                            "Stratégie la plus complète par défaut : ajoutez ou conservez des actifs avec historique journalier pour affiner le classement empirique.");
                }
            } else {
                item.setRecommendationReason(item.getTotalActionableSignals() > 0
                        ? String.format(Locale.US, "Classée #%d · %.1f%% de succès (%d/%d signaux), Profit Factor %.2fx.",
                                i + 1, item.getWinRatePct().doubleValue(), item.getWinningSignals(),
                                item.getTotalActionableSignals(), item.getProfitFactor().doubleValue())
                        : "Aucun signal déclenché sur la fenêtre historique récente (filtre très sélectif).");
            }
        }

        return board;
    }

    static int computeReliabilityScore(double winRatePct, double profitFactor, double avgRetPct, int totalSignals) {
        if (totalSignals <= 0) return 20;
        double winPart = Math.max(0.0, Math.min(45.0, winRatePct * 0.45));
        double pfPart = Math.max(0.0, Math.min(25.0, (Math.min(profitFactor, 3.5) / 3.5) * 25.0));
        double expPart = clampVal(10.0 + avgRetPct * 3.0, 0.0, 20.0);
        double samplePart = Math.min(10.0, (totalSignals / 8.0) * 10.0);
        return clampInt((int) Math.round(winPart + pfPart + expPart + samplePart), 1, 100);
    }

    // =========================================================================
    // 3. Indicator Mathematics (Wilder ADX/DI, StdDev, Stochastic %K, ROC, Vol)
    // =========================================================================

    static AdxResult computeWilderAdx(List<OhlcBar> bars, int period) {
        int n = bars.size();
        if (n < period + 2) {
            return new AdxResult(18.0, 20.0, 20.0);
        }
        double[] tr = new double[n];
        double[] plusDm = new double[n];
        double[] minusDm = new double[n];
        for (int i = 1; i < n; i++) {
            OhlcBar cur = bars.get(i);
            OhlcBar prev = bars.get(i - 1);
            double upMove = cur.high() - prev.high();
            double downMove = prev.low() - cur.low();
            plusDm[i] = (upMove > downMove && upMove > 0) ? upMove : 0.0;
            minusDm[i] = (downMove > upMove && downMove > 0) ? downMove : 0.0;
            tr[i] = Math.max(cur.high() - cur.low(),
                    Math.max(Math.abs(cur.high() - prev.close()), Math.abs(cur.low() - prev.close())));
        }

        double smTr = 0, smPlus = 0, smMinus = 0;
        for (int i = 1; i <= period; i++) {
            smTr += tr[i];
            smPlus += plusDm[i];
            smMinus += minusDm[i];
        }

        double adx = 20.0;
        double lastPlusDi = 20.0;
        double lastMinusDi = 20.0;
        List<Double> dxSeries = new ArrayList<>();

        for (int i = period; i < n; i++) {
            if (i > period) {
                smTr = smTr - (smTr / period) + tr[i];
                smPlus = smPlus - (smPlus / period) + plusDm[i];
                smMinus = smMinus - (smMinus / period) + minusDm[i];
            }
            if (smTr > 1e-12) {
                lastPlusDi = (smPlus / smTr) * 100.0;
                lastMinusDi = (smMinus / smTr) * 100.0;
                double sumDi = lastPlusDi + lastMinusDi;
                double dx = sumDi > 1e-12 ? (Math.abs(lastPlusDi - lastMinusDi) / sumDi) * 100.0 : 0.0;
                dxSeries.add(dx);
            }
        }

        if (!dxSeries.isEmpty()) {
            int initLen = Math.min(period, dxSeries.size());
            double sum = 0.0;
            for (int i = 0; i < initLen; i++) sum += dxSeries.get(i);
            adx = sum / initLen;
            for (int i = initLen; i < dxSeries.size(); i++) {
                adx = ((adx * (period - 1)) + dxSeries.get(i)) / period;
            }
        }
        return new AdxResult(adx, lastPlusDi, lastMinusDi);
    }

    static double computeStochasticK(List<OhlcBar> bars, int period) {
        int n = bars.size();
        int p = Math.min(period, n);
        double hi = Double.NEGATIVE_INFINITY;
        double lo = Double.POSITIVE_INFINITY;
        for (int i = n - p; i < n; i++) {
            hi = Math.max(hi, bars.get(i).high());
            lo = Math.min(lo, bars.get(i).low());
        }
        double range = hi - lo;
        if (range < 1e-9) return 50.0;
        return clampVal(((bars.get(n - 1).close() - lo) / range) * 100.0, 0.0, 100.0);
    }

    static double computeRoc(List<OhlcBar> bars, int lookback) {
        int n = bars.size();
        if (n <= lookback || lookback <= 0) return 0.0;
        double prev = bars.get(n - 1 - lookback).close();
        double cur = bars.get(n - 1).close();
        return prev > 1e-9 ? ((cur - prev) / prev) * 100.0 : 0.0;
    }

    static double computeStdDev(double[] closes, int period, double mean) {
        int n = closes.length;
        int p = Math.min(period, n);
        double sq = 0.0;
        for (int i = n - p; i < n; i++) {
            double d = closes[i] - mean;
            sq += d * d;
        }
        return Math.sqrt(sq / p);
    }

    static double computeAnnualizedVolPct(double[] closes, int window) {
        int n = closes.length;
        int w = Math.min(window, n - 1);
        if (w < 3) return 18.0;
        double[] rets = new double[w];
        double mean = 0.0;
        for (int i = 0; i < w; i++) {
            double p0 = closes[n - 1 - w + i];
            double p1 = closes[n - w + i];
            rets[i] = (p0 > 0 && p1 > 0) ? Math.log(p1 / p0) : 0.0;
            mean += rets[i];
        }
        mean /= w;
        double var = 0.0;
        for (double r : rets) {
            double d = r - mean;
            var += d * d;
        }
        return Math.sqrt(var / Math.max(1, w - 1)) * Math.sqrt(252.0) * 100.0;
    }

    private double[] toCloses(List<OhlcBar> bars) {
        double[] c = new double[bars.size()];
        for (int i = 0; i < bars.size(); i++) c[i] = bars.get(i).close();
        return c;
    }

    private BigDecimal round(double v, int scale) {
        if (Double.isNaN(v) || Double.isInfinite(v)) return BigDecimal.ZERO.setScale(scale, RoundingMode.HALF_UP);
        return BigDecimal.valueOf(v).setScale(scale, RoundingMode.HALF_UP);
    }

    private static double clampVal(double v, double min, double max) {
        return Math.max(min, Math.min(max, v));
    }

    private static int clampInt(int v, int min, int max) {
        return Math.max(min, Math.min(max, v));
    }

    public record StrategyMetadata(String code, String name, String category, String description, String keyIndicators) {}
    public record StrategySignalResult(
            StrategyType strategyType,
            SignalType signal,
            String actionCode,
            String actionLabel,
            int score,
            String rationale,
            String keyMetrics,
            Map<String, Object> indicators
    ) {}
    public record BacktestAuditResult(
            StrategyType strategyType,
            int totalSignals,
            int wins,
            int losses,
            double winRatePct,
            double avgSignalReturnPct,
            double profitFactor,
            double cumulativeReturnPct,
            double maxDrawdownPct,
            int reliabilityScore
    ) {
        static BacktestAuditResult empty(StrategyType type) {
            return new BacktestAuditResult(type, 0, 0, 0, 0.0, 0.0, 1.0, 0.0, 0.0, 20);
        }
    }
    public record AdxResult(double adx, double plusDi, double minusDi) {}
    private record AssetAuditPair(StrategyType type, StrategySignalResult live, BacktestAuditResult audit) {}
}
