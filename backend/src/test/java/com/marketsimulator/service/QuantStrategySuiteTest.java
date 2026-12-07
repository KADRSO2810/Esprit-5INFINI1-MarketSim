package com.marketsimulator.service;

import com.marketsimulator.domain.SignalType;
import com.marketsimulator.domain.StrategyType;
import com.marketsimulator.dto.PortfolioStrategyAdviceDto.AssetStrategyVoteDto;
import com.marketsimulator.dto.PortfolioStrategyAdviceDto.StrategyBenchmarkDto;
import com.marketsimulator.service.PortfolioStrategyAdvisorService.OhlcBar;
import com.marketsimulator.service.QuantStrategySuiteService.StrategySignalResult;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class QuantStrategySuiteTest {

    private final QuantStrategySuiteService suite = new QuantStrategySuiteService();

    private List<OhlcBar> buildBarsFromCloses(double[] closes) {
        List<OhlcBar> bars = new ArrayList<>(closes.length);
        for (int i = 0; i < closes.length; i++) {
            double c = closes[i];
            double o = i == 0 ? c : closes[i - 1];
            double h = Math.max(o, c) * 1.007;
            double l = Math.min(o, c) * 0.993;
            bars.add(new OhlcBar(o, h, l, c));
        }
        return bars;
    }

    @Test
    void trendMacdAdx_detectsStrongUptrendAndBearishBreakdown() {
        double[] up = new double[70];
        for (int i = 0; i < 70; i++) up[i] = 150.0 + i * 1.35;
        StrategySignalResult bull = suite.evaluateStrategy(StrategyType.TREND_MACD_ADX, buildBarsFromCloses(up));

        assertThat(bull.signal()).isEqualTo(SignalType.BUY);
        assertThat(bull.score()).isGreaterThanOrEqualTo(38);
        assertThat(((Number) bull.indicators().get("adx14")).doubleValue()).isGreaterThanOrEqualTo(20.0);

        double[] down = new double[70];
        for (int i = 0; i < 70; i++) down[i] = 260.0 - i * 1.45;
        StrategySignalResult bear = suite.evaluateStrategy(StrategyType.TREND_MACD_ADX, buildBarsFromCloses(down));

        assertThat(bear.signal()).isEqualTo(SignalType.SELL);
        assertThat(bear.score()).isLessThanOrEqualTo(-38);
    }

    @Test
    void bollingerMeanReversion_buysOversoldDipAndSellsOverboughtSpike() {
        // Stable mean around 200 then sudden -12% statistical dip -> Z-Score << -1.5 & RSI < 30
        double[] dip = new double[40];
        for (int i = 0; i < 36; i++) dip[i] = 200.0 + Math.sin(i) * 1.5;
        dip[36] = 195.0; dip[37] = 190.0; dip[38] = 185.0; dip[39] = 180.0;
        StrategySignalResult buyRes = suite.evaluateStrategy(StrategyType.BOLLINGER_MEAN_REVERSION, buildBarsFromCloses(dip));
        assertThat(buyRes.signal()).isEqualTo(SignalType.BUY);
        assertThat(((Number) buyRes.indicators().get("zScore20")).doubleValue()).isLessThan(-1.25);

        // Stable mean around 200 then sudden +12% statistical spike -> Z-Score >> +1.5 & RSI > 70
        double[] spike = new double[40];
        for (int i = 0; i < 36; i++) spike[i] = 200.0 + Math.sin(i) * 1.5;
        spike[36] = 206.0; spike[37] = 212.0; spike[38] = 218.0; spike[39] = 224.0;
        StrategySignalResult sellRes = suite.evaluateStrategy(StrategyType.BOLLINGER_MEAN_REVERSION, buildBarsFromCloses(spike));
        assertThat(sellRes.signal()).isEqualTo(SignalType.SELL);
        assertThat(((Number) sellRes.indicators().get("zScore20")).doubleValue()).isGreaterThan(1.25);
    }

    @Test
    void donchianTurtleBreakout_triggersOn20DayHighBreakAnd10DayLowExit() {
        double[] breakout = new double[45];
        for (int i = 0; i < 42; i++) breakout[i] = 220.0 + Math.sin(i * 0.5) * 4.0;
        breakout[42] = 226.0; breakout[43] = 230.0; breakout[44] = 236.0; // Clear breakout above 20d high
        StrategySignalResult buyRes = suite.evaluateStrategy(StrategyType.DONCHIAN_TURTLE_BREAKOUT, buildBarsFromCloses(breakout));
        assertThat(buyRes.signal()).isEqualTo(SignalType.BUY);

        double[] breakdown = new double[45];
        for (int i = 0; i < 42; i++) breakdown[i] = 220.0 + Math.sin(i * 0.5) * 4.0;
        breakdown[42] = 214.0; breakdown[43] = 210.0; breakdown[44] = 205.0; // Clear breakdown below 10d low
        StrategySignalResult sellRes = suite.evaluateStrategy(StrategyType.DONCHIAN_TURTLE_BREAKOUT, buildBarsFromCloses(breakdown));
        assertThat(sellRes.signal()).isEqualTo(SignalType.SELL);
    }

    @Test
    void dualMomentumQuality_rewardsPositiveMomentumAndExitsDeepDrawdown() {
        double[] steadyUp = new double[75];
        for (int i = 0; i < 75; i++) steadyUp[i] = 180.0 * Math.pow(1.0035, i);
        StrategySignalResult buyRes = suite.evaluateStrategy(StrategyType.DUAL_MOMENTUM_QUALITY, buildBarsFromCloses(steadyUp));
        assertThat(buyRes.signal()).isEqualTo(SignalType.BUY);
        assertThat(((Number) buyRes.indicators().get("roc21Pct")).doubleValue()).isGreaterThan(1.2);

        // Peak at 250 followed by -14% drawdown
        double[] crash = new double[75];
        for (int i = 0; i < 55; i++) crash[i] = 200.0 + i * 0.9;
        for (int i = 55; i < 75; i++) crash[i] = 249.0 - (i - 54) * 1.8;
        StrategySignalResult sellRes = suite.evaluateStrategy(StrategyType.DUAL_MOMENTUM_QUALITY, buildBarsFromCloses(crash));
        assertThat(sellRes.signal()).isEqualTo(SignalType.SELL);
        assertThat(((Number) sellRes.indicators().get("drawdownFromPeak60Pct")).doubleValue()).isLessThan(-9.0);
    }

    @Test
    void walkForwardLeaderboard_ranksAll5StrategiesAndElectsSingleRecommendedWinner() {
        // Multi-regime realistic series for AAPL (oscillating swing) and GLD (trending)
        double[] aaplCloses = new double[110];
        double[] gldCloses = new double[110];
        for (int i = 0; i < 110; i++) {
            aaplCloses[i] = 210.0 + 18.0 * Math.sin(i * 0.24) + i * 0.12;
            gldCloses[i] = 230.0 + i * 0.55 + 5.0 * Math.sin(i * 0.18);
        }

        List<OhlcBar> aaplBars = buildBarsFromCloses(aaplCloses);
        List<OhlcBar> gldBars = buildBarsFromCloses(gldCloses);

        Map<String, List<OhlcBar>> barsBySym = new LinkedHashMap<>();
        barsBySym.put("AAPL", aaplBars);
        barsBySym.put("GLD", gldBars);

        Map<String, List<AssetStrategyVoteDto>> votesBySym = new LinkedHashMap<>();
        votesBySym.put("AAPL", suite.compareAllStrategiesForAsset(aaplBars, null));
        votesBySym.put("GLD", suite.compareAllStrategiesForAsset(gldBars, null));

        List<StrategyBenchmarkDto> board = suite.buildPortfolioLeaderboard(barsBySym, votesBySym);

        assertThat(board).hasSize(5);
        assertThat(board.get(0).isRecommended()).isTrue();
        assertThat(board.get(0).getRank()).isEqualTo(1);
        assertThat(board.get(0).getTotalActionableSignals()).isGreaterThan(0);
        assertThat(board.get(0).getWinRatePct().doubleValue()).isBetween(0.0, 100.0);
        assertThat(board.get(0).getRecommendationReason()).contains("N°1 sur votre portefeuille");

        // Strictly one recommended champion and monotonic reliability ranking
        long recCount = board.stream().filter(StrategyBenchmarkDto::isRecommended).count();
        assertThat(recCount).isEqualTo(1);
        assertThat(board.get(0).getReliabilityScore()).isGreaterThanOrEqualTo(board.get(1).getReliabilityScore());

        // Per-asset comparison must also mark exactly 1 best strategy per asset
        assertThat(votesBySym.get("AAPL")).hasSize(5);
        assertThat(votesBySym.get("AAPL").stream().filter(AssetStrategyVoteDto::isBestForAsset).count()).isEqualTo(1);
        assertThat(votesBySym.get("GLD").stream().filter(AssetStrategyVoteDto::isBestForAsset).count()).isEqualTo(1);
    }
}
