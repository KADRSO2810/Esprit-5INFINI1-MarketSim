import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Shield,
  ShieldCheck,
  Sparkles,
  TrendingDown,
  Sliders,
  Calculator,
  RefreshCw,
  Plus,
  X,
  ArrowUpRight,
  Activity,
  Briefcase,
  Wallet,
  PieChart,
  Layers,
  Zap,
} from 'lucide-react';
import { AppShell } from '../components/layout/AppShell';
import { OrderModal } from '../components/OrderModal';
import { PortfolioDiversificationChart } from '../components/PortfolioDiversificationChart';
import {
  PageTransition,
  MotionStagger,
  MotionItem,
  StatCard,
  AnimatedNumber,
  AnimatedTabs,
  AssetLogo,
  OrbitalSpinner,
  MathFormula,
  useToast,
} from '../components/ui';
import { StructurerMathSection } from '../components/structurer/StructurerMathSection';
import { useTheme } from '../context/ThemeContext';
import {
  getPortfolioSummary,
  getPositions,
  applyStructurerToWallet,
  PortfolioSummary,
  PositionItem,
} from '../api/trading';
import { getLastQuotes } from '../api/market';
import {
  PortfolioStructurerRequest,
  PortfolioStructurerResponse,
  StructuredAssetAllocation,
  runPortfolioStructurer,
} from '../api/structurer';
import { runLocalStructurerFallback } from '../utils/structurerEngine';

interface StructurerPreset {
  id: string;
  label: string;
  subtitle: string;
  badge: string;
  badgeTex?: string;
  alphaGmv: number;
  betaErc: number;
  gammaCvar: number;
  lambdaIdd: number;
  minCashFloorPct: number;
  maxAcceptableTailLossPct: number;
  maxSingleAssetWeightPct: number;
  shrinkageDelta: number;
}

const STRUCTURER_PRESETS: StructurerPreset[] = [
  {
    id: 'MAX_SHIELD',
    label: 'Bouclier Anti-Pertes Max',
    subtitle: 'Priorité absolue aux queues de pertes CVaR 95% + protection Drawdown',
    badge: 'L_max 1.5%',
    badgeTex: 'L_{\\max}\\;1.5\\%',
    alphaGmv: 0.25,
    betaErc: 0.15,
    gammaCvar: 0.45,
    lambdaIdd: 0.15,
    minCashFloorPct: 15,
    maxAcceptableTailLossPct: 1.5,
    maxSingleAssetWeightPct: 30,
    shrinkageDelta: 0.30,
  },
  {
    id: 'BALANCED_HYBRID',
    label: 'Équilibre Hybride HDSF',
    subtitle: 'Fusion équilibrée des 4 moteurs quantitatifs + coussin liquidités',
    badge: 'Standard',
    alphaGmv: 0.25,
    betaErc: 0.25,
    gammaCvar: 0.35,
    lambdaIdd: 0.15,
    minCashFloorPct: 10,
    maxAcceptableTailLossPct: 2.0,
    maxSingleAssetWeightPct: 35,
    shrinkageDelta: 0.25,
  },
  {
    id: 'RISK_PARITY_CVAR',
    label: 'Parité de Risque & Tail Guard',
    subtitle: 'Égalise la contribution de risque (Euler) + filtre CVaR extrême',
    badge: 'ERC + CVaR',
    alphaGmv: 0.10,
    betaErc: 0.45,
    gammaCvar: 0.35,
    lambdaIdd: 0.10,
    minCashFloorPct: 8,
    maxAcceptableTailLossPct: 2.5,
    maxSingleAssetWeightPct: 40,
    shrinkageDelta: 0.20,
  },
  {
    id: 'DRAWDOWN_FORTRESS',
    label: 'Forteresse Anti-Drawdown',
    subtitle: 'Surpondère les actifs faible bêta & faible semi-déviation baissière',
    badge: 'DD Guard',
    alphaGmv: 0.20,
    betaErc: 0.20,
    gammaCvar: 0.20,
    lambdaIdd: 0.40,
    minCashFloorPct: 12,
    maxAcceptableTailLossPct: 1.8,
    maxSingleAssetWeightPct: 35,
    shrinkageDelta: 0.25,
  },
];

const QUICK_UNIVERSE_SYMBOLS = [
  'NVDA',
  'AAPL',
  'MSFT',
  'AMZN',
  'GOOGL',
  'JPM',
  'TSLA',
  'GLD',
  'USO',
  'TLT',
  'BND',
  'EUR/USD',
  'BINANCE:BTCUSDT',
  'BINANCE:ETHUSDT',
];

const DEFENSIVE_HEDGES = ['GLD', 'TLT', 'EUR/USD'];

const fmtUsd = (v: number) =>
  `$${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const PortfolioStructurerPage: React.FC = () => {
  const { isDark } = useTheme();
  const toast = useToast();

  // Live portfolio context
  const [summary, setSummary] = useState<PortfolioSummary | null>(null);
  const [positions, setPositions] = useState<PositionItem[]>([]);
  const [liveQuotesMap, setLiveQuotesMap] = useState<Record<string, number>>({});
  const [isLocalFallback, setIsLocalFallback] = useState<boolean>(false);

  // Structurer inputs
  const [activePresetId, setActivePresetId] = useState<string>('BALANCED_HYBRID');
  const [symbols, setSymbols] = useState<string[]>([
    'NVDA',
    'AAPL',
    'JPM',
    'GLD',
    'TLT',
    'EUR/USD',
  ]);
  const [customSymbolInput, setCustomSymbolInput] = useState<string>('');
  const [alphaGmv, setAlphaGmv] = useState<number>(0.25);
  const [betaErc, setBetaErc] = useState<number>(0.25);
  const [gammaCvar, setGammaCvar] = useState<number>(0.35);
  const [lambdaIdd, setLambdaIdd] = useState<number>(0.15);
  const [minCashFloorPct, setMinCashFloorPct] = useState<number>(10);
  const [maxAcceptableTailLossPct, setMaxAcceptableTailLossPct] = useState<number>(2.0);
  const [maxSingleAssetWeightPct, setMaxSingleAssetWeightPct] = useState<number>(35);
  const [shrinkageDelta, setShrinkageDelta] = useState<number>(0.25);

  // Results & UI state
  const [result, setResult] = useState<PortfolioStructurerResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [applyingToWallet, setApplyingToWallet] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [curveMode, setCurveMode] = useState<'equity' | 'drawdown'>('drawdown');
  const [activeResultTab, setActiveResultTab] = useState<'formula' | 'matrix' | 'donut'>('formula');

  // Direct execution modal state
  const [orderModalState, setOrderModalState] = useState<{
    isOpen: boolean;
    symbol: string;
    side: 'BUY' | 'SELL';
    price: number | null;
    qty: number | null;
  }>({
    isOpen: false,
    symbol: 'AAPL',
    side: 'BUY',
    price: null,
    qty: null,
  });

  const shouldUseFallback = (err: unknown): boolean => {
    const e = err as { response?: { status?: number; data?: { message?: string } }; message?: string };
    const status = e?.response?.status;
    const msg = String(e?.response?.data?.message || e?.message || '').toLowerCase();
    return status === 404 || status === 405 || !e?.response || msg.includes('no static resource');
  };

  const executeStructurer = useCallback(
    async (overrideReq?: Partial<PortfolioStructurerRequest>) => {
      setLoading(true);
      setError(null);
      const req: PortfolioStructurerRequest = {
        symbols,
        alphaGmv,
        betaErc,
        gammaCvar,
        lambdaIdd,
        minCashFloorPct,
        maxAcceptableTailLossPct,
        maxSingleAssetWeightPct,
        shrinkageDelta,
        lookbackDays: 90,
        ...overrideReq,
      };
      try {
        const res = await runPortfolioStructurer(req, 0);
        setIsLocalFallback(false);
        setResult(res);
      } catch (err: unknown) {
        if (shouldUseFallback(err)) {
          const fallbackRes = runLocalStructurerFallback(req, summary, positions, liveQuotesMap);
          setIsLocalFallback(true);
          setResult(fallbackRes);
          setError(null);
        } else {
          const msg =
            (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
            'Erreur lors du calcul du structureur quantitatif.';
          setError(msg);
          toast.error('Erreur Structureur', msg);
        }
      } finally {
        setLoading(false);
      }
    },
    [
      symbols,
      alphaGmv,
      betaErc,
      gammaCvar,
      lambdaIdd,
      minCashFloorPct,
      maxAcceptableTailLossPct,
      maxSingleAssetWeightPct,
      shrinkageDelta,
      summary,
      positions,
      liveQuotesMap,
      toast,
    ]
  );

  // Initial load: fetch portfolio and run structurer once
  useEffect(() => {
    let active = true;
    const init = async () => {
      let curSum: PortfolioSummary | null = null;
      let curPos: PositionItem[] = [];
      const quotesMap: Record<string, number> = {};
      try {
        const [sumRes, posRes, lastQuotes] = await Promise.all([
          getPortfolioSummary(0).catch(() => null),
          getPositions(0).catch(() => [] as PositionItem[]),
          getLastQuotes().catch(() => []),
        ]);
        if (!active) return;
        curSum = sumRes;
        curPos = posRes;
        for (const q of lastQuotes) {
          if (q?.symbol && Number(q.price) > 0) {
            quotesMap[q.symbol.trim().toUpperCase()] = Number(q.price);
          }
        }
        setSummary(sumRes);
        setPositions(posRes);
        setLiveQuotesMap(quotesMap);

        const heldSyms = posRes
          .filter((p) => Number(p.quantity) > 0)
          .map((p) => p.symbol.toUpperCase());
        const initialUniverse =
          heldSyms.length >= 2
            ? Array.from(new Set([...heldSyms, ...DEFENSIVE_HEDGES]))
            : ['NVDA', 'AAPL', 'JPM', 'GLD', 'TLT', 'EUR/USD'];

        setSymbols(initialUniverse);
        const initReq: PortfolioStructurerRequest = {
          symbols: initialUniverse,
          alphaGmv: 0.25,
          betaErc: 0.25,
          gammaCvar: 0.35,
          lambdaIdd: 0.15,
          minCashFloorPct: 10,
          maxAcceptableTailLossPct: 2.0,
          maxSingleAssetWeightPct: 35,
          shrinkageDelta: 0.25,
          lookbackDays: 90,
        };
        try {
          const res = await runPortfolioStructurer(initReq, 0);
          if (active) {
            setIsLocalFallback(false);
            setResult(res);
          }
        } catch (err: unknown) {
          if (active) {
            if (shouldUseFallback(err)) {
              setIsLocalFallback(true);
              setResult(runLocalStructurerFallback(initReq, curSum, curPos, quotesMap));
            } else {
              setError('Impossible d’initialiser le structureur de portefeuille.');
            }
          }
        }
      } catch {
        if (active) {
          setError('Impossible d’initialiser le structureur de portefeuille.');
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    init();
    return () => {
      active = false;
    };
  }, []);

  const applyPreset = (preset: StructurerPreset) => {
    setActivePresetId(preset.id);
    setAlphaGmv(preset.alphaGmv);
    setBetaErc(preset.betaErc);
    setGammaCvar(preset.gammaCvar);
    setLambdaIdd(preset.lambdaIdd);
    setMinCashFloorPct(preset.minCashFloorPct);
    setMaxAcceptableTailLossPct(preset.maxAcceptableTailLossPct);
    setMaxSingleAssetWeightPct(preset.maxSingleAssetWeightPct);
    setShrinkageDelta(preset.shrinkageDelta);
    executeStructurer({
      alphaGmv: preset.alphaGmv,
      betaErc: preset.betaErc,
      gammaCvar: preset.gammaCvar,
      lambdaIdd: preset.lambdaIdd,
      minCashFloorPct: preset.minCashFloorPct,
      maxAcceptableTailLossPct: preset.maxAcceptableTailLossPct,
      maxSingleAssetWeightPct: preset.maxSingleAssetWeightPct,
      shrinkageDelta: preset.shrinkageDelta,
    });
  };

  const toggleSymbol = (sym: string) => {
    const clean = sym.trim().toUpperCase();
    setSymbols((prev) => {
      if (prev.includes(clean)) {
        if (prev.length <= 2) {
          toast.warning('Univers minimum', 'Conservez au moins 2 actifs pour optimiser la diversification.');
          return prev;
        }
        return prev.filter((s) => s !== clean);
      }
      return [...prev, clean];
    });
  };

  const handleAddCustomSymbol = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = customSymbolInput.trim().toUpperCase();
    if (!clean) return;
    if (!symbols.includes(clean)) {
      setSymbols((prev) => [...prev, clean]);
    }
    setCustomSymbolInput('');
  };

  const handleLoadHeldPortfolio = () => {
    const heldSyms = positions
      .filter((p) => Number(p.quantity) > 0)
      .map((p) => p.symbol.toUpperCase());
    if (heldSyms.length === 0) {
      toast.info('Portefeuille 100% Cash', 'Aucune position ouverte détectée — utilisation du panier multi-actifs défensif.');
      const fallback = ['NVDA', 'AAPL', 'JPM', 'GLD', 'TLT', 'EUR/USD'];
      setSymbols(fallback);
      executeStructurer({ symbols: fallback });
      return;
    }
    const next = Array.from(new Set(heldSyms));
    setSymbols(next);
    executeStructurer({ symbols: next });
  };

  const handleAddDefensiveHedges = () => {
    const merged = Array.from(new Set([...symbols, ...DEFENSIVE_HEDGES]));
    setSymbols(merged);
    executeStructurer({ symbols: merged });
  };

  const handleApplyToWalletCards = async () => {
    try {
      setApplyingToWallet(true);
      const deck = await applyStructurerToWallet(
        {
          symbols,
          alphaGmv,
          betaErc,
          gammaCvar,
          lambdaIdd,
          minCashFloorPct,
          maxAcceptableTailLossPct,
          maxSingleAssetWeightPct,
          shrinkageDelta,
          lookbackDays: 90,
        },
        0
      );
      toast.success(
        'Cartes du portefeuille alimentées',
        `$${deck.allocatedCardsTotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} répartis sous contraintes Risque & bouclier ${deck.cashShieldPct.toFixed(1)}%.`
      );
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Impossible d’alimenter les cartes du portefeuille.';
      toast.error('Erreur Portefeuille', msg);
    } finally {
      setApplyingToWallet(false);
    }
  };

  const rawBlendSum = alphaGmv + betaErc + gammaCvar + lambdaIdd || 1;
  const normAlpha = (alphaGmv / rawBlendSum) * 100;
  const normBeta = (betaErc / rawBlendSum) * 100;
  const normGamma = (gammaCvar / rawBlendSum) * 100;
  const normLambda = (lambdaIdd / rawBlendSum) * 100;

  // Synthetic target portfolio objects so PortfolioDiversificationChart renders target donut cleanly
  const targetSummary = useMemo<PortfolioSummary | null>(() => {
    if (!result) return null;
    return {
      cash: result.cashShieldAmount,
      equity: result.totalCapital,
      unrealizedPnl: 0,
      realizedPnl: 0,
      positionsCount: result.allocations.filter((a) => a.finalWeightPct > 0.1).length,
      updatedAt: result.calculatedAt,
    };
  }, [result]);

  const targetPositions = useMemo<PositionItem[]>(() => {
    if (!result) return [];
    return result.allocations
      .filter((a) => a.targetValue > 0.5)
      .map((a) => ({
        symbol: a.symbol,
        quantity: a.targetUnits,
        avgPrice: a.currentPrice,
        lastPrice: a.currentPrice,
        marketValue: a.targetValue,
        unrealizedPnl: 0,
        unrealizedPnlPercent: 0,
      }));
  }, [result]);

  const openRebalanceOrder = (alloc: StructuredAssetAllocation) => {
    const side: 'BUY' | 'SELL' = alloc.rebalanceAction === 'SELL' ? 'SELL' : 'BUY';
    const qtyDelta =
      alloc.currentPrice > 0
        ? Math.max(0.01, Math.round((Math.abs(alloc.deltaValue) / alloc.currentPrice) * 100) / 100)
        : null;
    setOrderModalState({
      isOpen: true,
      symbol: alloc.symbol,
      side,
      price: alloc.currentPrice,
      qty: qtyDelta,
    });
  };

  return (
    <AppShell
      title="Structureur de Portefeuille Anti-Pertes"
      section="Quantitative"
      badge="HDSF Engine"
      equityBadge={summary?.equity ?? result?.totalCapital ?? null}
    >
      <PageTransition className="space-y-5">
        {/* Top Hero Banner + Presets */}
        <div className="workstation-panel rounded-2xl p-5 relative overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-12 -top-12 w-64 h-64 rounded-full bg-emerald-500/10 blur-3xl"
          />
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 relative z-10">
            <div className="flex items-start gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-emerald-500/20 via-sky-500/20 to-violet-500/20 border border-emerald-400/35 flex items-center justify-center shrink-0 shadow-[0_0_24px_-6px_rgba(16,185,129,0.45)]">
                <ShieldCheck className="w-6 h-6 text-emerald-400" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[10px] font-mono uppercase tracking-wider font-bold text-emerald-400 flex items-center gap-1">
                    <Sparkles className="w-3 h-3" />
                    Optimisation Convexe Multi-Algorithmes
                  </span>
                  {result && (
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-300 border border-sky-500/30">
                      Fenêtre {result.observationDays}j ·{' '}
                      {result.baselineMode === 'CURRENT_PORTFOLIO' ? (
                        'Comparé à votre portefeuille actuel'
                      ) : (
                        <>
                          Comparé au benchmark équipondéré <MathFormula tex="1/N" />
                        </>
                      )}
                    </span>
                  )}
                  {isLocalFallback && (
                    <span
                      className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30"
                      title="Le solveur quantitatif HDSF local assure un calcul instantané."
                    >
                      Mode Calcul Local Actif
                    </span>
                  )}
                </div>
                <h1 className="text-lg sm:text-xl font-bold text-white tracking-tight mt-0.5">
                  Structureur Quantitatif à Minimisation des Pertes (HDSF)
                </h1>
                <p className="text-xs text-slate-400 mt-0.5 max-w-3xl">
                  Combine <strong className="text-sky-300">Minimum Variance (Ledoit-Wolf)</strong>,{' '}
                  <strong className="text-violet-300">Risk Parity (Euler)</strong>,{' '}
                  <strong className="text-emerald-300">Min-CVaR 95%</strong> et{' '}
                  <strong className="text-amber-300">Parité Drawdown</strong> avec un{' '}
                  <strong className="text-white">Bouclier Liquidités CPPI</strong> afin de réduire les pertes extrêmes sous votre plafond{' '}
                  <MathFormula tex="L_{\max}" className="text-emerald-400 font-semibold" />.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleLoadHeldPortfolio}
                className="px-3 py-2 rounded-xl bg-[#101A2B] hover:bg-[#192841] border border-subtle text-xs font-semibold text-slate-200 flex items-center gap-1.5 transition"
              >
                <Briefcase className="w-3.5 h-3.5 text-sky-400" />
                <span>Mon Portefeuille</span>
              </button>
              <button
                type="button"
                onClick={handleAddDefensiveHedges}
                className="px-3 py-2 rounded-xl bg-emerald-500/12 hover:bg-emerald-500/22 border border-emerald-500/30 text-xs font-semibold text-emerald-300 flex items-center gap-1.5 transition"
              >
                <Shield className="w-3.5 h-3.5" />
                <span>+ Hedges Anti-Crise (GLD, TLT, FX)</span>
              </button>
              <button
                type="button"
                disabled={applyingToWallet || loading}
                onClick={handleApplyToWalletCards}
                className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-emerald-500/25 to-amber-500/25 hover:from-emerald-500/35 hover:to-amber-500/35 border border-emerald-400/50 text-xs font-bold text-emerald-200 flex items-center gap-1.5 transition shadow-sm disabled:opacity-40"
              >
                <Wallet className="w-3.5 h-3.5 text-amber-300" />
                <span>{applyingToWallet ? 'Application…' : 'Alimenter les Cartes du Portefeuille'}</span>
              </button>
            </div>
          </div>

          {/* 4 Quant Presets */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5 mt-4 relative z-10">
            {STRUCTURER_PRESETS.map((preset) => {
              const active = activePresetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset)}
                  className={`relative text-left p-3 rounded-xl border transition-all ${
                    active
                      ? 'border-emerald-400/50 bg-emerald-500/10 shadow-[0_0_20px_-8px_rgba(16,185,129,0.5)]'
                      : 'border-subtle bg-[#070B14]/65 hover:border-strong'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-xs font-bold text-white">{preset.label}</span>
                    <span
                      className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded border ${
                        active
                          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40'
                          : 'bg-[#101A2B] text-slate-400 border-subtle'
                      }`}
                    >
                      {preset.badgeTex ? <MathFormula tex={preset.badgeTex} /> : preset.badge}
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-400 leading-snug">{preset.subtitle}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Main Workstation Grid: Left Configurator (4 cols) | Right Results (8 cols) */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* LEFT PANEL: Universe & Formula Coefficients */}
          <div className="xl:col-span-4 space-y-4">
            {/* Asset Universe Selector */}
            <div className="workstation-panel rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-sky-400" />
                  <h2 className="text-xs font-bold uppercase tracking-wider text-white">
                    Univers Multi-Actifs ({symbols.length})
                  </h2>
                </div>
                <span className="text-[10px] font-mono text-slate-400">Min. 2 actifs</span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {Array.from(new Set([...QUICK_UNIVERSE_SYMBOLS, ...symbols])).map((sym) => {
                  const selected = symbols.includes(sym);
                  return (
                    <button
                      key={sym}
                      type="button"
                      onClick={() => toggleSymbol(sym)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-mono font-semibold transition-all ${
                        selected
                          ? 'bg-sky-500/18 border-sky-400/50 text-white shadow-sm'
                          : 'bg-[#070B14]/60 border-subtle text-slate-400 hover:text-white'
                      }`}
                    >
                      <AssetLogo symbol={sym} size="xs" />
                      <span>{sym.replace('BINANCE:', '')}</span>
                      {selected && <X className="w-3 h-3 text-sky-300" />}
                    </button>
                  );
                })}
              </div>

              <form onSubmit={handleAddCustomSymbol} className="flex gap-2 pt-1">
                <input
                  type="text"
                  value={customSymbolInput}
                  onChange={(e) => setCustomSymbolInput(e.target.value)}
                  placeholder="Ajouter un actif (ex: SLV, MSFT, BND...)"
                  className="flex-1 px-3 py-1.5 rounded-lg bg-[#070B14] border border-subtle text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:border-sky-400"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-lg bg-[#142035] hover:bg-[#192841] border border-subtle text-xs font-semibold text-sky-300 flex items-center gap-1 transition"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Ajouter</span>
                </button>
              </form>
            </div>

            {/* Algorithm Blend Sliders */}
            <div className="workstation-panel rounded-2xl p-4 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-emerald-400" />
                  <h2 className="text-xs font-bold uppercase tracking-wider text-white">
                    Pondération des 4 Algorithmes
                  </h2>
                </div>
                <span className="text-[11px] text-emerald-400">
                  <MathFormula tex="\sum = 100\%" />
                </span>
              </div>

              {[
                {
                  key: 'alpha',
                  symbolTex: '\\alpha',
                  label: 'Minimum Variance (Ledoit-Wolf)',
                  desc: (
                    <>
                      Minimise la variance globale{' '}
                      <MathFormula tex="\mathbf{w}^{\top}\boldsymbol{\Sigma}_{\mathrm{shrunk}}\mathbf{w}" className="text-sky-300" />
                    </>
                  ),
                  val: alphaGmv,
                  norm: normAlpha,
                  setVal: setAlphaGmv,
                  color: 'text-sky-400 accent-sky-400',
                },
                {
                  key: 'beta',
                  symbolTex: '\\beta',
                  label: 'Equal Risk Contribution (Euler)',
                  desc: (
                    <>
                      Égalise la contribution marginale{' '}
                      <MathFormula tex="\mathrm{RC}_i = \sigma_p / N" className="text-violet-300" />
                    </>
                  ),
                  val: betaErc,
                  norm: normBeta,
                  setVal: setBetaErc,
                  color: 'text-violet-400 accent-violet-400',
                },
                {
                  key: 'gamma',
                  symbolTex: '\\gamma',
                  label: 'Min-CVaR 95% (Pertes Extrêmes)',
                  desc: (
                    <>
                      Écrase l’Expected Shortfall{' '}
                      <MathFormula tex="\operatorname{CVaR}_{95\%}" className="text-emerald-300" /> sur les pires 5%
                    </>
                  ),
                  val: gammaCvar,
                  norm: normGamma,
                  setVal: setGammaCvar,
                  color: 'text-emerald-400 accent-emerald-400',
                },
                {
                  key: 'lambda',
                  symbolTex: '\\lambda',
                  label: 'Parité Inverse Drawdown & Bêta',
                  desc: (
                    <>
                      Pénalise <MathFormula tex="\sigma_i^{-}" className="text-amber-300" />,{' '}
                      <MathFormula tex="\mathrm{MDD}_i" className="text-amber-300" /> &{' '}
                      <MathFormula tex="\beta_i > 0" className="text-amber-300" />
                    </>
                  ),
                  val: lambdaIdd,
                  norm: normLambda,
                  setVal: setLambdaIdd,
                  color: 'text-amber-400 accent-amber-400',
                },
              ].map((algo) => (
                <div key={algo.key} className="bg-[#070B14]/75 border border-subtle rounded-xl p-3 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-white inline-flex items-center gap-1.5">
                      <MathFormula tex={algo.symbolTex} className={algo.color.split(' ')[0]} />
                      <span className="text-slate-500">·</span>
                      <span>{algo.label}</span>
                    </span>
                    <span className={`text-xs font-mono font-bold tabular-nums ${algo.color.split(' ')[0]}`}>
                      {algo.norm.toFixed(0)}%
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-400 leading-relaxed">{algo.desc}</p>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    value={algo.val}
                    onChange={(e) => {
                      setActivePresetId('CUSTOM');
                      algo.setVal(parseFloat(e.target.value));
                    }}
                    className={`w-full cursor-pointer ${algo.color.split(' ')[1]}`}
                  />
                </div>
              ))}

              {/* Loss-Shield Constraints */}
              <div className="pt-2 border-t border-subtle space-y-3">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-300 font-semibold inline-flex items-center gap-1">
                    <span>Plafond Perte Extrême</span>
                    <MathFormula tex="L_{\max}" className="text-emerald-400" />
                    <span className="text-slate-400">(CVaR 95%)</span>
                  </span>
                  <span className="font-mono font-bold text-emerald-400">{maxAcceptableTailLossPct.toFixed(1)}%</span>
                </div>
                <input
                  type="range"
                  min="0.5"
                  max="8.0"
                  step="0.25"
                  value={maxAcceptableTailLossPct}
                  onChange={(e) => {
                    setActivePresetId('CUSTOM');
                    setMaxAcceptableTailLossPct(parseFloat(e.target.value));
                  }}
                  className="w-full accent-emerald-400 cursor-pointer"
                />

                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-300 font-semibold inline-flex items-center gap-1">
                    <span>Coussin Liquidités Min</span>
                    <MathFormula tex="w_{\mathrm{cash},\min}" className="text-sky-400" />
                  </span>
                  <span className="font-mono font-bold text-sky-400">{minCashFloorPct}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="70"
                  step="5"
                  value={minCashFloorPct}
                  onChange={(e) => {
                    setActivePresetId('CUSTOM');
                    setMinCashFloorPct(parseInt(e.target.value, 10));
                  }}
                  className="w-full accent-sky-400 cursor-pointer"
                />

                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-300 font-semibold inline-flex items-center gap-1">
                    <span>Plafond Max / Actif</span>
                    <MathFormula tex="w_{\max}" className="text-amber-400" />
                  </span>
                  <span className="font-mono font-bold text-amber-400">{maxSingleAssetWeightPct}%</span>
                </div>
                <input
                  type="range"
                  min="15"
                  max="60"
                  step="5"
                  value={maxSingleAssetWeightPct}
                  onChange={(e) => {
                    setActivePresetId('CUSTOM');
                    setMaxSingleAssetWeightPct(parseInt(e.target.value, 10));
                  }}
                  className="w-full accent-amber-400 cursor-pointer"
                />

                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-300 font-semibold inline-flex items-center gap-1">
                    <span>Contraction Ledoit-Wolf</span>
                    <MathFormula tex="\delta" className="text-violet-400" />
                  </span>
                  <span className="font-mono font-bold text-violet-400">{shrinkageDelta.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="0.6"
                  step="0.05"
                  value={shrinkageDelta}
                  onChange={(e) => {
                    setActivePresetId('CUSTOM');
                    setShrinkageDelta(parseFloat(e.target.value));
                  }}
                  className="w-full accent-violet-400 cursor-pointer"
                />
              </div>

              <button
                type="button"
                disabled={loading}
                onClick={() => executeStructurer()}
                className="w-full py-3 rounded-xl btn-primary-cyan font-bold text-xs flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {loading ? (
                  <OrbitalSpinner size="xs" tone="slate" />
                ) : (
                  <Calculator className="w-4 h-4" />
                )}
                <span>{loading ? 'Optimisation convexe en cours...' : 'Calculer la Structuration Optimale'}</span>
              </button>
            </div>
          </div>

          {/* RIGHT PANEL: KPIs + Formula + Curve + Table */}
          <div className="xl:col-span-8 space-y-5">
            {error && !result && (
              <div className="workstation-panel rounded-2xl p-6 text-center border-rose-500/30">
                <p className="text-sm text-rose-400 font-semibold">{error}</p>
                <button
                  type="button"
                  onClick={() => executeStructurer()}
                  className="mt-3 px-4 py-2 rounded-xl bg-sky-500/15 text-sky-300 border border-sky-500/30 text-xs font-mono inline-flex items-center gap-2"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Réessayer
                </button>
              </div>
            )}

            {loading && !result ? (
              <div className="workstation-panel rounded-2xl p-12 flex flex-col items-center justify-center gap-3">
                <OrbitalSpinner size="lg" tone="cyan" />
                <p className="text-xs font-mono text-slate-300">
                  Résolution simultanée GMV, Euler Risk Parity, Min-CVaR 95% et CPPI...
                </p>
              </div>
            ) : (
              result && (
                <>
                  {/* Avant / Après Anti-Loss KPIs */}
                  <MotionStagger className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                    <MotionItem>
                      <StatCard
                        label="Perte Extrême CVaR 95%"
                        value={
                          <span className="text-emerald-400">
                            -<AnimatedNumber value={result.structuredMetrics.cvar95Amount} format={fmtUsd} />
                          </span>
                        }
                        subValue={`Avant : -${fmtUsd(result.baselineMetrics.cvar95Amount)} (-${result.lossReduction.cvarReductionPct.toFixed(1)}% évité)`}
                        icon={ShieldCheck}
                        accent="bullish"
                      />
                    </MotionItem>
                    <MotionItem>
                      <StatCard
                        label="Drawdown Max Historique"
                        value={
                          <span className="text-sky-400">
                            -{result.structuredMetrics.maxDrawdownPct.toFixed(2)}%
                          </span>
                        }
                        subValue={`Avant : -${result.baselineMetrics.maxDrawdownPct.toFixed(2)}% (-${result.lossReduction.drawdownReductionPct.toFixed(1)}%)`}
                        icon={TrendingDown}
                        accent="cyan"
                      />
                    </MotionItem>
                    <MotionItem>
                      <StatCard
                        label="Volatilité Annualisée"
                        value={
                          <span className="text-violet-300">
                            {result.structuredMetrics.annualVolatilityPct.toFixed(2)}%
                          </span>
                        }
                        subValue={`Avant : ${result.baselineMetrics.annualVolatilityPct.toFixed(2)}% · Sortino ${result.structuredMetrics.sortinoRatio.toFixed(2)}`}
                        icon={Activity}
                        accent="violet"
                      />
                    </MotionItem>
                    <MotionItem>
                      <StatCard
                        label="Bouclier Liquidités CPPI"
                        value={
                          <span className="text-amber-300">
                            {result.cashShieldPct.toFixed(1)}%
                          </span>
                        }
                        subValue={`${fmtUsd(result.cashShieldAmount)} en réserve · Score ${result.lossReduction.diversificationScore.toFixed(0)}/100`}
                        icon={Wallet}
                        accent="warning"
                      />
                    </MotionItem>
                  </MotionStagger>

                  {/* Sub-view Switcher: Detailed Formula | 4-Algo Matrix & Orders | Target Donut */}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <AnimatedTabs
                      layoutId="structurer-view-tabs"
                      activeId={activeResultTab}
                      onChange={(id) => setActiveResultTab(id as 'formula' | 'matrix' | 'donut')}
                      accent="bullish"
                      tabs={[
                        { id: 'formula', label: 'Formule Mathématique & Stress', icon: Calculator },
                        { id: 'matrix', label: 'Matrice 4 Algos & Ordres', icon: Layers, badge: result.allocations.length },
                        { id: 'donut', label: 'Donut Cible Structuré', icon: PieChart },
                      ]}
                    />

                    <span className="text-[11px] font-mono text-emerald-400 bg-emerald-500/10 border border-emerald-500/25 px-3 py-1 rounded-lg">
                      Économie en scénario extrême : {fmtUsd(result.lossReduction.savedTailLossAmount)} / j
                    </span>
                  </div>

                  <AnimatePresence mode="wait">
                    {activeResultTab === 'formula' && (
                      <motion.div
                        key="tab-formula"
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        transition={{ duration: 0.22 }}
                        className="space-y-5"
                      >
                        {/* Publication-Grade KaTeX Mathematical Model + Variable Legends */}
                        <StructurerMathSection result={result} isDark={isDark} />

                        {/* Stress & Drawdown Simulation SVG Curve */}
                        <StructurerSimulationChart
                          points={result.simulationCurve}
                          mode={curveMode}
                          onModeChange={setCurveMode}
                          isDark={isDark}
                        />
                      </motion.div>
                    )}

                    {activeResultTab === 'matrix' && (
                      <motion.div
                        key="tab-matrix"
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        transition={{ duration: 0.22 }}
                        className="workstation-panel rounded-2xl overflow-hidden"
                      >
                        <div className="px-5 py-4 border-b border-subtle flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h2 className="text-sm font-bold text-white">
                              Décomposition par Algorithme & Plan de Rééquilibrage Exécutable
                            </h2>
                            <p className="text-[11px] text-slate-400">
                              Poids risqués de chaque modèle combinés puis protégés par{' '}
                              <MathFormula
                                tex={`w_{\\mathrm{cash}}^* = ${result.cashShieldPct.toFixed(1)}\\%`}
                                className="text-emerald-300"
                              />
                            </p>
                          </div>
                          <span className="text-xs font-mono font-bold text-emerald-400">
                            Cash Réserve : {fmtUsd(result.cashShieldAmount)} ({result.cashShieldPct.toFixed(1)}%)
                          </span>
                        </div>

                        <div className="overflow-x-auto">
                          <table className="w-full text-xs font-mono tabular-nums">
                            <thead className="bg-[#0B1220] border-b border-subtle text-[10px] uppercase tracking-wider text-slate-400">
                              <tr>
                                <th className="px-4 py-3 text-left">Actif / Domaine</th>
                                <th className="px-2.5 py-3 text-right">Vol / MDD</th>
                                <th className="px-2.5 py-3 text-right text-sky-300">GMV</th>
                                <th className="px-2.5 py-3 text-right text-violet-300">ERC</th>
                                <th className="px-2.5 py-3 text-right text-emerald-300">CVaR</th>
                                <th className="px-2.5 py-3 text-right text-amber-300">Inv-DD</th>
                                <th className="px-3 py-3 text-right text-white">
                                  Final <MathFormula tex="w_i^*" />
                                </th>
                                <th className="px-3 py-3 text-right">Cible ($)</th>
                                <th className="px-4 py-3 text-center">Rééquilibrage</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-800/50">
                              {result.allocations.map((a) => (
                                <tr key={a.symbol} className="hover:bg-[#142035]/60 transition">
                                  <td className="px-4 py-3">
                                    <div className="flex items-center gap-2">
                                      <AssetLogo symbol={a.symbol} size="sm" />
                                      <div>
                                        <div className="font-bold text-white">{a.symbol}</div>
                                        <div className="text-[10px] text-slate-400">
                                          {a.sectorDomain} · ${a.currentPrice.toFixed(2)}
                                        </div>
                                      </div>
                                    </div>
                                  </td>
                                  <td className="px-2.5 py-3 text-right">
                                    <div className="text-slate-200">{a.annualVolatilityPct.toFixed(1)}%</div>
                                    <div className="text-[10px] text-rose-400">-{a.assetMaxDrawdownPct.toFixed(1)}%</div>
                                  </td>
                                  <td className="px-2.5 py-3 text-right text-sky-300">{a.gmvWeightPct.toFixed(1)}%</td>
                                  <td className="px-2.5 py-3 text-right text-violet-300">{a.ercWeightPct.toFixed(1)}%</td>
                                  <td className="px-2.5 py-3 text-right text-emerald-300">{a.minCvarWeightPct.toFixed(1)}%</td>
                                  <td className="px-2.5 py-3 text-right text-amber-300">{a.iddWeightPct.toFixed(1)}%</td>
                                  <td className="px-3 py-3 text-right">
                                    <span className="px-2 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 font-bold text-white">
                                      {a.finalWeightPct.toFixed(1)}%
                                    </span>
                                  </td>
                                  <td className="px-3 py-3 text-right">
                                    <div className="font-bold text-white">{fmtUsd(a.targetValue)}</div>
                                    <div className="text-[10px] text-slate-400">{a.targetUnits.toFixed(2)} u.</div>
                                  </td>
                                  <td className="px-4 py-3 text-center">
                                    {a.rebalanceAction === 'HOLD' ? (
                                      <span className="px-2.5 py-1 rounded-lg bg-slate-800/70 text-slate-400 text-[10px]">
                                        Maintenir
                                      </span>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => openRebalanceOrder(a)}
                                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[10px] font-bold transition ${
                                          a.rebalanceAction === 'BUY'
                                            ? 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-500/35 text-emerald-300'
                                            : 'bg-rose-500/15 hover:bg-rose-500/25 border-rose-500/35 text-rose-300'
                                        }`}
                                      >
                                        <Zap className="w-3 h-3" />
                                        <span>
                                          {a.rebalanceAction === 'BUY' ? '+' : '-'}${Math.abs(a.deltaValue).toFixed(0)}
                                        </span>
                                        <ArrowUpRight className="w-3 h-3" />
                                      </button>
                                    )}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </motion.div>
                    )}

                    {activeResultTab === 'donut' && (
                      <motion.div
                        key="tab-donut"
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        transition={{ duration: 0.22 }}
                      >
                        <PortfolioDiversificationChart
                          summary={targetSummary}
                          positions={targetPositions}
                          title="Structure Cible Optimisée (Contenu du portefeuille)"
                          onSelectSymbol={(sym, price) => {
                            const alloc = result.allocations.find((a) => a.symbol === sym);
                            if (alloc) openRebalanceOrder(alloc);
                            else {
                              setOrderModalState({
                                isOpen: true,
                                symbol: sym,
                                side: 'BUY',
                                price: price ?? null,
                                qty: null,
                              });
                            }
                          }}
                        />
                      </motion.div>
                    )}
                  </AnimatePresence>
                </>
              )
            )}
          </div>
        </div>

        {/* Executable Rebalancing OrderModal */}
        <OrderModal
          isOpen={orderModalState.isOpen}
          symbol={orderModalState.symbol}
          lastPrice={orderModalState.price}
          initialSide={orderModalState.side}
          initialQty={orderModalState.qty}
          sessionId={0}
          onClose={() => setOrderModalState((prev) => ({ ...prev, isOpen: false }))}
          onFilled={() => {
            setOrderModalState((prev) => ({ ...prev, isOpen: false }));
            getPortfolioSummary(0).then(setSummary).catch(() => {});
            getPositions(0).then(setPositions).catch(() => {});
          }}
        />
      </PageTransition>
    </AppShell>
  );
};

interface StructurerSimulationChartProps {
  points: PortfolioStructurerResponse['simulationCurve'];
  mode: 'equity' | 'drawdown';
  onModeChange: (mode: 'equity' | 'drawdown') => void;
  isDark: boolean;
}

const StructurerSimulationChart: React.FC<StructurerSimulationChartProps> = ({
  points,
  mode,
  onModeChange,
  isDark,
}) => {
  if (!points || points.length < 2) return null;

  const w = 720;
  const h = 230;
  const padL = 56;
  const padR = 16;
  const padT = 16;
  const padB = 26;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const valsA = points.map((p) => (mode === 'equity' ? p.baselineEquity : -p.baselineDrawdownPct));
  const valsB = points.map((p) => (mode === 'equity' ? p.structuredEquity : -p.structuredDrawdownPct));
  const allVals = [...valsA, ...valsB];
  const minVal = Math.min(...allVals);
  const maxVal = Math.max(...allVals);
  const span = Math.max(1e-6, maxVal - minVal);
  const yMin = minVal - span * 0.08;
  const yMax = maxVal + span * 0.08;

  const toX = (i: number) => padL + (i / (points.length - 1)) * plotW;
  const toY = (v: number) => padT + ((yMax - v) / (yMax - yMin)) * plotH;

  const pathA = valsA.map((v, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(v).toFixed(1)}`).join(' ');
  const pathB = valsB.map((v, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(v).toFixed(1)}`).join(' ');
  const areaB = `${pathB} L ${toX(points.length - 1).toFixed(1)} ${toY(yMin).toFixed(1)} L ${toX(0).toFixed(1)} ${toY(yMin).toFixed(1)} Z`;

  return (
    <div className="workstation-panel rounded-2xl p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="text-[10px] font-mono uppercase tracking-wider text-sky-400 font-bold">
            Stress Historique Comparé
          </span>
          <h3 className="text-sm font-bold text-white">
            {mode === 'drawdown'
              ? 'Amortissement des Pertes : Drawdown Avant vs Après Structuration'
              : 'Trajectoire de Capital : Portefeuille Baseline vs Structuré'}
          </h3>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-3 text-[10px] font-mono">
            <span className="inline-flex items-center gap-1.5 text-rose-300">
              <span className="w-3 h-0.5 bg-rose-400 rounded-full" />
              Baseline (Avant)
            </span>
            <span className="inline-flex items-center gap-1.5 text-emerald-300">
              <span className="w-3 h-0.5 bg-emerald-400 rounded-full" />
              Structuré HDSF (Après)
            </span>
          </div>

          <div className="inline-flex p-0.5 rounded-lg bg-[#070B14] border border-subtle text-[10px] font-mono">
            <button
              type="button"
              onClick={() => onModeChange('drawdown')}
              className={`px-2.5 py-1 rounded-md font-semibold transition ${
                mode === 'drawdown' ? 'bg-emerald-500/20 text-emerald-300' : 'text-slate-400 hover:text-white'
              }`}
            >
              Drawdown (%)
            </button>
            <button
              type="button"
              onClick={() => onModeChange('equity')}
              className={`px-2.5 py-1 rounded-md font-semibold transition ${
                mode === 'equity' ? 'bg-sky-500/20 text-sky-300' : 'text-slate-400 hover:text-white'
              }`}
            >
              Equity ($)
            </button>
          </div>
        </div>
      </div>

      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-56 overflow-visible">
        <defs>
          <linearGradient id="structAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#10B981" stopOpacity="0.24" />
            <stop offset="100%" stopColor="#10B981" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const val = yMin + t * (yMax - yMin);
          const y = toY(val);
          return (
            <g key={t}>
              <line
                x1={padL}
                y1={y}
                x2={w - padR}
                y2={y}
                stroke={isDark ? 'rgba(148,163,184,0.12)' : 'rgba(15,23,42,0.1)'}
                strokeDasharray="3 3"
              />
              <text
                x={padL - 8}
                y={y + 3}
                textAnchor="end"
                className="fill-slate-400 text-[9px] font-mono"
              >
                {mode === 'equity' ? `$${(val / 1000).toFixed(1)}k` : `${val.toFixed(1)}%`}
              </text>
            </g>
          );
        })}

        <path d={areaB} fill="url(#structAreaGrad)" />
        <path
          d={pathA}
          fill="none"
          stroke="#FB7185"
          strokeWidth="1.8"
          strokeDasharray="4 3"
          opacity={0.85}
        />
        <motion.path
          key={`${mode}-${points.length}`}
          d={pathB}
          fill="none"
          stroke="#10B981"
          strokeWidth="2.4"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.85, ease: [0.16, 1, 0.3, 1] }}
        />

        {[0, Math.floor(points.length / 2), points.length - 1].map((idx) => (
          <text
            key={idx}
            x={toX(idx)}
            y={h - 6}
            textAnchor="middle"
            className="fill-slate-500 text-[9px] font-mono"
          >
            {points[idx].label}
          </text>
        ))}
      </svg>
    </div>
  );
};
