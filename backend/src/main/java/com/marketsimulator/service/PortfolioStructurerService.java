package com.marketsimulator.service;

import com.marketsimulator.domain.*;
import com.marketsimulator.dto.PortfolioStructurerRequest;
import com.marketsimulator.dto.PortfolioStructurerResponse;
import com.marketsimulator.dto.PortfolioStructurerResponse.*;
import com.marketsimulator.repository.MarketCandleRepository;
import com.marketsimulator.repository.MarketQuoteRepository;
import com.marketsimulator.repository.PortfolioRepository;
import com.marketsimulator.repository.PositionRepository;
import com.marketsimulator.service.market.MarketDataIngestionService;
import com.marketsimulator.service.multiasset.MultiAssetMarketService;
import com.marketsimulator.util.SectorClassificationUtil;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;

/**
 * Portfolio Structurer optimizing asset weights to minimize expected tail losses (CVaR 95%),
 * volatility, Euler risk imbalance and historical drawdowns by combining 4 quantitative algorithms
 * with a dynamic CPPI Liquidity Shield.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class PortfolioStructurerService {

    private static final double SQRT_252 = Math.sqrt(252.0);
    private static final double DEFAULT_SHOCK_MULTIPLIER = 1.35;
    private static final List<String> DEFAULT_DEFENSIVE_UNIVERSE = List.of(
            "NVDA", "AAPL", "JPM", "GLD", "TLT", "EUR/USD"
    );

    private final PortfolioRepository portfolioRepository;
    private final PositionRepository positionRepository;
    private final MarketCandleRepository candleRepository;
    private final MarketQuoteRepository quoteRepository;
    private final PortfolioService portfolioService;

    @Autowired(required = false)
    @Lazy
    private MarketDataIngestionService ingestionService;

    @Autowired(required = false)
    @Lazy
    private MultiAssetMarketService multiAssetService;

    @Autowired(required = false)
    private FinnhubCandleService finnhubCandleService;

    @Transactional(readOnly = true)
    public PortfolioStructurerResponse structurePortfolio(
            Long userId, Long sessionId, PortfolioStructurerRequest req) {

        long sId = sessionId != null ? sessionId : 0L;
        PortfolioStructurerRequest request = req != null ? req : new PortfolioStructurerRequest();

        Portfolio portfolio = portfolioRepository.findByUserIdAndSessionId(userId, sId)
                .or(() -> portfolioRepository.findByUserId(userId))
                .orElseGet(() -> portfolioService != null ? portfolioService.ensurePortfolio(userId, sId) : null);

        List<Position> openPositions = (portfolio != null)
                ? positionRepository.findByPortfolioId(portfolio.getId())
                : List.of();
        BigDecimal cashBalance = (portfolio != null && portfolio.getCashBalance() != null)
                ? portfolio.getCashBalance()
                : BigDecimal.valueOf(100_000.0);

        // 1. Resolve asset universe (user-provided symbols, else open positions, else defensive multi-asset basket)
        List<String> symbols = resolveTargetSymbols(request.getSymbols(), openPositions);
        int n = symbols.size();

        // 2. Resolve live market prices & total capital
        Map<String, Position> positionMap = new LinkedHashMap<>();
        for (Position p : openPositions) {
            positionMap.put(p.getSymbol().trim().toUpperCase(Locale.ROOT), p);
        }

        double[] prices = new double[n];
        double[] currentValues = new double[n];
        double investedInHeldTotal = 0.0;
        for (int i = 0; i < n; i++) {
            String sym = symbols.get(i);
            prices[i] = resolveLivePrice(sym, positionMap.get(sym));
            Position held = positionMap.get(sym);
            if (held != null && held.getQuantity() != null && held.getQuantity().doubleValue() > 0) {
                currentValues[i] = held.getQuantity().doubleValue() * prices[i];
                investedInHeldTotal += currentValues[i];
            }
        }

        double allHeldValue = investedInHeldTotal;
        for (Position p : openPositions) {
            String k = p.getSymbol().trim().toUpperCase(Locale.ROOT);
            if (!symbols.contains(k) && p.getQuantity() != null && p.getQuantity().doubleValue() > 0) {
                allHeldValue += p.getQuantity().doubleValue() * resolveLivePrice(k, p);
            }
        }

        double liveEquity = cashBalance.doubleValue() + allHeldValue;
        double totalCapital = (request.getTotalCapital() != null && request.getTotalCapital() > 0)
                ? request.getTotalCapital()
                : (liveEquity > 0 ? liveEquity : 100_000.0);

        // 3. Normalize 4-algorithm ensemble blend coefficients (alpha, beta, gamma, lambda)
        double rawAlpha = nonNeg(request.getAlphaGmv(), 0.25);
        double rawBeta = nonNeg(request.getBetaErc(), 0.25);
        double rawGamma = nonNeg(request.getGammaCvar(), 0.35);
        double rawLambda = nonNeg(request.getLambdaIdd(), 0.15);
        double coefSum = rawAlpha + rawBeta + rawGamma + rawLambda;
        if (coefSum <= 1e-9) {
            rawAlpha = 0.25; rawBeta = 0.25; rawGamma = 0.35; rawLambda = 0.15; coefSum = 1.0;
        }
        double alpha = rawAlpha / coefSum;
        double beta = rawBeta / coefSum;
        double gamma = rawGamma / coefSum;
        double lambda = rawLambda / coefSum;

        int lookbackDays = clampInt(request.getLookbackDays(), 30, 180, 90);
        double shrinkageDelta = clamp(request.getShrinkageDelta(), 0.0, 0.70, 0.25);
        double requestedMaxAssetPct = clamp(request.getMaxSingleAssetWeightPct(), 10.0, 100.0, 35.0);
        double effectiveMaxAssetWeight = Math.max(requestedMaxAssetPct / 100.0, (1.0 / n) + 1e-5);
        double minCashFloor = clamp(request.getMinCashFloorPct(), 0.0, 85.0, 10.0) / 100.0;
        double maxTailLossPct = clamp(request.getMaxAcceptableTailLossPct(), 0.4, 15.0, 2.0);
        double maxTailLossDec = maxTailLossPct / 100.0;

        // 4. Hydrate aligned daily return series R[n][T] + SPY benchmark factor
        ReturnMatrixResult matrixResult = buildAlignedReturnMatrix(symbols, lookbackDays);
        double[][] returns = matrixResult.returns;
        int obsCount = matrixResult.obsCount;
        double[] benchmarkReturns = matrixResult.benchmarkReturns;
        String[] dataSources = matrixResult.dataSources;

        // 5. Compute sample mean, Ledoit-Wolf shrunk covariance, downside semi-dev, asset MDD, beta
        double[] meanDaily = new double[n];
        double[] semiDevDaily = new double[n];
        double[] assetVolAnnualPct = new double[n];
        double[] assetMaxDdPct = new double[n];
        double[] assetBetas = new double[n];

        for (int i = 0; i < n; i++) {
            double sum = 0.0;
            for (int t = 0; t < obsCount; t++) sum += returns[i][t];
            meanDaily[i] = sum / obsCount;

            double varSum = 0.0;
            double downSqSum = 0.0;
            for (int t = 0; t < obsCount; t++) {
                double diff = returns[i][t] - meanDaily[i];
                varSum += diff * diff;
                if (returns[i][t] < 0) downSqSum += returns[i][t] * returns[i][t];
            }
            double dailyVol = Math.sqrt(varSum / Math.max(1, obsCount - 1));
            assetVolAnnualPct[i] = dailyVol * SQRT_252 * 100.0;
            semiDevDaily[i] = Math.sqrt(downSqSum / obsCount);
            assetMaxDdPct[i] = computeSeriesMaxDrawdown(returns[i]) * 100.0;
            assetBetas[i] = computeBetaVsBenchmark(returns[i], benchmarkReturns);
        }

        double[][] sampleCov = computeSampleCovariance(returns, meanDaily);
        double[][] shrunkCov = applyLedoitWolfShrinkage(sampleCov, shrinkageDelta);

        // 6. Solve each of the 4 complementary loss-minimization algorithms
        double[] wGmv = solveMinimumVariance(shrunkCov, effectiveMaxAssetWeight);
        double[] wErc = solveEqualRiskContribution(shrunkCov, effectiveMaxAssetWeight);
        double[] wCvar = solveMinCvarRockafellarUryasev(returns, effectiveMaxAssetWeight);
        double[] wIdd = solveInverseDownsideDrawdown(semiDevDaily, assetMaxDdPct, assetBetas, effectiveMaxAssetWeight);

        // 7. Combine via convex master ensemble
        double[] wEnsemble = new double[n];
        double ensSum = 0.0;
        for (int i = 0; i < n; i++) {
            wEnsemble[i] = alpha * wGmv[i] + beta * wErc[i] + gamma * wCvar[i] + lambda * wIdd[i];
            ensSum += wEnsemble[i];
        }
        if (ensSum > 0) {
            for (int i = 0; i < n; i++) wEnsemble[i] /= ensSum;
        }

        // 8. CPPI Dynamic Loss-Floor Liquidity Shield
        double[] ensemblePortfolioSeries = computeWeightedReturns(returns, wEnsemble);
        double rawEnsCvar95Dec = computeEmpiricalCvar95(ensemblePortfolioSeries);
        double thetaByLossBudget = rawEnsCvar95Dec > 1e-6
                ? maxTailLossDec / (rawEnsCvar95Dec * DEFAULT_SHOCK_MULTIPLIER)
                : (1.0 - minCashFloor);
        double thetaRisky = Math.max(0.05, Math.min(1.0 - minCashFloor, thetaByLossBudget));
        double cashShieldDec = Math.max(0.0, 1.0 - thetaRisky);

        double[] wFinalTotal = new double[n];
        for (int i = 0; i < n; i++) {
            wFinalTotal[i] = thetaRisky * wEnsemble[i];
        }

        // 9. Determine Baseline portfolio weights for fair Before/After comparison
        boolean usingHeldWeights = investedInHeldTotal > 0;
        String baselineMode = usingHeldWeights ? "CURRENT_PORTFOLIO" : "EQUAL_WEIGHT_BENCHMARK";
        double[] wBaseline = new double[n];
        double baselineTotalDenom = usingHeldWeights ? Math.max(totalCapital, investedInHeldTotal) : 1.0;
        if (usingHeldWeights) {
            for (int i = 0; i < n; i++) {
                wBaseline[i] = currentValues[i] / baselineTotalDenom;
            }
            // Also compare against invested active portfolio if user wants pure equity comparison when cash is huge:
            // keep actual weights on invested + cash if total invested > 5% of totalCapital, otherwise compare risky assets vs 1/N to show diversification gain cleanly
            double heldFraction = investedInHeldTotal / baselineTotalDenom;
            if (heldFraction < 0.05) {
                baselineMode = "EQUAL_WEIGHT_BENCHMARK";
                for (int i = 0; i < n; i++) wBaseline[i] = 1.0 / n;
            }
        } else {
            for (int i = 0; i < n; i++) wBaseline[i] = 1.0 / n;
        }

        double[] baselineSeries = computeWeightedReturns(returns, wBaseline);
        double[] structuredSeries = computeWeightedReturns(returns, wFinalTotal);

        PortfolioRiskProfileDto baselineProfile = evaluateRiskProfile(baselineSeries, totalCapital);
        PortfolioRiskProfileDto structuredProfile = evaluateRiskProfile(structuredSeries, totalCapital);

        double cvarRedPct = computeReductionPct(baselineProfile.getCvar95Pct(), structuredProfile.getCvar95Pct());
        double varRedPct = computeReductionPct(baselineProfile.getVar95Pct(), structuredProfile.getVar95Pct());
        double volRedPct = computeReductionPct(baselineProfile.getAnnualVolatilityPct(), structuredProfile.getAnnualVolatilityPct());
        double ddRedPct = computeReductionPct(baselineProfile.getMaxDrawdownPct(), structuredProfile.getMaxDrawdownPct());
        double savedTailLoss = Math.max(0.0, baselineProfile.getCvar95Amount() - structuredProfile.getCvar95Amount());

        double divScore = computeStructurerScore(wFinalTotal, cashShieldDec, shrunkCov, structuredProfile.getCvar95Pct(), maxTailLossPct);

        LossReductionSummaryDto lossSummary = LossReductionSummaryDto.builder()
                .cvarReductionPct(round2(cvarRedPct))
                .varReductionPct(round2(varRedPct))
                .volatilityReductionPct(round2(volRedPct))
                .drawdownReductionPct(round2(ddRedPct))
                .savedTailLossAmount(round2(savedTailLoss))
                .diversificationScore(round2(divScore))
                .build();

        // 10. Build Per-Asset Table & Rebalancing Plan
        List<StructuredAssetAllocationDto> allocations = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            String sym = symbols.get(i);
            AssetClass ac = AssetClass.fromSymbol(sym);
            String domain = SectorClassificationUtil.getSector(sym);
            double targetVal = wFinalTotal[i] * totalCapital;
            double price = prices[i] > 0 ? prices[i] : 100.0;
            double curVal = currentValues[i];
            double delta = targetVal - curVal;
            String action = Math.abs(delta) < Math.max(25.0, totalCapital * 0.002)
                    ? "HOLD"
                    : (delta > 0 ? "BUY" : "SELL");

            allocations.add(StructuredAssetAllocationDto.builder()
                    .symbol(sym)
                    .assetClass(ac.name())
                    .sectorDomain(domain)
                    .currentPrice(round4(price))
                    .annualVolatilityPct(round2(assetVolAnnualPct[i]))
                    .downsideDevPct(round2(semiDevDaily[i] * SQRT_252 * 100.0))
                    .assetMaxDrawdownPct(round2(assetMaxDdPct[i]))
                    .betaVsSpy(round3(assetBetas[i]))
                    .gmvWeightPct(round2(wGmv[i] * 100.0))
                    .ercWeightPct(round2(wErc[i] * 100.0))
                    .minCvarWeightPct(round2(wCvar[i] * 100.0))
                    .iddWeightPct(round2(wIdd[i] * 100.0))
                    .ensembleRiskyWeightPct(round2(wEnsemble[i] * 100.0))
                    .finalWeightPct(round2(wFinalTotal[i] * 100.0))
                    .targetValue(round2(targetVal))
                    .targetUnits(round4(targetVal / price))
                    .currentValue(round2(curVal))
                    .currentWeightPct(round2(totalCapital > 0 ? (curVal / totalCapital) * 100.0 : 0.0))
                    .deltaValue(round2(delta))
                    .rebalanceAction(action)
                    .dataSource(dataSources[i])
                    .build());
        }
        allocations.sort(Comparator.comparingDouble(StructuredAssetAllocationDto::getFinalWeightPct).reversed());

        // 11. Build Mathematical Formula Breakdown & Live Substitution
        List<FormulaStepDto> formulaSteps = buildFormulaSteps(
                shrinkageDelta, alpha, beta, gamma, lambda,
                minCashFloor, maxTailLossPct, rawEnsCvar95Dec * 100.0,
                thetaRisky, cashShieldDec * 100.0, cvarRedPct, symbols, wFinalTotal);

        String masterLatex = "w* = (1 - w_cash*) * [ α·w_GMV(Σ_shrunk) + β·w_ERC(RC_i=σ_p/N) + γ·w_CVaR(min ES_95%) + λ·w_IDD(1/(σ⁻·(1+MDD))) ]";
        String numericSub = String.format(Locale.US,
                "θ_risky = min(%.2f, %.2f%% / (%.2f%% × %.2f)) = %.4f  ⇒  Bouclier Liquidités w_cash* = %.2f%% ($%.0f)  |  Actifs risqués = %.2f%% ($%.0f)",
                1.0 - minCashFloor,
                maxTailLossPct,
                rawEnsCvar95Dec * 100.0,
                DEFAULT_SHOCK_MULTIPLIER,
                thetaRisky,
                cashShieldDec * 100.0,
                cashShieldDec * totalCapital,
                thetaRisky * 100.0,
                thetaRisky * totalCapital);

        List<SimulationPointDto> simCurve = buildSimulationCurve(baselineSeries, structuredSeries, totalCapital);

        return PortfolioStructurerResponse.builder()
                .objectiveTitle("Hybrid Downside Shield Formula (HDSF) — Minimisation Multi-Algorithmes des Pertes")
                .baselineMode(baselineMode)
                .observationDays(obsCount)
                .calculatedAt(Instant.now())
                .alphaGmv(round3(alpha))
                .betaErc(round3(beta))
                .gammaCvar(round3(gamma))
                .lambdaIdd(round3(lambda))
                .shrinkageDelta(round2(shrinkageDelta))
                .totalCapital(round2(totalCapital))
                .riskyCapital(round2(thetaRisky * totalCapital))
                .cashShieldPct(round2(cashShieldDec * 100.0))
                .cashShieldAmount(round2(cashShieldDec * totalCapital))
                .thetaRisky(round4(thetaRisky))
                .minCashFloorPct(round2(minCashFloor * 100.0))
                .maxSingleAssetWeightPct(round2(effectiveMaxAssetWeight * 100.0))
                .maxAcceptableTailLossPct(round2(maxTailLossPct))
                .rawEnsembleCvar95Pct(round2(rawEnsCvar95Dec * 100.0))
                .shockMultiplier(DEFAULT_SHOCK_MULTIPLIER)
                .masterFormulaLatex(masterLatex)
                .numericalSubstitutionText(numericSub)
                .formulaSteps(formulaSteps)
                .baselineMetrics(baselineProfile)
                .structuredMetrics(structuredProfile)
                .lossReduction(lossSummary)
                .allocations(allocations)
                .simulationCurve(simCurve)
                .build();
    }

    // =========================================================================
    // ALGORITHM 1: Minimum Variance with Ledoit-Wolf Shrinkage
    // =========================================================================

    double[] solveMinimumVariance(double[][] cov, double maxWeight) {
        int n = cov.length;
        double[] w = uniformWeights(n, maxWeight);
        double trace = 0.0;
        for (int i = 0; i < n; i++) trace += Math.max(cov[i][i], 1e-8);
        double stepSize = 0.4 / Math.max(trace, 1e-6);

        double[] bestW = w.clone();
        double bestVar = quadraticForm(cov, w);

        for (int iter = 0; iter < 400; iter++) {
            double[] grad = matVec(cov, w);
            double lr = stepSize / (1.0 + 0.005 * iter);
            double[] next = new double[n];
            for (int i = 0; i < n; i++) next[i] = w[i] - lr * grad[i];
            w = projectCappedSimplex(next, maxWeight);
            double v = quadraticForm(cov, w);
            if (v < bestVar) {
                bestVar = v;
                bestW = w.clone();
            }
        }
        return bestW;
    }

    // =========================================================================
    // ALGORITHM 2: Equal Risk Contribution (Euler Risk Parity)
    // =========================================================================

    double[] solveEqualRiskContribution(double[][] cov, double maxWeight) {
        int n = cov.length;
        double[] w = new double[n];
        double invVolSum = 0.0;
        for (int i = 0; i < n; i++) {
            double vol = Math.sqrt(Math.max(cov[i][i], 1e-8));
            w[i] = 1.0 / vol;
            invVolSum += w[i];
        }
        for (int i = 0; i < n; i++) w[i] /= invVolSum;
        w = projectCappedSimplex(w, maxWeight);

        for (int iter = 0; iter < 180; iter++) {
            double[] sigmaW = matVec(cov, w);
            double portVar = 0.0;
            for (int i = 0; i < n; i++) portVar += w[i] * sigmaW[i];
            if (portVar <= 1e-14) break;

            double targetRc = portVar / n;
            double[] next = new double[n];
            for (int i = 0; i < n; i++) {
                double rc = Math.max(w[i] * sigmaW[i], 1e-12);
                next[i] = w[i] * Math.pow(targetRc / rc, 0.35);
            }
            w = projectCappedSimplex(next, maxWeight);
        }
        return w;
    }

    // =========================================================================
    // ALGORITHM 3: Min-CVaR 95% + Downside Semi-Variance (Rockafellar-Uryasev)
    // =========================================================================

    double[] solveMinCvarRockafellarUryasev(double[][] returns, double maxWeight) {
        int n = returns.length;
        int tLen = returns[0].length;
        double[] w = uniformWeights(n, maxWeight);
        double[] bestW = w.clone();
        double bestObj = evaluateCvarObjective(returns, w);

        for (int iter = 0; iter < 350; iter++) {
            double[] pRet = computeWeightedReturns(returns, w);
            double[] losses = new double[tLen];
            for (int t = 0; t < tLen; t++) losses[t] = -pRet[t];
            double[] sortedLosses = losses.clone();
            Arrays.sort(sortedLosses);
            int varIdx = Math.min(tLen - 1, Math.max(0, (int) Math.floor(0.95 * tLen)));
            double var95 = sortedLosses[varIdx];

            // Subgradient of CVaR(95%) + smooth downside L2 penalty
            double[] grad = new double[n];
            int tailCount = 0;
            for (int t = 0; t < tLen; t++) {
                if (losses[t] >= var95) {
                    tailCount++;
                    for (int i = 0; i < n; i++) {
                        grad[i] += -returns[i][t];
                    }
                }
                if (pRet[t] < 0) {
                    double dScale = 0.30 * (-pRet[t]);
                    for (int i = 0; i < n; i++) {
                        grad[i] += dScale * (-returns[i][t]) / tLen;
                    }
                }
            }
            if (tailCount > 0) {
                for (int i = 0; i < n; i++) grad[i] /= tailCount;
            }

            double lr = 0.35 / Math.sqrt(iter + 4.0);
            double[] next = new double[n];
            for (int i = 0; i < n; i++) next[i] = w[i] - lr * grad[i];
            w = projectCappedSimplex(next, maxWeight);

            double obj = evaluateCvarObjective(returns, w);
            if (obj < bestObj) {
                bestObj = obj;
                bestW = w.clone();
            }
        }
        return bestW;
    }

    private double evaluateCvarObjective(double[][] returns, double[] w) {
        double[] series = computeWeightedReturns(returns, w);
        double cvar = computeEmpiricalCvar95(series);
        double downSq = 0.0;
        for (double r : series) {
            if (r < 0) downSq += r * r;
        }
        return cvar + 0.15 * Math.sqrt(downSq / series.length);
    }

    // =========================================================================
    // ALGORITHM 4: Inverse Downside-Drawdown & Low-Beta Parity
    // =========================================================================

    double[] solveInverseDownsideDrawdown(
            double[] semiDevDaily, double[] maxDdPct, double[] betas, double maxWeight) {
        int n = semiDevDaily.length;
        double[] raw = new double[n];
        double sum = 0.0;
        for (int i = 0; i < n; i++) {
            double semi = Math.max(semiDevDaily[i], 1e-4);
            double mdd = Math.max(maxDdPct[i] / 100.0, 0.0);
            double betaPenalty = 1.0 + 0.5 * Math.max(0.0, betas[i]);
            raw[i] = 1.0 / (semi * (1.0 + mdd) * betaPenalty);
            sum += raw[i];
        }
        if (sum > 0) {
            for (int i = 0; i < n; i++) raw[i] /= sum;
        }
        return projectCappedSimplex(raw, maxWeight);
    }

    // =========================================================================
    // Mathematical Projection & Statistical Utilities
    // =========================================================================

    /**
     * Exact Euclidean projection onto the capped probability simplex:
     * { w : sum(w) = 1, 0 <= w_i <= maxWeight } via Lagrange multiplier bisection.
     */
    double[] projectCappedSimplex(double[] v, double maxWeight) {
        int n = v.length;
        double cap = Math.max(maxWeight, (1.0 / n) + 1e-6);

        double minV = Double.POSITIVE_INFINITY;
        double maxV = Double.NEGATIVE_INFINITY;
        for (double val : v) {
            if (val < minV) minV = val;
            if (val > maxV) maxV = val;
        }

        double low = minV - cap - 1.0;
        double high = maxV + 1.0;

        for (int iter = 0; iter < 50; iter++) {
            double mid = 0.5 * (low + high);
            double sum = 0.0;
            for (double val : v) {
                sum += Math.max(0.0, Math.min(cap, val - mid));
            }
            if (sum > 1.0) low = mid;
            else high = mid;
        }

        double nu = 0.5 * (low + high);
        double[] w = new double[n];
        double total = 0.0;
        for (int i = 0; i < n; i++) {
            w[i] = Math.max(0.0, Math.min(cap, v[i] - nu));
            total += w[i];
        }
        if (total > 0 && Math.abs(total - 1.0) > 1e-7) {
            for (int i = 0; i < n; i++) w[i] /= total;
        }
        return w;
    }

    private PortfolioRiskProfileDto evaluateRiskProfile(double[] returns, double capital) {
        int tLen = returns.length;
        double mean = 0.0;
        double downSq = 0.0;
        for (double r : returns) {
            mean += r;
            if (r < 0) downSq += r * r;
        }
        mean /= Math.max(1, tLen);

        double varSum = 0.0;
        for (double r : returns) varSum += Math.pow(r - mean, 2);
        double dailyVol = Math.sqrt(varSum / Math.max(1, tLen - 1));
        double downDevDaily = Math.sqrt(downSq / Math.max(1, tLen));

        double[] sorted = returns.clone();
        Arrays.sort(sorted);
        int idx95 = Math.max(0, Math.min(tLen - 1, (int) Math.floor(0.05 * tLen)));
        double var95Dec = Math.max(0.0, -sorted[idx95]);

        double sumTail = 0.0;
        for (int i = 0; i <= idx95; i++) sumTail += sorted[i];
        double cvar95Dec = Math.max(0.0, -(sumTail / (idx95 + 1)));

        double maxDdDec = computeSeriesMaxDrawdown(returns);
        double annVolPct = dailyVol * SQRT_252 * 100.0;
        double annDownPct = downDevDaily * SQRT_252 * 100.0;
        double annRetPct = mean * 252.0 * 100.0;
        double sharpe = dailyVol > 1e-8 ? (mean / dailyVol) * SQRT_252 : 0.0;
        double sortino = downDevDaily > 1e-8 ? (mean / downDevDaily) * SQRT_252 : 0.0;

        return PortfolioRiskProfileDto.builder()
                .annualVolatilityPct(round2(annVolPct))
                .downsideDeviationPct(round2(annDownPct))
                .var95Pct(round2(var95Dec * 100.0))
                .var95Amount(round2(var95Dec * capital))
                .cvar95Pct(round2(cvar95Dec * 100.0))
                .cvar95Amount(round2(cvar95Dec * capital))
                .maxDrawdownPct(round2(maxDdDec * 100.0))
                .annualizedReturnPct(round2(annRetPct))
                .sharpeRatio(round2(sharpe))
                .sortinoRatio(round2(sortino))
                .build();
    }

    private List<SimulationPointDto> buildSimulationCurve(
            double[] baselineReturns, double[] structuredReturns, double initialCapital) {
        int tLen = Math.min(baselineReturns.length, structuredReturns.length);
        List<SimulationPointDto> pts = new ArrayList<>(tLen + 1);

        double baseEq = initialCapital;
        double strEq = initialCapital;
        double basePeak = initialCapital;
        double strPeak = initialCapital;

        pts.add(SimulationPointDto.builder()
                .dayIndex(0)
                .label("J-0")
                .baselineEquity(round2(baseEq))
                .structuredEquity(round2(strEq))
                .baselineDrawdownPct(0.0)
                .structuredDrawdownPct(0.0)
                .build());

        for (int t = 0; t < tLen; t++) {
            baseEq *= (1.0 + baselineReturns[t]);
            strEq *= (1.0 + structuredReturns[t]);
            if (baseEq > basePeak) basePeak = baseEq;
            if (strEq > strPeak) strPeak = strEq;

            double baseDd = basePeak > 0 ? ((basePeak - baseEq) / basePeak) * 100.0 : 0.0;
            double strDd = strPeak > 0 ? ((strPeak - strEq) / strPeak) * 100.0 : 0.0;

            pts.add(SimulationPointDto.builder()
                    .dayIndex(t + 1)
                    .label("J+" + (t + 1))
                    .baselineEquity(round2(baseEq))
                    .structuredEquity(round2(strEq))
                    .baselineDrawdownPct(round2(baseDd))
                    .structuredDrawdownPct(round2(strDd))
                    .build());
        }
        return pts;
    }

    private List<FormulaStepDto> buildFormulaSteps(
            double delta, double alpha, double beta, double gamma, double lambda,
            double minCashFloor, double maxLossPct, double rawEnsCvarPct,
            double thetaRisky, double cashShieldPct, double cvarRedPct,
            List<String> symbols, double[] wFinalTotal) {

        StringBuilder allocTerms = new StringBuilder();
        for (int i = 0; i < symbols.size(); i++) {
            if (i > 0) allocTerms.append(" + ");
            allocTerms.append(String.format(Locale.US, "%.1f%%·%s", wFinalTotal[i] * 100.0, symbols.get(i)));
        }

        return List.of(
                FormulaStepDto.builder()
                        .stepNumber(1)
                        .title("Régularisation de Covariance Ledoit-Wolf")
                        .symbolTag("Σ_shrunk")
                        .equation("Σ_shrunk = (1 - δ)·Σ_sample + δ·diag(Σ_sample)")
                        .explanation("Stabilise l'estimation de corrélation contre le bruit historique et évite la concentration extrême.")
                        .numericResult(String.format(Locale.US, "δ = %.2f", delta))
                        .build(),
                FormulaStepDto.builder()
                        .stepNumber(2)
                        .title("Quatuor d'Algorithmes Anti-Pertes (Simplex Contraint)")
                        .symbolTag("GMV · ERC · CVaR · IDD")
                        .equation("w_GMV = argmin ½ wᵀΣ_shrunk w  |  ERC: w_i(Σw)_i = σ_p²/N  |  CVaR_95% = ζ + (1/0.05T)Σmax(0, -wᵀr_t - ζ)  |  IDD ∝ 1/(σ⁻·(1+MDD)·(1+0.5β⁺))")
                        .explanation("Chaque moteur protège un angle différent du risque : variance globale, contribution marginale d'Euler, pertes extrêmes de queue à 95% et profondeur de drawdown.")
                        .numericResult(String.format(Locale.US, "w_i ∈ [0, %.0f%%]", 100.0))
                        .build(),
                FormulaStepDto.builder()
                        .stepNumber(3)
                        .title("Synthèse Convexe Hybride Multi-Modèles")
                        .symbolTag("w_ens")
                        .equation("w_ens = α·w_GMV + β·w_ERC + γ·w_CVaR + λ·w_IDD")
                        .explanation("Fusionne les 4 vecteurs optimaux selon vos pondérations stratégiques (α + β + γ + λ = 1).")
                        .numericResult(String.format(Locale.US, "α=%.2f · β=%.2f · γ=%.2f · λ=%.2f", alpha, beta, gamma, lambda))
                        .build(),
                FormulaStepDto.builder()
                        .stepNumber(4)
                        .title("Bouclier Dynamique de Liquidités (CPPI Loss Guard)")
                        .symbolTag("w_cash*")
                        .equation("θ_risky = min(1 - w_cash_min,  L_max / (CVaR_95%(w_ens) × k_shock))   ;   w_cash* = 1 - θ_risky")
                        .explanation("Ajuste automatiquement la réserve de liquidités sans risque si la perte extrême attendue dépasse votre plafond toléré L_max.")
                        .numericResult(String.format(Locale.US, "CVaR_ens=%.2f%% → θ_risky=%.2f%%, w_cash*=%.2f%%", rawEnsCvarPct, thetaRisky * 100.0, cashShieldPct))
                        .build(),
                FormulaStepDto.builder()
                        .stepNumber(5)
                        .title("Structure Finale Optimale du Portefeuille")
                        .symbolTag("w*")
                        .equation("w* = θ_risky · w_ens  +  w_cash* · e_CASH")
                        .explanation("Allocation finale exécutable réduisant les pertes extrêmes sous votre seuil L_max.")
                        .numericResult(String.format(Locale.US, "Cash %.1f%% + %s  (Δ CVaR: %+.1f%%)", cashShieldPct, allocTerms, -cvarRedPct))
                        .build()
        );
    }

    // =========================================================================
    // Data Loading & Multi-Factor Empirical Return Calibration
    // =========================================================================

    private List<String> resolveTargetSymbols(List<String> requested, List<Position> openPositions) {
        Set<String> set = new LinkedHashSet<>();
        if (requested != null) {
            for (String s : requested) {
                if (s != null && !s.isBlank()) set.add(s.trim().toUpperCase(Locale.ROOT));
            }
        }
        if (set.isEmpty() && openPositions != null) {
            for (Position p : openPositions) {
                if (p.getQuantity() != null && p.getQuantity().doubleValue() > 0) {
                    set.add(p.getSymbol().trim().toUpperCase(Locale.ROOT));
                }
            }
        }
        if (set.isEmpty()) {
            set.addAll(DEFAULT_DEFENSIVE_UNIVERSE);
        }
        return new ArrayList<>(set);
    }

    private double resolveLivePrice(String symbol, Position held) {
        if (ingestionService != null) {
            try {
                var q = ingestionService.getLatestQuote(symbol);
                if (q != null && q.getPrice() != null && q.getPrice().doubleValue() > 0) {
                    return q.getPrice().doubleValue();
                }
            } catch (Exception ignored) {}
        }
        if (multiAssetService != null) {
            try {
                BigDecimal p = multiAssetService.resolveExecutionPrice(symbol, "BUY");
                if (p != null && p.doubleValue() > 0) return p.doubleValue();
            } catch (Exception ignored) {}
        }
        if (held != null && held.getAvgPrice() != null && held.getAvgPrice().doubleValue() > 0) {
            return held.getAvgPrice().doubleValue();
        }
        return MultiAssetMarketService.getRealisticReferencePrice(symbol).doubleValue();
    }

    private ReturnMatrixResult buildAlignedReturnMatrix(List<String> symbols, int lookbackDays) {
        int n = symbols.size();
        Instant to = Instant.now();
        Instant from = to.minus(lookbackDays * 2L, ChronoUnit.DAYS);

        List<List<Double>> rawLists = new ArrayList<>(n);
        String[] dataSources = new String[n];

        for (int i = 0; i < n; i++) {
            String sym = symbols.get(i);
            List<Double> rList = fetchRealDailyReturns(sym, from, to);
            if (rList.size() >= 25) {
                dataSources[i] = "REAL_CANDLES";
                rawLists.add(rList);
            } else {
                dataSources[i] = "MULTI_FACTOR_CALIBRATED";
                rawLists.add(generateCalibratedMultiFactorReturns(sym, lookbackDays));
            }
        }

        List<Double> spySeries = fetchRealDailyReturns("SPY", from, to);
        if (spySeries.size() < 25) {
            spySeries = generateCalibratedMultiFactorReturns("SPY", lookbackDays);
        }

        int obsCount = spySeries.size();
        for (List<Double> l : rawLists) {
            obsCount = Math.min(obsCount, l.size());
        }
        obsCount = Math.max(20, obsCount);

        double[][] matrix = new double[n][obsCount];
        for (int i = 0; i < n; i++) {
            List<Double> src = rawLists.get(i);
            int offset = Math.max(0, src.size() - obsCount);
            for (int t = 0; t < obsCount; t++) {
                matrix[i][t] = t + offset < src.size() ? src.get(t + offset) : 0.0;
            }
        }

        double[] bench = new double[obsCount];
        int spyOffset = Math.max(0, spySeries.size() - obsCount);
        for (int t = 0; t < obsCount; t++) {
            bench[t] = t + spyOffset < spySeries.size() ? spySeries.get(t + spyOffset) : 0.0;
        }

        return new ReturnMatrixResult(matrix, obsCount, bench, dataSources);
    }

    private List<Double> fetchRealDailyReturns(String symbol, Instant from, Instant to) {
        try {
            List<MarketCandle> candles = candleRepository.findBySymbolAndResolutionAndTsBetweenOrderByTsAsc(
                    symbol, "D", from, to);
            if (candles.size() < 25 && finnhubCandleService != null) {
                try {
                    candles = finnhubCandleService.ensureCandles(symbol, "D", from, to, false);
                } catch (Exception ignored) {}
            }
            if (candles != null && candles.size() >= 25) {
                List<Double> r = new ArrayList<>(candles.size() - 1);
                for (int i = 1; i < candles.size(); i++) {
                    double c0 = candles.get(i - 1).getClose().doubleValue();
                    double c1 = candles.get(i).getClose().doubleValue();
                    if (c0 > 0) r.add((c1 - c0) / c0);
                }
                if (r.size() >= 25) return r;
            }

            var quotes = quoteRepository.findBySymbolOrderByTsDesc(symbol, PageRequest.of(0, 120));
            if (quotes != null && quotes.size() >= 30) {
                List<Double> qr = new ArrayList<>();
                for (int i = quotes.size() - 2; i >= 0; i--) {
                    double p0 = quotes.get(i + 1).getPrice().doubleValue();
                    double p1 = quotes.get(i).getPrice().doubleValue();
                    if (p0 > 0 && Math.abs(p1 - p0) / p0 > 1e-6) {
                        qr.add((p1 - p0) / p0);
                    }
                }
                if (qr.size() >= 25) return qr;
            }
        } catch (Exception ex) {
            log.debug("[STRUCTURER] Historique DB non disponible pour {}: {}", symbol, ex.getMessage());
        }
        return List.of();
    }

    /**
     * Generates deterministic empirical factor returns calibrated to each asset class's volatility,
     * equity beta, downside crash behavior and negative/low correlation (Gold/Bonds/FX hedge properties).
     */
    private List<Double> generateCalibratedMultiFactorReturns(String symbol, int days) {
        AssetClass ac = AssetClass.fromSymbol(symbol);
        String sector = SectorClassificationUtil.getSector(symbol);

        double betaMkt;
        double betaRates;
        double betaCmdty;
        double idioVolDaily;
        double driftDaily;

        if (ac == AssetClass.BOND) {
            betaMkt = -0.20;
            betaRates = 1.00;
            betaCmdty = 0.05;
            idioVolDaily = ("SHY".equals(symbol) ? 0.0020 : "TLT".equals(symbol) ? 0.0095 : 0.0045);
            driftDaily = 0.00018;
        } else if (ac == AssetClass.COMMODITY) {
            boolean isEnergy = "USO".equals(symbol) || "BNO".equals(symbol) || "UNG".equals(symbol);
            betaMkt = isEnergy ? 0.25 : 0.05;
            betaRates = 0.10;
            betaCmdty = 0.90;
            idioVolDaily = isEnergy ? 0.0170 : 0.0085;
            driftDaily = 0.00025;
        } else if (ac == AssetClass.FOREX) {
            betaMkt = 0.05;
            betaRates = 0.25;
            betaCmdty = 0.15;
            idioVolDaily = 0.0045;
            driftDaily = 0.00005;
        } else if (ac == AssetClass.CRYPTO) {
            betaMkt = 1.55;
            betaRates = -0.10;
            betaCmdty = 0.20;
            idioVolDaily = 0.0290;
            driftDaily = 0.00045;
        } else if (sector.contains("Tech") || "NVDA".equals(symbol) || "AMD".equals(symbol) || "TSLA".equals(symbol)) {
            betaMkt = "NVDA".equals(symbol) || "TSLA".equals(symbol) ? 1.65 : 1.25;
            betaRates = -0.18;
            betaCmdty = 0.0;
            idioVolDaily = "NVDA".equals(symbol) || "TSLA".equals(symbol) ? 0.0185 : 0.0110;
            driftDaily = 0.00050;
        } else if (sector.contains("Financials")) {
            betaMkt = 1.05;
            betaRates = -0.05;
            betaCmdty = 0.05;
            idioVolDaily = 0.0095;
            driftDaily = 0.00032;
        } else if ("SPY".equals(symbol) || "DIA".equals(symbol)) {
            betaMkt = 1.0;
            betaRates = 0.0;
            betaCmdty = 0.0;
            idioVolDaily = 0.0020;
            driftDaily = 0.00035;
        } else {
            betaMkt = 0.92;
            betaRates = -0.08;
            betaCmdty = 0.04;
            idioVolDaily = 0.0105;
            driftDaily = 0.00030;
        }

        Random symRng = new Random(symbol.hashCode() * 31L + 7919L);
        List<Double> out = new ArrayList<>(days);
        for (int t = 0; t < days; t++) {
            // Common market factors deterministic across time step t
            double mkt = deterministicNormal(1013L, t) * 0.0105;
            // Realistic downside stress shocks every ~18 days
            if (t % 19 == 7 || t % 37 == 22) mkt -= 0.024;

            double rates = -0.45 * mkt + deterministicNormal(2029L, t) * 0.0045;
            double cmdty = 0.12 * mkt + deterministicNormal(3041L, t) * 0.0075;
            double idio = symRng.nextGaussian() * idioVolDaily;

            double ret = driftDaily + betaMkt * mkt + betaRates * rates + betaCmdty * cmdty + idio;
            out.add(Math.max(-0.25, Math.min(0.25, ret)));
        }
        return out;
    }

    private double deterministicNormal(long factorSeed, int t) {
        Random r = new Random(factorSeed * 1009L + t * 97L);
        return r.nextGaussian();
    }

    // =========================================================================
    // Linear Algebra & Quantitative Primitives
    // =========================================================================

    private double[][] computeSampleCovariance(double[][] returns, double[] means) {
        int n = returns.length;
        int tLen = returns[0].length;
        double[][] cov = new double[n][n];
        double denom = Math.max(1, tLen - 1);
        for (int i = 0; i < n; i++) {
            for (int j = i; j < n; j++) {
                double sum = 0.0;
                for (int t = 0; t < tLen; t++) {
                    sum += (returns[i][t] - means[i]) * (returns[j][t] - means[j]);
                }
                double c = sum / denom;
                cov[i][j] = c;
                cov[j][i] = c;
            }
        }
        return cov;
    }

    private double[][] applyLedoitWolfShrinkage(double[][] cov, double delta) {
        int n = cov.length;
        double[][] res = new double[n][n];
        for (int i = 0; i < n; i++) {
            for (int j = 0; j < n; j++) {
                res[i][j] = (i == j) ? cov[i][i] : (1.0 - delta) * cov[i][j];
            }
            if (res[i][i] < 1e-8) res[i][i] = 1e-8;
        }
        return res;
    }

    private double[] computeWeightedReturns(double[][] returns, double[] w) {
        int n = returns.length;
        int tLen = returns[0].length;
        double[] res = new double[tLen];
        for (int t = 0; t < tLen; t++) {
            double s = 0.0;
            for (int i = 0; i < n; i++) s += w[i] * returns[i][t];
            res[t] = s;
        }
        return res;
    }

    private double computeEmpiricalCvar95(double[] series) {
        double[] sorted = series.clone();
        Arrays.sort(sorted);
        int idx = Math.max(0, Math.min(sorted.length - 1, (int) Math.floor(0.05 * sorted.length)));
        double sum = 0.0;
        for (int i = 0; i <= idx; i++) sum += sorted[i];
        return Math.max(0.0, -(sum / (idx + 1)));
    }

    private double computeSeriesMaxDrawdown(double[] returns) {
        double eq = 1.0;
        double peak = 1.0;
        double maxDd = 0.0;
        for (double r : returns) {
            eq *= (1.0 + r);
            if (eq > peak) peak = eq;
            double dd = (peak - eq) / peak;
            if (dd > maxDd) maxDd = dd;
        }
        return maxDd;
    }

    private double computeBetaVsBenchmark(double[] assetRet, double[] benchRet) {
        int n = Math.min(assetRet.length, benchRet.length);
        if (n < 5) return 1.0;
        double meanA = 0.0, meanB = 0.0;
        for (int i = 0; i < n; i++) {
            meanA += assetRet[i];
            meanB += benchRet[i];
        }
        meanA /= n;
        meanB /= n;
        double cov = 0.0, varB = 0.0;
        for (int i = 0; i < n; i++) {
            double da = assetRet[i] - meanA;
            double db = benchRet[i] - meanB;
            cov += da * db;
            varB += db * db;
        }
        return varB > 1e-12 ? cov / varB : 1.0;
    }

    private double computeStructurerScore(
            double[] wFinal, double cashShield, double[][] cov, double cvarPct, double maxLossPct) {
        double sumSq = cashShield * cashShield;
        double weightedVol = 0.0;
        for (int i = 0; i < wFinal.length; i++) {
            sumSq += wFinal[i] * wFinal[i];
            weightedVol += wFinal[i] * Math.sqrt(Math.max(0.0, cov[i][i]));
        }
        double portVol = Math.sqrt(Math.max(1e-12, quadraticForm(cov, wFinal)));
        double divRatio = portVol > 1e-9 ? weightedVol / portVol : 1.0;
        double spreadTerm = Math.max(0.0, (1.0 - sumSq) / 0.85) * 45.0;
        double ratioTerm = Math.min((divRatio - 1.0) / 0.7, 1.0) * 30.0;
        double shieldCompliance = cvarPct <= maxLossPct ? 25.0 : Math.max(5.0, 25.0 - (cvarPct - maxLossPct) * 5.0);
        return Math.max(0.0, Math.min(100.0, spreadTerm + ratioTerm + shieldCompliance));
    }

    private double[] uniformWeights(int n, double maxWeight) {
        double[] w = new double[n];
        Arrays.fill(w, 1.0 / n);
        return projectCappedSimplex(w, maxWeight);
    }

    private double[] matVec(double[][] m, double[] v) {
        int n = m.length;
        double[] out = new double[n];
        for (int i = 0; i < n; i++) {
            double s = 0.0;
            for (int j = 0; j < n; j++) s += m[i][j] * v[j];
            out[i] = s;
        }
        return out;
    }

    private double quadraticForm(double[][] m, double[] v) {
        double sum = 0.0;
        for (int i = 0; i < m.length; i++) {
            for (int j = 0; j < m.length; j++) sum += v[i] * m[i][j] * v[j];
        }
        return sum;
    }

    private double computeReductionPct(double baseline, double structured) {
        if (baseline <= 1e-6) return 0.0;
        return ((baseline - structured) / baseline) * 100.0;
    }

    private double nonNeg(Double val, double def) {
        return (val != null && !val.isNaN() && val >= 0) ? val : def;
    }

    private double clamp(Double val, double min, double max, double def) {
        if (val == null || val.isNaN()) return def;
        return Math.max(min, Math.min(max, val));
    }

    private int clampInt(Integer val, int min, int max, int def) {
        if (val == null) return def;
        return Math.max(min, Math.min(max, val));
    }

    private double round2(double v) {
        return Math.round(v * 100.0) / 100.0;
    }

    private double round3(double v) {
        return Math.round(v * 1000.0) / 1000.0;
    }

    private double round4(double v) {
        return Math.round(v * 10000.0) / 10000.0;
    }

    private static class ReturnMatrixResult {
        final double[][] returns;
        final int obsCount;
        final double[] benchmarkReturns;
        final String[] dataSources;

        ReturnMatrixResult(double[][] returns, int obsCount, double[] benchmarkReturns, String[] dataSources) {
            this.returns = returns;
            this.obsCount = obsCount;
            this.benchmarkReturns = benchmarkReturns;
            this.dataSources = dataSources;
        }
    }
}
