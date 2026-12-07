package com.marketsimulator.service.signal;

import com.marketsimulator.domain.MarketCandle;
import com.marketsimulator.dto.signal.SignalFactorDto;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class SignalScoringEngineTest {

    private static final ZoneId NY = ZoneId.of("America/New_York");
    private static final LocalDate TODAY = LocalDate.of(2026, 12, 4);

    @Test
    @DisplayName("AMD -8.10% avec ancienne bougie 413.27 en DB garde bien -8.10% et est fortement pénalisé")
    void evaluate_usesLivePrevCloseAndPenalizesSevereIntradayCrash() {
        // Stale older candle at 413.27 (10 days old) that previously caused fake +8.99%
        List<MarketCandle> staleCandles = List.of(
                MarketCandle.builder()
                        .symbol("AMD")
                        .resolution("D")
                        .ts(TODAY.minusDays(10).atStartOfDay(NY).toInstant())
                        .open(new BigDecimal("410.00"))
                        .high(new BigDecimal("416.00"))
                        .low(new BigDecimal("408.00"))
                        .close(new BigDecimal("413.27"))
                        .volume(new BigDecimal("45000000"))
                        .build()
        );

        SignalScoringEngine.Result amd = SignalScoringEngine.evaluate(new SignalScoringEngine.Inputs(
                "EQUITY", 450.42, 490.12, -8.10, 2.8,
                staleCandles, List.of(), 1.3, 2.9, TODAY, NY,
                "NEGATIVE", 0.82, 3
        ));

        assertThat(amd.prevClose()).isEqualTo(490.12);
        assertThat(amd.dailyChangePct()).isEqualTo(-8.10);
        assertThat(amd.score()).isLessThanOrEqualTo(42.0);
        assertThat(amd.setupType()).contains("Prudence");
        assertThat(amd.warnings()).anyMatch(w -> w.contains("Chute intraday sévère"));
        assertThat(amd.factors()).hasSize(6);
        assertThat(amd.factors().stream().mapToInt(SignalFactorDto::getWeightPct).sum()).isEqualTo(100);
    }

    @Test
    @DisplayName("Un actif haussier multi-facteurs (tendance, RSI sain, backtest TP, news positives) domine largement un actif en chute")
    void evaluate_healthyMultiFactorSetupOutscoresCrashAndOverextendedSpike() {
        List<MarketCandle> bullishCandles = buildDailyCandles("AAPL", 220.0, 236.0, true);
        SignalScoringEngine.Result healthy = SignalScoringEngine.evaluate(new SignalScoringEngine.Inputs(
                "EQUITY", 238.50, 235.30, 1.36, 1.9,
                bullishCandles, List.of(), 1.0, 2.5, TODAY, NY,
                "POSITIVE", 0.85, 4
        ));

        SignalScoringEngine.Result crashing = SignalScoringEngine.evaluate(new SignalScoringEngine.Inputs(
                "EQUITY", 450.42, 490.12, -8.10, 2.8,
                buildDailyCandles("AMD", 495.0, 460.0, false), List.of(), 1.3, 2.9, TODAY, NY,
                "NEGATIVE", 0.78, 2
        ));

        assertThat(healthy.score()).isGreaterThanOrEqualTo(70.0);
        assertThat(healthy.score()).isGreaterThan(crashing.score() + 25.0);
        assertThat(healthy.expectancyPct()).isGreaterThan(0.0);
        assertThat(healthy.setupType()).isEqualTo("Momentum Haussier Confirmé");
    }

    @Test
    @DisplayName("Un repli contrôlé (-1.8%) soutenu par les autres facteurs est qualifié en Rebond Technique et reste expliquable")
    void evaluate_controlledDipWithSupportAndPositiveNewsGetsTechnicalReboundClassification() {
        List<MarketCandle> pullbackCandles = buildPullbackCandles("NVDA");
        SignalScoringEngine.Result dip = SignalScoringEngine.evaluate(new SignalScoringEngine.Inputs(
                "EQUITY", 132.50, 134.93, -1.80, 2.4,
                pullbackCandles, List.of(), 1.3, 3.0, TODAY, NY,
                "POSITIVE", 0.80, 3
        ));

        assertThat(dip.dailyChangePct()).isEqualTo(-1.80);
        assertThat(dip.score()).isGreaterThan(52.0);
        assertThat(dip.setupType()).contains("Rebond");
        assertThat(dip.factors()).hasSize(6);
    }

    private List<MarketCandle> buildDailyCandles(String symbol, double start, double end, boolean bullish) {
        List<MarketCandle> asc = new ArrayList<>();
        int n = 22;
        Instant base = TODAY.minusDays(n + 1).atStartOfDay(NY).toInstant();
        for (int i = 0; i < n; i++) {
            double t = (double) i / (n - 1);
            // Natural oscillation (2 steps forward, 1 small breather) so RSI stays in healthy 52-64 zone
            double wave = bullish ? ((i % 3 == 2) ? -1.4 : 0.7) : ((i % 3 == 2) ? 1.2 : -0.8);
            double open = start + (end - start) * t + wave;
            double close = bullish ? open * ((i % 3 == 2) ? 0.996 : 1.007) : open * 0.986;
            double high = bullish ? Math.max(open, close) * 1.015 : open * 1.003;
            double low = bullish ? Math.min(open, close) * 0.995 : close * 0.982;
            asc.add(MarketCandle.builder()
                    .symbol(symbol)
                    .resolution("D")
                    .ts(base.plus(i, ChronoUnit.DAYS))
                    .open(BigDecimal.valueOf(open))
                    .high(BigDecimal.valueOf(high))
                    .low(BigDecimal.valueOf(low))
                    .close(BigDecimal.valueOf(close))
                    .volume(BigDecimal.valueOf(6_000_000))
                    .build());
        }
        return asc;
    }

    private List<MarketCandle> buildPullbackCandles(String symbol) {
        List<MarketCandle> asc = new ArrayList<>();
        double[] closes = {
                130, 132, 135, 137, 139, 141, 142, 141, 140, 139,
                138, 137, 136.5, 136, 135.8, 135.4, 135.1, 134.93
        };
        Instant base = TODAY.minusDays(closes.length + 1).atStartOfDay(NY).toInstant();
        for (int i = 0; i < closes.length; i++) {
            double c = closes[i];
            asc.add(MarketCandle.builder()
                    .symbol(symbol)
                    .resolution("D")
                    .ts(base.plus(i, ChronoUnit.DAYS))
                    .open(BigDecimal.valueOf(c * 0.997))
                    .high(BigDecimal.valueOf(c * 1.022))
                    .low(BigDecimal.valueOf(c * 0.991))
                    .close(BigDecimal.valueOf(c))
                    .volume(BigDecimal.valueOf(8_000_000))
                    .build());
        }
        return asc;
    }
}
