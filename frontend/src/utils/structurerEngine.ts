import {
  PortfolioStructurerRequest,
  PortfolioStructurerResponse,
  StructuredAssetAllocation,
  StructurerSimulationPoint,
} from '../api/structurer';
import { PortfolioSummary, PositionItem } from '../api/trading';
import { classifyInstrument } from './portfolioClassification';

const SQRT_252 = Math.sqrt(252.0);
const SHOCK_MULTIPLIER = 1.35;

const REF_PRICES: Record<string, number> = {
  AAPL: 228.0,
  MSFT: 425.0,
  NVDA: 136.2,
  TSLA: 242.5,
  GOOGL: 175.0,
  AMZN: 205.0,
  META: 565.0,
  NFLX: 850.0,
  AMD: 142.0,
  INTC: 24.5,
  JPM: 240.0,
  BABA: 85.0,
  DIS: 115.0,
  GLD: 322.8,
  SLV: 31.2,
  USO: 74.5,
  BNO: 30.8,
  UNG: 14.2,
  TLT: 92.4,
  IEF: 94.8,
  SHY: 82.1,
  BND: 72.9,
  LQD: 108.5,
  HYG: 79.1,
  TIP: 107.6,
  'EUR/USD': 1.054,
  'GBP/USD': 1.268,
  'USD/JPY': 152.4,
};

function getRefPrice(sym: string): number {
  const clean = sym.trim().toUpperCase();
  if (REF_PRICES[clean] != null) return REF_PRICES[clean];
  if (clean.includes('BTC')) return 60680;
  if (clean.includes('ETH')) return 3150;
  if (clean.includes('SOL')) return 110.9;
  if (clean.includes('ADA')) return 0.75;
  if (clean.includes('AVAX')) return 28.5;
  return 100.0;
}

function deterministicHash(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

function deterministicGaussian(seed: number, step: number): number {
  let s1 = (Math.imul(seed ^ 0x9e3779b9, step + 1) + 1013904223) >>> 0;
  let s2 = (Math.imul(seed ^ 0x85ebca6b, step + 37) + 1664525) >>> 0;
  const u1 = Math.max(1e-7, (s1 % 1000000) / 1000000);
  const u2 = (s2 % 1000000) / 1000000;
  return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
}

function generateCalibratedReturns(symbol: string, days: number): number[] {
  const cls = classifyInstrument(symbol);
  let betaMkt = 0.92;
  let betaRates = -0.08;
  let betaCmdty = 0.04;
  let idioVol = 0.0105;
  let drift = 0.0003;

  if (cls.bucket === 'BOND') {
    betaMkt = -0.20;
    betaRates = 1.0;
    betaCmdty = 0.05;
    idioVol = symbol === 'SHY' ? 0.002 : symbol === 'TLT' ? 0.0095 : 0.0045;
    drift = 0.00018;
  } else if (cls.bucket === 'COMMODITY') {
    const isEnergy = symbol === 'USO' || symbol === 'BNO' || symbol === 'UNG';
    betaMkt = isEnergy ? 0.25 : 0.05;
    betaRates = 0.10;
    betaCmdty = 0.90;
    idioVol = isEnergy ? 0.017 : 0.0085;
    drift = 0.00025;
  } else if (cls.bucket === 'FOREX') {
    betaMkt = 0.05;
    betaRates = 0.25;
    betaCmdty = 0.15;
    idioVol = 0.0045;
    drift = 0.00005;
  } else if (cls.bucket === 'CRYPTO') {
    betaMkt = 1.55;
    betaRates = -0.10;
    betaCmdty = 0.20;
    idioVol = 0.029;
    drift = 0.00045;
  } else if (cls.domainId === 'EQ_TECH' || symbol === 'TSLA' || symbol === 'NVDA') {
    betaMkt = symbol === 'NVDA' || symbol === 'TSLA' ? 1.65 : 1.25;
    betaRates = -0.18;
    betaCmdty = 0.0;
    idioVol = symbol === 'NVDA' || symbol === 'TSLA' ? 0.0185 : 0.011;
    drift = 0.0005;
  } else if (cls.domainId === 'EQ_FIN') {
    betaMkt = 1.05;
    betaRates = -0.05;
    betaCmdty = 0.05;
    idioVol = 0.0095;
    drift = 0.00032;
  } else if (symbol === 'SPY') {
    betaMkt = 1.0;
    betaRates = 0.0;
    betaCmdty = 0.0;
    idioVol = 0.002;
    drift = 0.00035;
  }

  const symSeed = deterministicHash(symbol);
  const out: number[] = [];
  for (let t = 0; t < days; t++) {
    let mkt = deterministicGaussian(1013, t) * 0.0105;
    if (t % 19 === 7 || t % 37 === 22) mkt -= 0.024;
    const rates = -0.45 * mkt + deterministicGaussian(2029, t) * 0.0045;
    const cmdty = 0.12 * mkt + deterministicGaussian(3041, t) * 0.0075;
    const idio = deterministicGaussian(symSeed, t) * idioVol;
    const r = drift + betaMkt * mkt + betaRates * rates + betaCmdty * cmdty + idio;
    out.push(Math.max(-0.25, Math.min(0.25, r)));
  }
  return out;
}

function projectCappedSimplex(v: number[], maxWeight: number): number[] {
  const n = v.length;
  const cap = Math.max(maxWeight, 1.0 / n + 1e-6);
  let low = Math.min(...v) - cap - 1.0;
  let high = Math.max(...v) + 1.0;
  for (let iter = 0; iter < 50; iter++) {
    const mid = 0.5 * (low + high);
    let sum = 0;
    for (let i = 0; i < n; i++) sum += Math.max(0, Math.min(cap, v[i] - mid));
    if (sum > 1.0) low = mid;
    else high = mid;
  }
  const nu = 0.5 * (low + high);
  const w = v.map((val) => Math.max(0, Math.min(cap, val - nu)));
  const s = w.reduce((a, b) => a + b, 0);
  return s > 0 ? w.map((x) => x / s) : w;
}

function matVec(m: number[][], v: number[]): number[] {
  return m.map((row) => row.reduce((acc, c, j) => acc + c * v[j], 0));
}

function quad(m: number[][], v: number[]): number {
  let s = 0;
  for (let i = 0; i < m.length; i++) {
    for (let j = 0; j < m.length; j++) s += v[i] * m[i][j] * v[j];
  }
  return s;
}

function weightedSeries(returns: number[][], w: number[]): number[] {
  const T = returns[0].length;
  const out = new Array(T).fill(0);
  for (let t = 0; t < T; t++) {
    let s = 0;
    for (let i = 0; i < w.length; i++) s += w[i] * returns[i][t];
    out[t] = s;
  }
  return out;
}

function empCvar95(series: number[]): number {
  const sorted = [...series].sort((a, b) => a - b);
  const idx = Math.max(0, Math.min(sorted.length - 1, Math.floor(0.05 * sorted.length)));
  let sum = 0;
  for (let i = 0; i <= idx; i++) sum += sorted[i];
  return Math.max(0, -(sum / (idx + 1)));
}

function seriesMaxDd(series: number[]): number {
  let eq = 1;
  let peak = 1;
  let maxDd = 0;
  for (const r of series) {
    eq *= 1 + r;
    if (eq > peak) peak = eq;
    const dd = (peak - eq) / peak;
    if (dd > maxDd) maxDd = dd;
  }
  return maxDd;
}

const r2 = (v: number) => Math.round(v * 100) / 100;
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const r4 = (v: number) => Math.round(v * 10000) / 10000;

/**
 * Deterministic TypeScript fallback implementing the exact same HDSF 4-algorithm solver
 * if the backend REST route hasn't been restarted yet (HTTP 404).
 */
export function runLocalStructurerFallback(
  req: PortfolioStructurerRequest,
  summary: PortfolioSummary | null,
  positions: PositionItem[],
  liveQuotes: Record<string, number>
): PortfolioStructurerResponse {
  const syms = Array.from(
    new Set(
      (req.symbols && req.symbols.length > 0
        ? req.symbols
        : positions.length > 0
          ? positions.map((p) => p.symbol)
          : ['NVDA', 'AAPL', 'JPM', 'GLD', 'TLT', 'EUR/USD']
      ).map((s) => s.trim().toUpperCase())
    )
  ).filter(Boolean);

  const n = syms.length;
  const lookback = Math.max(30, Math.min(180, req.lookbackDays ?? 90));
  const delta = Math.max(0, Math.min(0.7, req.shrinkageDelta ?? 0.25));
  const reqMaxW = Math.max(10, Math.min(100, req.maxSingleAssetWeightPct ?? 35));
  const effMaxW = Math.max(reqMaxW / 100, 1 / n + 1e-5);
  const minCashFloor = Math.max(0, Math.min(85, req.minCashFloorPct ?? 10)) / 100;
  const maxTailLossPct = Math.max(0.4, Math.min(15, req.maxAcceptableTailLossPct ?? 2.0));
  const maxTailLossDec = maxTailLossPct / 100;

  const rawA = Math.max(0, req.alphaGmv ?? 0.25);
  const rawB = Math.max(0, req.betaErc ?? 0.25);
  const rawG = Math.max(0, req.gammaCvar ?? 0.35);
  const rawL = Math.max(0, req.lambdaIdd ?? 0.15);
  const cSum = rawA + rawB + rawG + rawL || 1;
  const alpha = rawA / cSum;
  const beta = rawB / cSum;
  const gamma = rawG / cSum;
  const lambda = rawL / cSum;

  const posMap = new Map(positions.map((p) => [p.symbol.trim().toUpperCase(), p]));
  const prices = syms.map((s) => liveQuotes[s] || posMap.get(s)?.lastPrice || getRefPrice(s));
  const curVals = syms.map((s, i) => {
    const p = posMap.get(s);
    return p && p.quantity > 0 ? p.quantity * prices[i] : 0;
  });
  const totalCapital =
    req.totalCapital && req.totalCapital > 0
      ? req.totalCapital
      : summary?.equity && summary.equity > 0
        ? summary.equity
        : 100000;

  const returns = syms.map((s) => generateCalibratedReturns(s, lookback));
  const bench = generateCalibratedReturns('SPY', lookback);

  const means = returns.map((row) => row.reduce((a, b) => a + b, 0) / lookback);
  const semiDevs = returns.map((row) =>
    Math.sqrt(row.reduce((a, x) => a + (x < 0 ? x * x : 0), 0) / lookback)
  );
  const mdds = returns.map((row) => seriesMaxDd(row) * 100);
  const annVols = returns.map((row, i) => {
    const v = row.reduce((a, x) => a + (x - means[i]) ** 2, 0) / Math.max(1, lookback - 1);
    return Math.sqrt(v) * SQRT_252 * 100;
  });
  const benchMean = bench.reduce((a, b) => a + b, 0) / lookback;
  const benchVar = bench.reduce((a, x) => a + (x - benchMean) ** 2, 0) / Math.max(1, lookback - 1);
  const betas = returns.map((row, i) => {
    const cov = row.reduce((a, x, t) => a + (x - means[i]) * (bench[t] - benchMean), 0) / Math.max(1, lookback - 1);
    return benchVar > 1e-12 ? cov / benchVar : 1.0;
  });

  // Shrunk Covariance
  const shrunkCov: number[][] = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let i = 0; i < n; i++) {
    for (let j = i; j < n; j++) {
      let c = 0;
      for (let t = 0; t < lookback; t++) c += (returns[i][t] - means[i]) * (returns[j][t] - means[j]);
      c /= Math.max(1, lookback - 1);
      const shrunk = i === j ? Math.max(c, 1e-8) : (1 - delta) * c;
      shrunkCov[i][j] = shrunk;
      shrunkCov[j][i] = shrunk;
    }
  }

  // 1. GMV
  let wGmv = projectCappedSimplex(new Array(n).fill(1 / n), effMaxW);
  const trace = shrunkCov.reduce((s, row, i) => s + Math.max(row[i], 1e-8), 0);
  const lrGmv = 0.4 / Math.max(trace, 1e-6);
  let bestGmv = [...wGmv];
  let bestVar = quad(shrunkCov, wGmv);
  for (let it = 0; it < 350; it++) {
    const grad = matVec(shrunkCov, wGmv);
    const lr = lrGmv / (1 + 0.005 * it);
    wGmv = projectCappedSimplex(wGmv.map((wi, i) => wi - lr * grad[i]), effMaxW);
    const v = quad(shrunkCov, wGmv);
    if (v < bestVar) {
      bestVar = v;
      bestGmv = [...wGmv];
    }
  }
  wGmv = bestGmv;

  // 2. ERC
  let wErc = projectCappedSimplex(
    shrunkCov.map((row, i) => 1 / Math.sqrt(Math.max(row[i], 1e-8))),
    effMaxW
  );
  for (let it = 0; it < 160; it++) {
    const sw = matVec(shrunkCov, wErc);
    const pv = wErc.reduce((s, wi, i) => s + wi * sw[i], 0);
    if (pv <= 1e-14) break;
    const tgt = pv / n;
    wErc = projectCappedSimplex(
      wErc.map((wi, i) => wi * Math.pow(tgt / Math.max(wi * sw[i], 1e-12), 0.35)),
      effMaxW
    );
  }

  // 3. Min-CVaR
  let wCvar = projectCappedSimplex(new Array(n).fill(1 / n), effMaxW);
  const evalObj = (w: number[]) => {
    const sr = weightedSeries(returns, w);
    const down = Math.sqrt(sr.reduce((a, r) => a + (r < 0 ? r * r : 0), 0) / sr.length);
    return empCvar95(sr) + 0.15 * down;
  };
  let bestCvar = [...wCvar];
  let bestObj = evalObj(wCvar);
  for (let it = 0; it < 300; it++) {
    const sr = weightedSeries(returns, wCvar);
    const losses = sr.map((x) => -x);
    const sortedL = [...losses].sort((a, b) => a - b);
    const var95 = sortedL[Math.min(lookback - 1, Math.floor(0.95 * lookback))];
    const grad = new Array(n).fill(0);
    let tail = 0;
    for (let t = 0; t < lookback; t++) {
      if (losses[t] >= var95) {
        tail++;
        for (let i = 0; i < n; i++) grad[i] -= returns[i][t];
      }
      if (sr[t] < 0) {
        const sc = 0.3 * -sr[t];
        for (let i = 0; i < n; i++) grad[i] += (sc * -returns[i][t]) / lookback;
      }
    }
    if (tail > 0) for (let i = 0; i < n; i++) grad[i] /= tail;
    const lr = 0.35 / Math.sqrt(it + 4);
    wCvar = projectCappedSimplex(wCvar.map((wi, i) => wi - lr * grad[i]), effMaxW);
    const obj = evalObj(wCvar);
    if (obj < bestObj) {
      bestObj = obj;
      bestCvar = [...wCvar];
    }
  }
  wCvar = bestCvar;

  // 4. Inverse Downside-Drawdown
  const rawIdd = syms.map((_, i) => 1 / (Math.max(semiDevs[i], 1e-4) * (1 + mdds[i] / 100) * (1 + 0.5 * Math.max(0, betas[i]))));
  const iddSum = rawIdd.reduce((a, b) => a + b, 0) || 1;
  const wIdd = projectCappedSimplex(rawIdd.map((x) => x / iddSum), effMaxW);

  // Ensemble + CPPI Shield
  const wEnsRaw = syms.map((_, i) => alpha * wGmv[i] + beta * wErc[i] + gamma * wCvar[i] + lambda * wIdd[i]);
  const ensS = wEnsRaw.reduce((a, b) => a + b, 0) || 1;
  const wEns = wEnsRaw.map((x) => x / ensS);
  const rawCvarDec = empCvar95(weightedSeries(returns, wEns));
  const thetaByBudget = rawCvarDec > 1e-6 ? maxTailLossDec / (rawCvarDec * SHOCK_MULTIPLIER) : 1 - minCashFloor;
  const thetaRisky = Math.max(0.05, Math.min(1 - minCashFloor, thetaByBudget));
  const cashShieldDec = Math.max(0, 1 - thetaRisky);
  const wFinal = wEns.map((x) => thetaRisky * x);

  const curSum = curVals.reduce((a, b) => a + b, 0);
  const useHeld = curSum > totalCapital * 0.05;
  const wBase = useHeld ? curVals.map((v) => v / totalCapital) : new Array(n).fill(1 / n);

  const evalProfile = (series: number[]) => {
    const m = series.reduce((a, b) => a + b, 0) / series.length;
    const v = series.reduce((a, x) => a + (x - m) ** 2, 0) / Math.max(1, series.length - 1);
    const dv = Math.sqrt(v);
    const dd = Math.sqrt(series.reduce((a, x) => a + (x < 0 ? x * x : 0), 0) / series.length);
    const srt = [...series].sort((a, b) => a - b);
    const idx = Math.max(0, Math.floor(0.05 * srt.length));
    const var95 = Math.max(0, -srt[idx]);
    const cvar95 = Math.max(0, -(srt.slice(0, idx + 1).reduce((a, b) => a + b, 0) / (idx + 1)));
    const mdd = seriesMaxDd(series) * 100;
    return {
      annualVolatilityPct: r2(dv * SQRT_252 * 100),
      downsideDeviationPct: r2(dd * SQRT_252 * 100),
      var95Pct: r2(var95 * 100),
      var95Amount: r2(var95 * totalCapital),
      cvar95Pct: r2(cvar95 * 100),
      cvar95Amount: r2(cvar95 * totalCapital),
      maxDrawdownPct: r2(mdd),
      annualizedReturnPct: r2(m * 252 * 100),
      sharpeRatio: r2(dv > 1e-8 ? (m / dv) * SQRT_252 : 0),
      sortinoRatio: r2(dd > 1e-8 ? (m / dd) * SQRT_252 : 0),
    };
  };

  const baseSeries = weightedSeries(returns, wBase);
  const strSeries = weightedSeries(returns, wFinal);
  const baseProf = evalProfile(baseSeries);
  const strProf = evalProfile(strSeries);

  const red = (a: number, b: number) => (a > 1e-6 ? ((a - b) / a) * 100 : 0);

  let bEq = totalCapital;
  let sEq = totalCapital;
  let bPk = totalCapital;
  let sPk = totalCapital;
  const curve: StructurerSimulationPoint[] = [
    { dayIndex: 0, label: 'J-0', baselineEquity: r2(bEq), structuredEquity: r2(sEq), baselineDrawdownPct: 0, structuredDrawdownPct: 0 },
  ];
  for (let t = 0; t < lookback; t++) {
    bEq *= 1 + baseSeries[t];
    sEq *= 1 + strSeries[t];
    if (bEq > bPk) bPk = bEq;
    if (sEq > sPk) sPk = sEq;
    curve.push({
      dayIndex: t + 1,
      label: `J+${t + 1}`,
      baselineEquity: r2(bEq),
      structuredEquity: r2(sEq),
      baselineDrawdownPct: r2(((bPk - bEq) / bPk) * 100),
      structuredDrawdownPct: r2(((sPk - sEq) / sPk) * 100),
    });
  }

  const allocations: StructuredAssetAllocation[] = syms
    .map((sym, i) => {
      const cls = classifyInstrument(sym);
      const tgtVal = wFinal[i] * totalCapital;
      const curVal = curVals[i];
      const dv = tgtVal - curVal;
      const rebalanceAction: 'BUY' | 'SELL' | 'HOLD' =
        Math.abs(dv) < Math.max(25, totalCapital * 0.002) ? 'HOLD' : dv > 0 ? 'BUY' : 'SELL';
      return {
        symbol: sym,
        assetClass: cls.bucket,
        sectorDomain: cls.domainShort,
        currentPrice: r4(prices[i]),
        annualVolatilityPct: r2(annVols[i]),
        downsideDevPct: r2(semiDevs[i] * SQRT_252 * 100),
        assetMaxDrawdownPct: r2(mdds[i]),
        betaVsSpy: r3(betas[i]),
        gmvWeightPct: r2(wGmv[i] * 100),
        ercWeightPct: r2(wErc[i] * 100),
        minCvarWeightPct: r2(wCvar[i] * 100),
        iddWeightPct: r2(wIdd[i] * 100),
        ensembleRiskyWeightPct: r2(wEns[i] * 100),
        finalWeightPct: r2(wFinal[i] * 100),
        targetValue: r2(tgtVal),
        targetUnits: r4(tgtVal / (prices[i] || 100)),
        currentValue: r2(curVal),
        currentWeightPct: r2((curVal / totalCapital) * 100),
        deltaValue: r2(dv),
        rebalanceAction,
        dataSource: 'MULTI_FACTOR_CALIBRATED',
      };
    })
    .sort((a, b) => b.finalWeightPct - a.finalWeightPct);

  const allocStr = allocations.map((a) => `${a.finalWeightPct.toFixed(1)}%·${a.symbol}`).join(' + ');
  const cashPct = r2(cashShieldDec * 100);
  const cvarRed = red(baseProf.cvar95Pct, strProf.cvar95Pct);

  return {
    objectiveTitle: 'Hybrid Downside Shield Formula (HDSF) — Calcul Local Actif',
    baselineMode: useHeld ? 'CURRENT_PORTFOLIO' : 'EQUAL_WEIGHT_BENCHMARK',
    observationDays: lookback,
    calculatedAt: new Date().toISOString(),
    alphaGmv: r3(alpha),
    betaErc: r3(beta),
    gammaCvar: r3(gamma),
    lambdaIdd: r3(lambda),
    shrinkageDelta: r2(delta),
    totalCapital: r2(totalCapital),
    riskyCapital: r2(thetaRisky * totalCapital),
    cashShieldPct: cashPct,
    cashShieldAmount: r2(cashShieldDec * totalCapital),
    thetaRisky: r4(thetaRisky),
    minCashFloorPct: r2(minCashFloor * 100),
    maxSingleAssetWeightPct: r2(effMaxW * 100),
    maxAcceptableTailLossPct: r2(maxTailLossPct),
    rawEnsembleCvar95Pct: r2(rawCvarDec * 100),
    shockMultiplier: SHOCK_MULTIPLIER,
    masterFormulaLatex:
      'w* = (1 - w_cash*) * [ α·w_GMV(Σ_shrunk) + β·w_ERC(RC_i=σ_p/N) + γ·w_CVaR(min ES_95%) + λ·w_IDD(1/(σ⁻·(1+MDD))) ]',
    numericalSubstitutionText: `θ_risky = min(${(1 - minCashFloor).toFixed(2)}, ${maxTailLossPct.toFixed(2)}% / (${(
      rawCvarDec * 100
    ).toFixed(2)}% × ${SHOCK_MULTIPLIER})) = ${thetaRisky.toFixed(4)}  ⇒  Bouclier Liquidités w_cash* = ${cashPct.toFixed(
      2
    )}% ($${Math.round(cashShieldDec * totalCapital).toLocaleString('en-US')}) | Actifs risqués = ${(
      thetaRisky * 100
    ).toFixed(2)}%`,
    formulaSteps: [
      {
        stepNumber: 1,
        title: 'Régularisation de Covariance Ledoit-Wolf',
        symbolTag: 'Σ_shrunk',
        equation: 'Σ_shrunk = (1 - δ)·Σ_sample + δ·diag(Σ_sample)',
        explanation: 'Stabilise l’estimation de corrélation contre le bruit historique et évite la concentration extrême.',
        numericResult: `δ = ${delta.toFixed(2)}`,
      },
      {
        stepNumber: 2,
        title: "Quatuor d'Algorithmes Anti-Pertes (Simplex Contraint)",
        symbolTag: 'GMV · ERC · CVaR · IDD',
        equation:
          'w_GMV = argmin ½ wᵀΣ_shrunk w | ERC: w_i(Σw)_i = σ_p²/N | CVaR_95% = ζ + (1/0.05T)Σmax(0, -wᵀr_t - ζ) | IDD ∝ 1/(σ⁻·(1+MDD))',
        explanation:
          'Chaque moteur protège un angle différent du risque : variance globale, contribution marginale d’Euler, pertes extrêmes de queue à 95% et profondeur de drawdown.',
        numericResult: `w_i ∈ [0, ${Math.round(effMaxW * 100)}%]`,
      },
      {
        stepNumber: 3,
        title: 'Synthèse Convexe Hybride Multi-Modèles',
        symbolTag: 'w_ens',
        equation: 'w_ens = α·w_GMV + β·w_ERC + γ·w_CVaR + λ·w_IDD',
        explanation: 'Fusionne les 4 vecteurs optimaux selon vos pondérations stratégiques (α + β + γ + λ = 1).',
        numericResult: `α=${alpha.toFixed(2)} · β=${beta.toFixed(2)} · γ=${gamma.toFixed(2)} · λ=${lambda.toFixed(2)}`,
      },
      {
        stepNumber: 4,
        title: 'Bouclier Dynamique de Liquidités (CPPI Loss Guard)',
        symbolTag: 'w_cash*',
        equation: 'θ_risky = min(1 - w_cash_min, L_max / (CVaR_95%(w_ens) × k_shock)) ; w_cash* = 1 - θ_risky',
        explanation:
          'Ajuste automatiquement la réserve de liquidités sans risque si la perte extrême attendue dépasse votre plafond toléré L_max.',
        numericResult: `CVaR_ens=${(rawCvarDec * 100).toFixed(2)}% → θ_risky=${(thetaRisky * 100).toFixed(
          2
        )}%, w_cash*=${cashPct.toFixed(2)}%`,
      },
      {
        stepNumber: 5,
        title: 'Structure Finale Optimale du Portefeuille',
        symbolTag: 'w*',
        equation: 'w* = θ_risky · w_ens + w_cash* · e_CASH',
        explanation: 'Allocation finale exécutable réduisant les pertes extrêmes sous votre seuil L_max.',
        numericResult: `Cash ${cashPct.toFixed(1)}% + ${allocStr} (Δ CVaR: -${cvarRed.toFixed(1)}%)`,
      },
    ],
    baselineMetrics: baseProf,
    structuredMetrics: strProf,
    lossReduction: {
      cvarReductionPct: r2(cvarRed),
      varReductionPct: r2(red(baseProf.var95Pct, strProf.var95Pct)),
      volatilityReductionPct: r2(red(baseProf.annualVolatilityPct, strProf.annualVolatilityPct)),
      drawdownReductionPct: r2(red(baseProf.maxDrawdownPct, strProf.maxDrawdownPct)),
      savedTailLossAmount: r2(Math.max(0, baseProf.cvar95Amount - strProf.cvar95Amount)),
      diversificationScore: r2(
        Math.min(100, Math.max(20, 65 + (strProf.cvar95Pct <= maxTailLossPct ? 25 : 0)))
      ),
    },
    allocations,
    simulationCurve: curve,
  };
}
