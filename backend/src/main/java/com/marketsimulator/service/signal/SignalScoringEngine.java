package com.marketsimulator.service.signal;

import com.marketsimulator.domain.MarketCandle;
import com.marketsimulator.dto.signal.SignalFactorDto;

import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Multi-factor quantitative scoring engine for intraday directional BUY setups.
 * Combines 6 orthogonal predictive factors instead of relying on raw performance alone:
 *  1) Intraday variation & momentum health (20%) — strictly uses real live prevClose/changePct
 *  2) Multi-session trend structure EMA9 / SMA20 (22%)
 *  3) Technical oscillator regime RSI(14) (16%)
 *  4) Empirical historical Take-Profit hit-rate before Stop-Loss (20%)
 *  5) Volatility feasibility (ATR vs TP1 distance) & Risk/Reward (12%)
 *  6) Volume participation & News/FinBERT sentiment alignment (10%)
 */
public final class SignalScoringEngine {

    private static final double DEFAULT_RR = 1.60;

    private SignalScoringEngine() {}

    public record Inputs(
            String assetClass,
            double livePrice,
            Double feedPrevClose,
            Double feedChangePct,
            double fallbackRangePct,
            List<MarketCandle> dailyCandlesAsc,
            List<Double> sparklineCloses,
            double minTpPct,
            double maxTpPct,
            LocalDate today,
            ZoneId candleZone,
            String newsSentimentLabel, // POSITIVE, NEGATIVE, NEUTRAL or null
            double newsSentimentScore, // 0..1
            int newsCount
    ) {
        public Inputs(
                String assetClass,
                double livePrice,
                Double feedPrevClose,
                Double feedChangePct,
                double fallbackRangePct,
                List<MarketCandle> dailyCandlesAsc,
                List<Double> sparklineCloses,
                double minTpPct,
                double maxTpPct,
                LocalDate today,
                ZoneId candleZone
        ) {
            this(assetClass, livePrice, feedPrevClose, feedChangePct, fallbackRangePct,
                    dailyCandlesAsc, sparklineCloses, minTpPct, maxTpPct, today, candleZone,
                    null, 0.5, 0);
        }
    }

    public record Result(
            double prevClose,
            double dailyChangePct,
            double targetTpPct,
            double targetSlPct,
            double atrPct,
            double rsi,
            boolean rsiEstimated,
            double empiricalHitRatePct,
            int sampleCount,
            double expectancyPct,
            double score,
            String setupType,
            String pattern,
            List<SignalFactorDto> factors,
            List<String> warnings
    ) {}

    public static Result evaluate(Inputs in) {
        double live = Math.max(0.0001, in.livePrice());
        List<MarketCandle> candles = in.dailyCandlesAsc() != null ? in.dailyCandlesAsc() : List.of();
        List<Double> spark = in.sparklineCloses() != null ? in.sparklineCloses() : List.of();
        String cls = in.assetClass() != null ? in.assetClass().toUpperCase(Locale.ROOT) : "EQUITY";

        // ── 1. Exact previousClose & dailyChangePct (NEVER invert sign or use stale 2-week-old close!) ──
        PrevCloseResolution ref = resolvePrevCloseAndChange(live, in.feedPrevClose(), in.feedChangePct(), candles, spark, in.today(), in.candleZone());
        double prevClose = ref.prevClose();
        double dailyChangePct = round2(ref.dailyChangePct());

        // ── 2. Build close series (historical closes strictly < today + current live price) ──
        List<Double> closes = buildCloseSeries(candles, spark, live, in.today(), in.candleZone());

        // ── 3. Volatility (ATR%) & realistic intraday TP / SL calibration ──
        double atrPct = computeAtrPct(candles, live, in.fallbackRangePct(), dailyChangePct, cls);
        double targetTpPct = round2(clamp(atrPct * 0.66, in.minTpPct(), in.maxTpPct()));
        double targetSlPct = round2(Math.max(in.minTpPct() * 0.55, targetTpPct / DEFAULT_RR));

        // ── 4. Technical indicators: EMA9, SMA20, RSI(14), Volume ratio ──
        double ema9 = computeEma(closes, 9);
        double sma20 = computeSma(closes, 20);
        boolean rsiEstimated = closes.size() < 10;
        double rsi = round1(rsiEstimated ? estimateRsiFromMove(dailyChangePct, cls) : computeRsi14(closes));
        double volumeRatio = computeVolumeRatio(candles);

        // ── 5. Empirical intraday TP-before-SL hit-rate on real historical daily candles ──
        BacktestStats bt = computeEmpiricalTpHitRate(candles, targetTpPct, targetSlPct);
        double empiricalHitRatePct = round1(bt.hitRatePct());
        int sampleCount = bt.sampleCount();

        // ── 6. Multi-factor scoring (6 pillars, weights sum = 100%) ──
        List<SignalFactorDto> factors = new ArrayList<>(6);
        List<String> warnings = new ArrayList<>();

        // Pillar 1: Intraday variation & price regime (20%)
        FactorEval fIntraday = scoreIntradayMove(dailyChangePct, cls, rsi, live > sma20, warnings);
        factors.add(fIntraday.toDto("INTRADAY", "Dynamique Intraday (Performance du jour)", 20));

        // Pillar 2: Multi-session trend structure EMA9 / SMA20 (22%)
        FactorEval fTrend = scoreTrendStructure(live, ema9, sma20, closes.size(), dailyChangePct, warnings);
        factors.add(fTrend.toDto("TREND", "Structure de Tendance (EMA9 / SMA20)", 22));

        // Pillar 3: Technical oscillator RSI(14) (16%)
        FactorEval fRsi = scoreRsiRegime(rsi, rsiEstimated, dailyChangePct, warnings);
        factors.add(fRsi.toDto("RSI", "Zone Technique RSI(14)", 16));

        // Pillar 4: Empirical historical TP hit-rate (20%)
        FactorEval fBacktest = scoreEmpiricalBacktest(empiricalHitRatePct, sampleCount, targetTpPct, targetSlPct, warnings);
        factors.add(fBacktest.toDto("TP_BACKTEST", "Historique d'Atteinte TP (Backtest)", 20));

        // Pillar 5: Volatility feasibility & R:R (12%)
        FactorEval fVol = scoreVolatilityFeasibility(atrPct, targetTpPct, targetSlPct, dailyChangePct, warnings);
        factors.add(fVol.toDto("VOLATILITY_RR", "Accessibilité TP Intraday (ATR & R:R)", 12));

        // Pillar 6: Volume participation & News/FinBERT sentiment (10%)
        FactorEval fNewsFlow = scoreNewsAndVolume(volumeRatio, in.newsSentimentLabel(), in.newsSentimentScore(), in.newsCount(), warnings);
        factors.add(fNewsFlow.toDto("NEWS_FLOW", "Flux Volume & Sentiment News IA", 10));

        double weighted = 0.0;
        for (SignalFactorDto f : factors) {
            weighted += f.getScore() * (f.getWeightPct() / 100.0);
        }

        // Severe downside shock guard: a plunging asset (-5%/-8%) cannot be ranked #1 momentum BUY
        double crashThreshold = "CRYPTO".equals(cls) ? -6.5 : ("FOREX".equals(cls) || "BOND".equals(cls) ? -2.2 : -4.5);
        double hardCrashThreshold = "CRYPTO".equals(cls) ? -9.0 : ("FOREX".equals(cls) || "BOND".equals(cls) ? -3.2 : -6.0);
        if (dailyChangePct <= hardCrashThreshold) {
            weighted = Math.min(weighted - 18.0, 44.0);
        } else if (dailyChangePct <= crashThreshold) {
            weighted = Math.min(weighted - 10.0, 54.0);
        }

        // Also dampen if counter-trend AND negative intraday without oversold support
        if (live < sma20 && dailyChangePct < -1.5 && rsi > 38.0) {
            weighted -= 6.0;
        }

        // Calibrate realistic TP probability in [28%, 84%] (never fake 96%/100%!)
        double calibratedProb = round1(clamp(weighted * 0.90 + 4.0, 28.0, 84.0));
        if (dailyChangePct <= hardCrashThreshold) {
            calibratedProb = Math.min(calibratedProb, 42.0);
        }

        double p = calibratedProb / 100.0;
        double expectancyPct = round2((p * targetTpPct) - ((1.0 - p) * targetSlPct));

        String setupType = classifySetupType(dailyChangePct, live, ema9, sma20, rsi, crashThreshold);
        String pattern = buildPatternLabel(setupType, rsi, dailyChangePct, live >= sma20);

        return new Result(
                prevClose,
                dailyChangePct,
                targetTpPct,
                targetSlPct,
                round2(atrPct),
                rsi,
                rsiEstimated,
                empiricalHitRatePct,
                sampleCount,
                expectancyPct,
                calibratedProb,
                setupType,
                pattern,
                factors,
                warnings
        );
    }

    private static PrevCloseResolution resolvePrevCloseAndChange(
            double live,
            Double feedPrevClose,
            Double feedChangePct,
            List<MarketCandle> candles,
            List<Double> spark,
            LocalDate today,
            ZoneId zone
    ) {
        // 1. Live feed gave previousClose directly -> highest fidelity (matches Terminal Live 100%)
        if (feedPrevClose != null && feedPrevClose > 0) {
            double chg = feedChangePct != null
                    ? feedChangePct
                    : ((live - feedPrevClose) / feedPrevClose) * 100.0;
            return new PrevCloseResolution(feedPrevClose, chg);
        }

        // 2. Live feed gave exact 24h change % -> reconstruct prevClose preserving sign!
        if (feedChangePct != null && Math.abs(feedChangePct) < 95.0) {
            double denom = 1.0 + (feedChangePct / 100.0);
            double reconstructedPrev = denom > 0.05 ? live / denom : live;
            return new PrevCloseResolution(reconstructedPrev, feedChangePct);
        }

        // 3. Fallback to most recent daily candle STRICTLY before today and recent (<= 7 days)
        if (candles != null && !candles.isEmpty()) {
            MarketCandle bestPrev = null;
            for (int i = candles.size() - 1; i >= 0; i--) {
                MarketCandle c = candles.get(i);
                if (c.getClose() == null || c.getClose().doubleValue() <= 0 || c.getTs() == null) continue;
                LocalDate cDate = c.getTs().atZone(zone != null ? zone : ZoneId.of("UTC")).toLocalDate();
                if (today != null && !cDate.isBefore(today)) {
                    continue;
                }
                long ageDays = today != null ? ChronoUnit.DAYS.between(cDate, today) : 1;
                if (ageDays <= 7) {
                    bestPrev = c;
                    break;
                }
            }
            if (bestPrev != null) {
                double pc = bestPrev.getClose().doubleValue();
                return new PrevCloseResolution(pc, ((live - pc) / pc) * 100.0);
            }
        }

        // 4. Fallback to sparkline penultimate point if available
        if (spark != null && spark.size() >= 2) {
            double pc = spark.get(spark.size() - 2);
            if (pc > 0) {
                return new PrevCloseResolution(pc, ((live - pc) / pc) * 100.0);
            }
        }

        return new PrevCloseResolution(live, 0.0);
    }

    private static List<Double> buildCloseSeries(
            List<MarketCandle> candles, List<Double> spark, double live, LocalDate today, ZoneId zone
    ) {
        List<Double> closes = new ArrayList<>();
        if (candles != null && !candles.isEmpty()) {
            for (MarketCandle c : candles) {
                if (c.getClose() == null || c.getClose().doubleValue() <= 0) continue;
                if (today != null && c.getTs() != null) {
                    LocalDate cDate = c.getTs().atZone(zone != null ? zone : ZoneId.of("UTC")).toLocalDate();
                    if (!cDate.isBefore(today)) continue; // Avoid duplicating today's partial close
                }
                closes.add(c.getClose().doubleValue());
            }
        } else if (spark != null && !spark.isEmpty()) {
            for (Double d : spark) {
                if (d != null && d > 0) closes.add(d);
            }
        }
        closes.add(live);
        return closes;
    }

    private static double computeAtrPct(
            List<MarketCandle> candles, double live, double fallbackRangePct, double dailyChangePct, String cls
    ) {
        if (candles != null && candles.size() >= 5) {
            int start = Math.max(1, candles.size() - 14);
            double sumTrPct = 0.0;
            int count = 0;
            for (int i = start; i < candles.size(); i++) {
                MarketCandle cur = candles.get(i);
                MarketCandle prev = candles.get(i - 1);
                if (cur.getHigh() == null || cur.getLow() == null || prev.getClose() == null) continue;
                double h = cur.getHigh().doubleValue();
                double l = cur.getLow().doubleValue();
                double pc = prev.getClose().doubleValue();
                if (pc <= 0) continue;
                double tr = Math.max(h - l, Math.max(Math.abs(h - pc), Math.abs(l - pc)));
                sumTrPct += (tr / pc) * 100.0;
                count++;
            }
            if (count > 0) {
                return Math.max(0.25, sumTrPct / count);
            }
        }
        double floor = "FOREX".equals(cls) || "BOND".equals(cls) ? 0.35 : 0.90;
        return Math.max(floor, Math.max(fallbackRangePct, Math.abs(dailyChangePct) * 0.65));
    }

    private static double computeSma(List<Double> values, int period) {
        if (values.isEmpty()) return 0.0;
        int n = Math.min(period, values.size());
        double sum = 0.0;
        for (int i = values.size() - n; i < values.size(); i++) {
            sum += values.get(i);
        }
        return sum / n;
    }

    private static double computeEma(List<Double> values, int period) {
        if (values.isEmpty()) return 0.0;
        double k = 2.0 / (period + 1.0);
        double ema = values.get(0);
        for (int i = 1; i < values.size(); i++) {
            ema = values.get(i) * k + ema * (1.0 - k);
        }
        return ema;
    }

    private static double computeRsi14(List<Double> closes) {
        int n = closes.size();
        if (n < 3) return 50.0;
        int period = Math.min(14, n - 1);
        double gainSum = 0.0;
        double lossSum = 0.0;
        for (int i = n - period; i < n; i++) {
            double diff = closes.get(i) - closes.get(i - 1);
            if (diff > 0) gainSum += diff;
            else lossSum -= diff;
        }
        double avgGain = gainSum / period;
        double avgLoss = lossSum / period;
        if (avgLoss < 1e-9) return avgGain > 0 ? 78.0 : 50.0;
        double rs = avgGain / avgLoss;
        return 100.0 - (100.0 / (1.0 + rs));
    }

    private static double estimateRsiFromMove(double dailyChangePct, String cls) {
        double scale = "FOREX".equals(cls) || "BOND".equals(cls) ? 10.0 : ("CRYPTO".equals(cls) ? 3.2 : 4.2);
        return clamp(50.0 + dailyChangePct * scale, 18.0, 82.0);
    }

    private static double computeVolumeRatio(List<MarketCandle> candles) {
        if (candles == null || candles.size() < 5) return 1.0;
        double lastVol = candles.get(candles.size() - 1).getVolume() != null
                ? candles.get(candles.size() - 1).getVolume().doubleValue() : 0.0;
        if (lastVol <= 0) return 1.0;
        int start = Math.max(0, candles.size() - 21);
        int end = candles.size() - 1;
        double sum = 0.0;
        int count = 0;
        for (int i = start; i < end; i++) {
            if (candles.get(i).getVolume() != null && candles.get(i).getVolume().doubleValue() > 0) {
                sum += candles.get(i).getVolume().doubleValue();
                count++;
            }
        }
        if (count == 0 || sum <= 0) return 1.0;
        return lastVol / (sum / count);
    }

    private static BacktestStats computeEmpiricalTpHitRate(List<MarketCandle> candles, double tpPct, double slPct) {
        if (candles == null || candles.size() < 6) {
            return new BacktestStats(54.0, candles != null ? candles.size() : 0);
        }
        int total = 0;
        int tpWins = 0;
        for (MarketCandle c : candles) {
            if (c.getOpen() == null || c.getHigh() == null || c.getLow() == null) continue;
            double o = c.getOpen().doubleValue();
            if (o <= 0) continue;
            double h = c.getHigh().doubleValue();
            double l = c.getLow().doubleValue();
            double upPct = ((h - o) / o) * 100.0;
            double dnPct = ((o - l) / o) * 100.0;
            total++;
            boolean hitTp = upPct >= tpPct;
            boolean hitSl = dnPct >= slPct;
            if (hitTp && !hitSl) {
                tpWins++;
            } else if (hitTp && hitSl && c.getClose() != null && c.getClose().doubleValue() > o) {
                // Both levels touched in same daily bar: credit win only if session closed green
                tpWins++;
            }
        }
        if (total == 0) return new BacktestStats(54.0, 0);
        // Laplace shrinkage towards 52% prior so tiny samples don't claim 100%
        double smoothed = ((tpWins + 2.6) / (total + 5.0)) * 100.0;
        return new BacktestStats(clamp(smoothed, 20.0, 86.0), total);
    }

    private static FactorEval scoreIntradayMove(
            double chg, String cls, double rsi, boolean aboveSma20, List<String> warnings
    ) {
        boolean lowVol = "FOREX".equals(cls) || "BOND".equals(cls);
        double sweetMin = lowVol ? 0.12 : 0.30;
        double sweetMax = lowVol ? 1.15 : ("CRYPTO".equals(cls) ? 4.20 : 3.20);
        double stretchedMax = lowVol ? 2.0 : ("CRYPTO".equals(cls) ? 8.5 : 5.5);
        double severeDrop = lowVol ? -2.2 : ("CRYPTO".equals(cls) ? -6.5 : -4.5);

        String valStr = String.format(Locale.US, "%+.2f%%", chg);

        if (chg >= sweetMin && chg <= sweetMax) {
            int sc = (int) Math.round(clamp(78.0 + (chg / sweetMax) * 14.0, 78.0, 92.0));
            return new FactorEval(valStr, sc, "FAVORABLE",
                    "Progression intraday saine (" + valStr + ") : acheteurs présents sans extension excessive, laissant de la marge vers le TP1.");
        }
        if (chg > sweetMax && chg <= stretchedMax) {
            return new FactorEval(valStr, 66, "NEUTRE",
                    "Hausse déjà bien avancée (" + valStr + ") : momentum fort mais risque accru de respiration avant le TP1.");
        }
        if (chg > stretchedMax) {
            warnings.add("Extension intraday élevée (" + valStr + ") : risque de prises de bénéfices à court terme.");
            return new FactorEval(valStr, 45, "PRUDENCE",
                    "Mouvement déjà très étiré (" + valStr + ") : acheter après un pic réduit la marge restante jusqu'au TP1.");
        }
        if (chg >= -0.35 && chg < sweetMin) {
            return new FactorEval(valStr, 65, "NEUTRE",
                    "Consolidation stable près de la clôture J-1 (" + valStr + ") : entrée équilibrée avant impulsion directionnelle.");
        }
        if (chg > severeDrop && chg < -0.35) {
            if (aboveSma20 || rsi <= 42.0) {
                return new FactorEval(valStr, 62, "NEUTRE",
                        "Repli intraday modéré (" + valStr + ") sur structure préservée : point d'entrée décoté si le support tient.");
            }
            warnings.add("Pression vendeuse intraday (" + valStr + ") : attendre une stabilisation sur support.");
            return new FactorEval(valStr, 38, "PRUDENCE",
                    "Repli intraday (" + valStr + ") sans confirmation de rebond immédiate.");
        }

        // Severe intraday selloff (e.g. AMD -8.10%)
        warnings.add("Chute intraday sévère (" + valStr + ") : pression vendeuse dominante, risque élevé de continuation baissière.");
        int sc = (int) Math.round(clamp(22.0 + (chg - severeDrop) * 3.0, 8.0, 24.0));
        return new FactorEval(valStr, sc, "PRUDENCE",
                "Forte baisse du jour (" + valStr + ") : acheter en pleine chute expose au risque de « couteau qui tombe » avant d'atteindre le TP1.");
    }

    private static FactorEval scoreTrendStructure(
            double live, double ema9, double sma20, int seriesSize, double chg, List<String> warnings
    ) {
        if (seriesSize < 5 || sma20 <= 0) {
            int sc = chg >= 0 ? 64 : (chg <= -4.0 ? 28 : 48);
            String imp = sc >= 62 ? "FAVORABLE" : (sc <= 40 ? "PRUDENCE" : "NEUTRE");
            return new FactorEval("Historique court (" + seriesSize + " pts)", sc, imp,
                    "Tendance estimée sur les dernières cotations disponibles en attendant plus de bougies journalières.");
        }
        double distSmaPct = round2(((live - sma20) / sma20) * 100.0);
        String valStr = String.format(Locale.US, "%+.1f%% vs SMA20", distSmaPct);

        if (live > ema9 && ema9 >= sma20) {
            return new FactorEval(valStr + " · EMA9>SMA20", 88, "FAVORABLE",
                    "Tendance haussière alignée (cours > EMA9 > SMA20) : les flux moyens termes portent le prix vers le TP1.");
        }
        if (live >= sma20) {
            return new FactorEval(valStr, 74, "FAVORABLE",
                    "Cours maintenu au-dessus de sa moyenne mobile 20 séances : support dynamique intact.");
        }
        if (live >= ema9 && distSmaPct > -3.0) {
            return new FactorEval(valStr + " · Reprise EMA9", 58, "NEUTRE",
                    "Début de reprise au-dessus de l'EMA9 mais encore sous la résistance SMA20.");
        }
        warnings.add("Sous la SMA20 (" + valStr + ") : configuration contre-tendance.");
        int sc = distSmaPct < -6.0 ? 22 : 34;
        return new FactorEval(valStr + " · Sous SMA20", sc, "PRUDENCE",
                "Cours nettement sous les moyennes mobiles EMA9 et SMA20 : la tendance de fond freine le retour vers le TP1.");
    }

    private static FactorEval scoreRsiRegime(double rsi, boolean estimated, double chg, List<String> warnings) {
        String valStr = String.format(Locale.US, "RSI %.1f%s", rsi, estimated ? " (est.)" : "");
        if (rsi >= 48.0 && rsi <= 66.0) {
            return new FactorEval(valStr, 86, "FAVORABLE",
                    "RSI(14) en zone constructive (48–66) : dynamique acheteuse saine sans signal de surachat.");
        }
        if (rsi >= 32.0 && rsi < 48.0) {
            if (chg > -4.0) {
                return new FactorEval(valStr, 72, "FAVORABLE",
                        "Zone de repli / pré-survente technique : potentiel de rebond mécanique vers la moyenne.");
            }
            return new FactorEval(valStr, 46, "NEUTRE",
                    "RSI bas mais pression vendeuse active aujourd'hui : signal de rebond encore fragile.");
        }
        if (rsi > 66.0 && rsi <= 74.0) {
            return new FactorEval(valStr, 62, "NEUTRE",
                    "Momentum élevé proche du surachat (RSI > 66) : cible TP1 courte à privilégier.");
        }
        if (rsi > 74.0) {
            warnings.add("RSI(14) en surachat (" + rsi + ") : risque de correction technique.");
            return new FactorEval(valStr, 36, "PRUDENCE",
                    "RSI en zone de surachat : probabilité accrue de repli à court terme avant le TP1.");
        }
        // RSI < 32
        if (chg > -3.5) {
            return new FactorEval(valStr, 68, "NEUTRE",
                    "Survente marquée (RSI < 32) avec baisse contenue : terrain propice à un rebond technique.");
        }
        warnings.add("Survente extrême en pleine chute (RSI " + rsi + ").");
        return new FactorEval(valStr, 32, "PRUDENCE",
                "RSI en survente extrême accompagnée d'une forte baisse : pas encore de plancher confirmé.");
    }

    private static FactorEval scoreEmpiricalBacktest(
            double hitRatePct, int sampleCount, double tpPct, double slPct, List<String> warnings
    ) {
        if (sampleCount < 6) {
            return new FactorEval("Échantillon limité (" + sampleCount + "j)", 55, "NEUTRE",
                    "Historique journalier partiel en base : probabilité pondérée prudemment sur la dynamique en direct.");
        }
        String valStr = String.format(Locale.US, "%.0f%% sur %d séances", hitRatePct, sampleCount);
        int sc = (int) Math.round(clamp(hitRatePct * 1.12, 24.0, 92.0));
        if (hitRatePct >= 58.0) {
            return new FactorEval(valStr, sc, "FAVORABLE",
                    String.format(Locale.US, "Sur les %d dernières séances, l'objectif +%.2f%% a été touché avant le SL (-%.2f%%) dans %.0f%% des cas.",
                            sampleCount, tpPct, slPct, hitRatePct));
        }
        if (hitRatePct >= 45.0) {
            return new FactorEval(valStr, sc, "NEUTRE",
                    String.format(Locale.US, "Taux historique modéré (%.0f%% sur %d séances), compensé par un ratio Risk/Reward 1:1.6.",
                            hitRatePct, sampleCount));
        }
        warnings.add(String.format(Locale.US, "Taux historique TP faible (%.0f%% sur %d séances).", hitRatePct, sampleCount));
        return new FactorEval(valStr, sc, "PRUDENCE",
                String.format(Locale.US, "Historique récent exigeant (%.0f%% d'atteinte TP sur %d séances) : discipline SL indispensable.",
                        hitRatePct, sampleCount));
    }

    private static FactorEval scoreVolatilityFeasibility(
            double atrPct, double tpPct, double slPct, double chg, List<String> warnings
    ) {
        double tpToAtr = atrPct > 0.01 ? tpPct / atrPct : 1.0;
        String valStr = String.format(Locale.US, "TP +%.2f%% / ATR %.2f%% (1:1.6)", tpPct, atrPct);
        if (tpToAtr >= 0.42 && tpToAtr <= 0.85 && Math.abs(chg) <= atrPct * 1.8) {
            return new FactorEval(valStr, 86, "FAVORABLE",
                    String.format(Locale.US, "Cible TP1 (+%.2f%%) calibrée à %.0f%% de l'amplitude journalière moyenne (ATR %.2f%%) : atteignable dans la séance.",
                            tpPct, tpToAtr * 100.0, atrPct));
        }
        if (Math.abs(chg) > atrPct * 1.8) {
            warnings.add(String.format(Locale.US, "Amplitude du jour (%.1f%%) déjà supérieure à 1.8× l'ATR normal (%.2f%%).", Math.abs(chg), atrPct));
            return new FactorEval(valStr, 42, "PRUDENCE",
                    "Volatilité anormale aujourd'hui dépassant largement l'ATR habituel : risque de déclenchement prématuré du SL.");
        }
        return new FactorEval(valStr, 68, "NEUTRE",
                String.format(Locale.US, "Ratio rendement/risque discipliné 1:1.6 (TP +%.2f%% vs SL -%.2f%%).", tpPct, slPct));
    }

    private static FactorEval scoreNewsAndVolume(
            double volumeRatio, String newsLabel, double newsScore, int newsCount, List<String> warnings
    ) {
        boolean hasNews = newsCount > 0 && newsLabel != null && !newsLabel.isBlank();
        String lbl = hasNews ? newsLabel.toUpperCase(Locale.ROOT) : "NEUTRAL";

        int volBonus = volumeRatio >= 1.15 ? 10 : (volumeRatio < 0.7 ? -6 : 0);
        if (hasNews && "POSITIVE".equals(lbl)) {
            int sc = (int) Math.round(clamp(78.0 + newsScore * 12.0 + volBonus, 72.0, 95.0));
            return new FactorEval("News Haussières (" + newsCount + ") · Vol " + round1(volumeRatio) + "x", sc, "FAVORABLE",
                    "Sentiment FinBERT/actualités récentes positif (" + newsCount + " article" + (newsCount > 1 ? "s" : "") + ") appuyant la probabilité de clôture en gain.");
        }
        if (hasNews && "NEGATIVE".equals(lbl)) {
            int sc = (int) Math.round(clamp(34.0 - newsScore * 12.0, 18.0, 36.0));
            warnings.add("Flux d'actualités récentes négatif (" + newsCount + " article" + (newsCount > 1 ? "s" : "") + ") sur cet actif.");
            return new FactorEval("News Baissières (" + newsCount + ") · Vol " + round1(volumeRatio) + "x", sc, "PRUDENCE",
                    "Actualités récentes orientées à la baisse : risque de pression vendeuse supplémentaire.");
        }
        int sc = (int) Math.round(clamp(60.0 + volBonus, 50.0, 76.0));
        String val = volumeRatio >= 1.15
                ? String.format(Locale.US, "Vol %.1fx moy. · News neutres", volumeRatio)
                : (hasNews ? "News neutres (" + newsCount + ")" : "Flux normal · Aucune alerte news");
        return new FactorEval(val, sc, sc >= 66 ? "FAVORABLE" : "NEUTRE",
                volumeRatio >= 1.15
                        ? "Volume supérieur à la moyenne 20 jours sans catalyseur négatif : bonne liquidité d'exécution."
                        : "Aucun catalyseur négatif détecté sur les actualités récentes ; liquidité standard.");
    }

    private static String classifySetupType(
            double chg, double live, double ema9, double sma20, double rsi, double crashThreshold
    ) {
        if (chg <= crashThreshold) {
            return "Prudence · Chute Intraday (Contre-Tendance)";
        }
        if (live > ema9 && ema9 >= sma20 && chg >= 0.25 && rsi >= 48.0 && rsi <= 68.0) {
            return "Momentum Haussier Confirmé";
        }
        if (chg < -0.35 && rsi <= 44.0) {
            return "Rebond Technique sur Support (Survente)";
        }
        if (live >= sma20) {
            return "Continuation sur Support SMA20";
        }
        return "Arbitrage Tactique Intraday";
    }

    private static String buildPatternLabel(String setupType, double rsi, double chg, boolean aboveSma20) {
        if (setupType.startsWith("Prudence")) {
            return String.format(Locale.US, "Pression Vendeuse (%+.2f%%) · RSI %.0f", chg, rsi);
        }
        if (setupType.startsWith("Momentum")) {
            return String.format(Locale.US, "Alignement EMA9/SMA20 · RSI(14) %.0f", rsi);
        }
        if (setupType.startsWith("Rebond")) {
            return String.format(Locale.US, "Repli Contrôlé (%+.2f%%) · Zone Rebond RSI %.0f", chg, rsi);
        }
        return aboveSma20
                ? String.format(Locale.US, "Support SMA20 Préservé · RSI(14) %.0f", rsi)
                : String.format(Locale.US, "Consolidation Intraday · RSI(14) %.0f", rsi);
    }

    private static double clamp(double v, double min, double max) {
        return Math.max(min, Math.min(max, v));
    }

    private static double round2(double v) {
        return Math.round(v * 100.0) / 100.0;
    }

    private static double round1(double v) {
        return Math.round(v * 10.0) / 10.0;
    }

    private record PrevCloseResolution(double prevClose, double dailyChangePct) {}
    private record BacktestStats(double hitRatePct, int sampleCount) {}

    private record FactorEval(String measuredValue, int score, String impact, String explanation) {
        SignalFactorDto toDto(String key, String label, int weightPct) {
            return SignalFactorDto.builder()
                    .key(key)
                    .label(label)
                    .measuredValue(measuredValue)
                    .score(score)
                    .weightPct(weightPct)
                    .impact(impact)
                    .explanation(explanation)
                    .build();
        }
    }
}
