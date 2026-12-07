import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  Briefcase,
  Check,
  ChevronDown,
  ChevronUp,
  Crown,
  RefreshCw,
  Scale,
  ShieldCheck,
  Sliders,
  Sparkles,
  Target,
  TrendingDown,
  TrendingUp,
  Zap,
} from 'lucide-react';
import {
  getPortfolioStrategyAdvice,
  PortfolioStrategyAdviceResponse,
  PositionStrategyAdvice,
  Strategy,
  StrategyBenchmark,
  syncPortfolioStrategy,
} from '../../api/strategies';
import { placeMarketOrder } from '../../api/trading';
import { AssetLogo, OrbitalSpinner, useToast } from '../ui';

const ASSET_CLASS_FR: Record<string, string> = {
  EQUITY: 'Action',
  COMMODITY: 'Matière 1re',
  CRYPTO: 'Crypto',
  FOREX: 'Forex',
  BOND: 'Obligation',
};

interface PortfolioAdvisorPanelProps {
  onStrategySynced?: (strat: Strategy) => void;
}

export const PortfolioAdvisorPanel: React.FC<PortfolioAdvisorPanelProps> = ({
  onStrategySynced,
}) => {
  const navigate = useNavigate();
  const toast = useToast();

  const [advice, setAdvice] = useState<PortfolioStrategyAdviceResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [syncingCode, setSyncingCode] = useState<string | null>(null);
  const [showPolicy, setShowPolicy] = useState<boolean>(false);
  const [showLeaderboard, setShowLeaderboard] = useState<boolean>(true);
  const [expandedSymbol, setExpandedSymbol] = useState<string | null>(null);

  // 'AUTO' = automatically selects the #1 Recommended Strategy with highest audited signal success rate
  const [selectedStrategyCode, setSelectedStrategyCode] = useState<string>('AUTO');

  // User-tunable portfolio risk guardrails
  const [maxWeightPct, setMaxWeightPct] = useState<number>(30);
  const [stopLossPct, setStopLossPct] = useState<number>(6);
  const [takeProfitPct, setTakeProfitPct] = useState<number>(12);

  // 2-step confirmation state for 1-click order execution
  const [confirmSymbol, setConfirmSymbol] = useState<string | null>(null);
  const [executingSymbol, setExecutingSymbol] = useState<string | null>(null);

  const loadAdvice = useCallback(
    async (silent = false, overrideStrategy?: string) => {
      if (!silent) setLoading(true);
      const stratParam = overrideStrategy ?? selectedStrategyCode;
      try {
        const res = await getPortfolioStrategyAdvice({
          sessionId: 0,
          maxPositionWeightPct: maxWeightPct,
          stopLossPct,
          takeProfitPct,
          strategyType: stratParam === 'AUTO' ? undefined : stratParam,
        });
        setAdvice(res);
        if (res.positions.length > 0 && !expandedSymbol) {
          setExpandedSymbol(res.positions[0].symbol);
        }
      } catch (err: any) {
        console.error('Portfolio advisor load error:', err);
        if (!silent) {
          toast.error(
            'Analyse portefeuille indisponible',
            err?.response?.data?.message || 'Impossible de charger les recommandations.'
          );
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [maxWeightPct, stopLossPct, takeProfitPct, selectedStrategyCode]
  );

  useEffect(() => {
    loadAdvice();
  }, [loadAdvice]);

  const handleSyncPortfolioAgent = async (strategyCode?: string) => {
    const code = strategyCode || advice?.activeStrategyCode || 'AUTO';
    setSyncingCode(code);
    try {
      const strat = await syncPortfolioStrategy({
        sessionId: 0,
        maxPositionWeightPct: maxWeightPct,
        stopLossPct,
        takeProfitPct,
        autoTrade: false,
        strategyType: code === 'AUTO' ? undefined : code,
      });
      toast.success(
        'Agent Stratégie Déployé',
        `"${strat.name}" synchronisé sur vos ${strat.symbols.length} actif(s) détenu(s).`
      );
      onStrategySynced?.(strat);
      await loadAdvice(true);
    } catch (err: any) {
      toast.error(
        'Échec synchronisation',
        err?.response?.data?.message || 'Impossible de synchroniser la stratégie.'
      );
    } finally {
      setSyncingCode(null);
    }
  };

  const handleSelectStrategy = (code: string) => {
    setSelectedStrategyCode(code);
    loadAdvice(false, code);
  };

  const handleExecuteRecommendation = async (pos: PositionStrategyAdvice) => {
    if (pos.suggestedOrderSide !== 'BUY' && pos.suggestedOrderSide !== 'SELL') return;
    if (!pos.suggestedQuantity || pos.suggestedQuantity <= 0) return;

    setExecutingSymbol(pos.symbol);
    try {
      const side = pos.suggestedOrderSide as 'BUY' | 'SELL';
      const fill = await placeMarketOrder(
        pos.symbol,
        side,
        pos.suggestedQuantity,
        0,
        side === 'BUY' ? pos.suggestedStopLoss : null,
        side === 'BUY' ? pos.suggestedTakeProfit : null
      );
      toast.success(
        `Ordre ${side} exécuté sur ${pos.symbol}`,
        `${Number(fill.quantity).toFixed(4)} ${pos.symbol} @ $${Number(fill.price).toFixed(2)}`
      );
      setConfirmSymbol(null);
      await loadAdvice(true);
    } catch (err: any) {
      toast.error(
        `Ordre refusé sur ${pos.symbol}`,
        err?.response?.data?.message || 'Vérifiez vos liquidités ou la carte de financement.'
      );
    } finally {
      setExecutingSymbol(null);
    }
  };

  const verdictBadgeStyle = (pos: PositionStrategyAdvice) => {
    if (pos.actionCode === 'BUY_MORE' || pos.signal === 'BUY') {
      return {
        bg: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
        border: 'border-emerald-500/30',
        icon: TrendingUp,
      };
    }
    if (pos.actionCode === 'SELL_EXIT') {
      return {
        bg: 'bg-rose-500/20 text-rose-300 border-rose-500/45',
        border: 'border-rose-500/35',
        icon: AlertTriangle,
      };
    }
    if (pos.signal === 'SELL' || pos.actionCode === 'TRIM_PROFIT' || pos.actionCode === 'REBALANCE_TRIM') {
      return {
        bg: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
        border: 'border-amber-500/30',
        icon: pos.actionCode === 'REBALANCE_TRIM' ? Scale : TrendingDown,
      };
    }
    return {
      bg: 'bg-sky-500/15 text-sky-300 border-sky-500/35',
      border: 'border-subtle',
      icon: ShieldCheck,
    };
  };

  const recommended: StrategyBenchmark | null = advice?.recommendedStrategy ?? null;
  const leaderboard: StrategyBenchmark[] = advice?.strategyLeaderboard ?? [];

  return (
    <div className="relative overflow-hidden rounded-2xl border border-sky-500/30 bg-gradient-to-br from-[#0B1221] via-[#0F1930] to-[#0B1424] p-5 shadow-2xl space-y-5">
      <div className="absolute right-0 top-0 -mr-20 -mt-20 h-60 w-60 rounded-full bg-amber-500/8 blur-3xl pointer-events-none" />
      <div className="absolute left-1/4 bottom-0 -mb-20 h-44 w-44 rounded-full bg-sky-500/10 blur-3xl pointer-events-none" />

      {/* Top Header Row */}
      <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-500/20 text-sky-300 ring-1 ring-sky-500/35">
              <Briefcase className="h-4 w-4" />
            </span>
            <h3 className="text-base font-bold text-white tracking-tight">
              Suite de 5 Stratégies Institutionnelles sur Mon Portefeuille
            </h3>
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-bold text-amber-300">
              <Crown className="h-3 w-3" /> Audit Walk-Forward Réel
            </span>
          </div>
          <p className="text-xs text-slate-300 max-w-3xl leading-relaxed">
            Compare automatiquement <strong className="text-white">5 stratégies quantitatives distinctes</strong> (Trend MACD/ADX, Bollinger Z-Score, Cassure Donchian Turtles, Dual Momentum Antonacci &amp; 5 Piliers) sur l&apos;historique réel de vos positions et élit la{' '}
            <strong className="text-amber-300">stratégie recommandée N°1</strong> selon son taux de succès vérifié sur les signaux.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowPolicy((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-colors ${
              showPolicy
                ? 'bg-sky-500/20 text-sky-200 border-sky-400/40'
                : 'bg-[#070B14]/80 text-slate-300 border-subtle hover:text-white'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            Garde-fous ({maxWeightPct}% · SL -{stopLossPct}% · TP +{takeProfitPct}%)
          </button>

          <button
            type="button"
            onClick={() => loadAdvice(false)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#0B1220] hover:bg-[#142035] border border-subtle text-xs font-semibold text-slate-200 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Ré-auditer
          </button>
        </div>
      </div>

      {/* Collapsible Risk Policy Controls */}
      {showPolicy && (
        <div className="relative z-10 grid grid-cols-1 md:grid-cols-3 gap-3 p-3.5 rounded-xl bg-[#070B14]/85 border border-sky-500/25 text-xs">
          <div>
            <div className="flex justify-between mb-1">
              <span className="text-slate-400">Poids max par actif</span>
              <span className="font-mono font-bold text-sky-300">{maxWeightPct}%</span>
            </div>
            <input
              type="range"
              min={15}
              max={60}
              step={5}
              value={maxWeightPct}
              onChange={(e) => setMaxWeightPct(Number(e.target.value))}
              className="w-full accent-sky-400"
            />
          </div>
          <div>
            <div className="flex justify-between mb-1">
              <span className="text-slate-400">Stop-Loss de sécurité</span>
              <span className="font-mono font-bold text-rose-300">-{stopLossPct}%</span>
            </div>
            <input
              type="range"
              min={2}
              max={20}
              step={1}
              value={stopLossPct}
              onChange={(e) => setStopLossPct(Number(e.target.value))}
              className="w-full accent-rose-400"
            />
          </div>
          <div>
            <div className="flex justify-between mb-1">
              <span className="text-slate-400">Objectif Take-Profit</span>
              <span className="font-mono font-bold text-emerald-300">+{takeProfitPct}%</span>
            </div>
            <input
              type="range"
              min={5}
              max={35}
              step={1}
              value={takeProfitPct}
              onChange={(e) => setTakeProfitPct(Number(e.target.value))}
              className="w-full accent-emerald-400"
            />
          </div>
        </div>
      )}

      {/* 👑 CHAMPION RECOMMENDED STRATEGY BANNER */}
      {recommended && (
        <div className="relative z-10 rounded-2xl border border-amber-400/45 bg-gradient-to-r from-amber-500/12 via-[#121B2E] to-emerald-500/10 p-4 shadow-xl space-y-3">
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-400 text-slate-950 font-extrabold text-[10px] uppercase tracking-wider shadow">
                  <Crown className="w-3.5 h-3.5" /> Stratégie Recommandée · #1 Succès Signaux
                </span>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-[#070B14]/80 text-amber-200 border border-amber-400/30">
                  {recommended.category}
                </span>
                <span className="text-[11px] font-mono text-slate-400">
                  {recommended.keyIndicators}
                </span>
              </div>
              <h4 className="text-base sm:text-lg font-extrabold text-white tracking-tight">
                {recommended.strategyName}
              </h4>
              <p className="text-xs text-slate-200 leading-relaxed max-w-3xl">
                {recommended.recommendationReason}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <div className="grid grid-cols-4 gap-2 text-center font-mono">
                <div className="px-3 py-2 rounded-xl bg-[#070B14]/90 border border-emerald-500/35">
                  <span className="text-[9px] text-slate-400 uppercase block font-sans">Win Rate</span>
                  <span className="text-sm font-extrabold text-emerald-400 tabular-nums">
                    {Number(recommended.winRatePct).toFixed(1)}%
                  </span>
                  <span className="text-[9px] text-slate-500 block">
                    {recommended.winningSignals}/{recommended.totalActionableSignals}
                  </span>
                </div>
                <div className="px-3 py-2 rounded-xl bg-[#070B14]/90 border border-subtle">
                  <span className="text-[9px] text-slate-400 uppercase block font-sans">Profit F.</span>
                  <span className="text-sm font-extrabold text-sky-300 tabular-nums">
                    {Number(recommended.profitFactor).toFixed(2)}x
                  </span>
                  <span className="text-[9px] text-slate-500 block">gains/pertes</span>
                </div>
                <div className="px-3 py-2 rounded-xl bg-[#070B14]/90 border border-subtle">
                  <span className="text-[9px] text-slate-400 uppercase block font-sans">Moy./Signal</span>
                  <span
                    className={`text-sm font-extrabold tabular-nums ${
                      Number(recommended.avgSignalReturnPct) >= 0 ? 'text-emerald-300' : 'text-rose-300'
                    }`}
                  >
                    {Number(recommended.avgSignalReturnPct) >= 0 ? '+' : ''}
                    {Number(recommended.avgSignalReturnPct).toFixed(2)}%
                  </span>
                  <span className="text-[9px] text-slate-500 block">horizon 5j</span>
                </div>
                <div className="px-3 py-2 rounded-xl bg-[#070B14]/90 border border-amber-400/35">
                  <span className="text-[9px] text-slate-400 uppercase block font-sans">Fiabilité</span>
                  <span className="text-sm font-extrabold text-amber-300 tabular-nums">
                    {recommended.reliabilityScore}/100
                  </span>
                  <span className="text-[9px] text-slate-500 block">score audit</span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleSyncPortfolioAgent(recommended.strategyCode)}
                disabled={syncingCode !== null}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-300 hover:brightness-110 text-slate-950 font-extrabold text-xs shadow-lg shadow-amber-500/20 transition-all disabled:opacity-50"
              >
                {syncingCode === recommended.strategyCode ? (
                  <OrbitalSpinner size="xs" tone="slate" />
                ) : (
                  <Zap className="w-3.5 h-3.5" />
                )}
                Déployer la Recommandée en Agent Live
              </button>
            </div>
          </div>
        </div>
      )}

      {/* INTERACTIVE 5-STRATEGY LEADERBOARD TABLE */}
      {leaderboard.length > 0 && (
        <div className="relative z-10 rounded-xl bg-[#070B14]/80 border border-subtle overflow-hidden">
          <div className="px-4 py-2.5 border-b border-subtle flex flex-wrap items-center justify-between gap-2 bg-[#0B1220]/90">
            <div className="flex items-center gap-2">
              <Award className="w-4 h-4 text-amber-400" />
              <span className="text-xs font-bold text-white uppercase tracking-wider">
                Classement des 5 Stratégies Solides (Cliquez pour basculer les décisions ci-dessous)
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-mono text-sky-300">
                Active : <strong>{advice?.activeStrategyName || 'Recommandée #1'}</strong>
              </span>
              <button
                type="button"
                onClick={() => setShowLeaderboard((v) => !v)}
                className="text-[11px] text-slate-400 hover:text-white inline-flex items-center gap-1"
              >
                {showLeaderboard ? (
                  <>
                    Réduire <ChevronUp className="w-3.5 h-3.5" />
                  </>
                ) : (
                  <>
                    Voir classement <ChevronDown className="w-3.5 h-3.5" />
                  </>
                )}
              </button>
            </div>
          </div>

          {showLeaderboard && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#0B1220]/60 text-[10px] uppercase tracking-wider text-slate-400 border-b border-subtle">
                  <tr>
                    <th className="px-3.5 py-2.5">Rang</th>
                    <th className="px-3.5 py-2.5">Stratégie &amp; Indicateurs</th>
                    <th className="px-3.5 py-2.5 text-right">Taux de Succès (Win Rate)</th>
                    <th className="px-3.5 py-2.5 text-right">Profit Factor</th>
                    <th className="px-3.5 py-2.5 text-right">Gain Moy./Signal</th>
                    <th className="px-3.5 py-2.5 text-right">Cumulé / Max DD</th>
                    <th className="px-3.5 py-2.5 text-center">Signaux Live</th>
                    <th className="px-3.5 py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/50">
                  {leaderboard.map((row) => {
                    const isActive = advice?.activeStrategyCode === row.strategyCode;
                    const winRate = Number(row.winRatePct);
                    return (
                      <tr
                        key={row.strategyCode}
                        onClick={() => handleSelectStrategy(row.strategyCode)}
                        className={`cursor-pointer transition-colors ${
                          isActive
                            ? 'bg-sky-500/12'
                            : row.recommended
                            ? 'bg-amber-500/6 hover:bg-amber-500/12'
                            : 'hover:bg-[#101A2B]/80'
                        }`}
                      >
                        <td className="px-3.5 py-2.5 font-mono whitespace-nowrap">
                          {row.recommended ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-400/20 text-amber-300 border border-amber-400/40 font-bold text-[10px]">
                              <Crown className="w-3 h-3" /> #1
                            </span>
                          ) : (
                            <span className="text-slate-400 font-bold">#{row.rank}</span>
                          )}
                        </td>
                        <td className="px-3.5 py-2.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-white">{row.strategyName}</span>
                            {isActive && (
                              <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 border border-sky-400/40">
                                AFFICHÉE
                              </span>
                            )}
                          </div>
                          <span className="text-[10px] font-mono text-slate-400 block mt-0.5">
                            {row.keyIndicators}
                          </span>
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">
                          <div className="inline-flex flex-col items-end">
                            <span
                              className={`font-extrabold ${
                                winRate >= 60
                                  ? 'text-emerald-400'
                                  : winRate >= 45
                                  ? 'text-sky-300'
                                  : 'text-amber-300'
                              }`}
                            >
                              {row.totalActionableSignals > 0 ? `${winRate.toFixed(1)}%` : '—'}
                            </span>
                            <span className="text-[10px] text-slate-500">
                              {row.winningSignals}/{row.totalActionableSignals} gagnants
                            </span>
                          </div>
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-mono tabular-nums font-bold text-slate-200">
                          {row.totalActionableSignals > 0 ? `${Number(row.profitFactor).toFixed(2)}x` : '—'}
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-mono tabular-nums font-bold">
                          <span
                            className={
                              Number(row.avgSignalReturnPct) >= 0 ? 'text-emerald-400' : 'text-rose-400'
                            }
                          >
                            {row.totalActionableSignals > 0
                              ? `${Number(row.avgSignalReturnPct) >= 0 ? '+' : ''}${Number(
                                  row.avgSignalReturnPct
                                ).toFixed(2)}%`
                              : '—'}
                          </span>
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-[11px]">
                          <span
                            className={
                              Number(row.cumulativeReturnPct) >= 0 ? 'text-emerald-300' : 'text-rose-300'
                            }
                          >
                            {Number(row.cumulativeReturnPct) >= 0 ? '+' : ''}
                            {Number(row.cumulativeReturnPct).toFixed(1)}%
                          </span>
                          <span className="text-slate-500 block text-[10px]">
                            DD -{Number(row.maxDrawdownPct).toFixed(1)}%
                          </span>
                        </td>
                        <td className="px-3.5 py-2.5 text-center font-mono text-[10px] whitespace-nowrap">
                          <span className="text-emerald-400 font-bold">{row.currentBuyCount}B</span>
                          <span className="text-slate-500 mx-1">/</span>
                          <span className="text-sky-300 font-bold">{row.currentHoldCount}H</span>
                          <span className="text-slate-500 mx-1">/</span>
                          <span className="text-rose-400 font-bold">{row.currentSellCount}S</span>
                        </td>
                        <td
                          className="px-3.5 py-2.5 text-right whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => handleSyncPortfolioAgent(row.strategyCode)}
                            disabled={syncingCode !== null}
                            className="px-2.5 py-1 rounded-lg bg-sky-500/15 hover:bg-sky-500 text-sky-300 hover:text-slate-950 border border-sky-500/35 text-[10px] font-bold transition-colors disabled:opacity-50"
                          >
                            {syncingCode === row.strategyCode ? '...' : 'Activer Agent'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Portfolio KPI Summary Strip */}
      {advice && (
        <div className="relative z-10 grid grid-cols-2 md:grid-cols-5 gap-2.5 text-xs">
          <div className="rounded-xl bg-[#070B14]/75 p-3 border border-subtle">
            <span className="text-[10px] text-slate-500 uppercase block">Capital Portefeuille</span>
            <span className="font-mono font-bold text-white text-sm tabular-nums">
              ${Number(advice.totalEquity).toLocaleString('en-US', { maximumFractionDigits: 2 })}
            </span>
          </div>
          <div className="rounded-xl bg-[#070B14]/75 p-3 border border-subtle">
            <span className="text-[10px] text-slate-500 uppercase block">Cash Disponible</span>
            <span className="font-mono font-bold text-sky-300 text-sm tabular-nums">
              ${Number(advice.cashBalance).toLocaleString('en-US', { maximumFractionDigits: 0 })}{' '}
              <span className="text-[11px] text-slate-400">({Number(advice.cashRatioPct).toFixed(1)}%)</span>
            </span>
          </div>
          <div className="rounded-xl bg-emerald-500/8 p-3 border border-emerald-500/25">
            <span className="text-[10px] text-emerald-300/80 uppercase block">Acheter Plus</span>
            <span className="font-mono font-bold text-emerald-300 text-sm tabular-nums">
              {advice.buyMoreCount} actif{advice.buyMoreCount > 1 ? 's' : ''}
            </span>
          </div>
          <div className="rounded-xl bg-sky-500/8 p-3 border border-sky-500/25">
            <span className="text-[10px] text-sky-300/80 uppercase block">Conserver (Hold)</span>
            <span className="font-mono font-bold text-sky-300 text-sm tabular-nums">
              {advice.holdCount} actif{advice.holdCount > 1 ? 's' : ''}
            </span>
          </div>
          <div className="rounded-xl bg-rose-500/8 p-3 border border-rose-500/25 col-span-2 md:col-span-1">
            <span className="text-[10px] text-rose-300/80 uppercase block">Vendre / Alléger</span>
            <span className="font-mono font-bold text-rose-300 text-sm tabular-nums">
              {advice.sellOrTrimCount} actif{advice.sellOrTrimCount > 1 ? 's' : ''}
            </span>
          </div>
        </div>
      )}

      {/* Held Positions Decision Cards */}
      <div className="relative z-10">
        {loading && !advice ? (
          <div className="py-10 flex items-center justify-center gap-3 text-xs text-slate-400">
            <OrbitalSpinner size="sm" tone="cyan" />
            <span>Backtest walk-forward des 5 stratégies sur vos positions réelles…</span>
          </div>
        ) : !advice || advice.positions.length === 0 ? (
          <div className="rounded-xl bg-[#070B14]/75 border border-dashed border-sky-500/30 p-6 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="space-y-1">
              <h4 className="text-sm font-bold text-white">
                Aucune position ouverte dans votre portefeuille pour le moment
              </h4>
              <p className="text-xs text-slate-400 max-w-xl">
                Dès que vous achetez un actif (par exemple <strong className="text-slate-200">AAPL</strong> et de l&apos;Or <strong className="text-amber-300">GLD</strong>), les 5 stratégies quantitatives auditeront automatiquement vos positions et afficheront la stratégie recommandée #1.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/app')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs shrink-0 transition-colors"
            >
              Ouvrir le Terminal de Trading
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {advice.positions.map((pos) => {
              const style = verdictBadgeStyle(pos);
              const VerdictIcon = style.icon;
              const isExpanded = expandedSymbol === pos.symbol;
              const pnlPositive = Number(pos.unrealizedPnl) >= 0;
              const scorePct = Math.max(0, Math.min(100, (pos.compositeScore + 100) / 2));
              const canExecute =
                (pos.suggestedOrderSide === 'BUY' || pos.suggestedOrderSide === 'SELL') &&
                Number(pos.suggestedQuantity) > 0;

              return (
                <div
                  key={pos.symbol}
                  className={`rounded-xl bg-[#070B14]/85 border ${style.border} overflow-hidden transition-all`}
                >
                  {/* Card Summary Header */}
                  <div className="p-4 flex flex-col gap-3">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <AssetLogo symbol={pos.symbol} size="md" />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-extrabold text-base text-white">
                              {pos.symbol}
                            </span>
                            <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-[#101A2B] text-slate-300 border border-subtle">
                              {ASSET_CLASS_FR[pos.assetClass] || pos.assetClass}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-[11px] font-bold border ${style.bg}`}
                            >
                              <VerdictIcon className="w-3.5 h-3.5" />
                              {pos.actionLabel}
                            </span>
                            {pos.bestStrategyName && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/10 text-amber-300 border border-amber-400/30 text-[10px] font-mono">
                                <Crown className="w-3 h-3" />
                                Top sur {pos.symbol} : {pos.bestStrategyName.split('(')[0].trim()} (
                                {Number(pos.bestStrategyWinRatePct ?? 0).toFixed(0)}%)
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-300 mt-1 leading-snug">
                            {pos.headlineSummary}
                          </p>
                        </div>
                      </div>

                      {/* Score Gauge & Expand Toggle */}
                      <div className="flex items-center gap-3 shrink-0">
                        <div className="text-right min-w-[115px]">
                          <div className="flex items-center justify-end gap-1.5 font-mono text-xs">
                            <span className="text-slate-400">Score</span>
                            <span
                              className={`font-extrabold ${
                                pos.compositeScore >= 20
                                  ? 'text-emerald-400'
                                  : pos.compositeScore <= -18
                                  ? 'text-rose-400'
                                  : 'text-sky-300'
                              }`}
                            >
                              {pos.compositeScore > 0 ? '+' : ''}
                              {pos.compositeScore}/100
                            </span>
                          </div>
                          <div className="w-28 h-1.5 rounded-full bg-slate-800 mt-1 overflow-hidden relative">
                            <div
                              className="absolute top-0 bottom-0 left-1/2 w-[1px] bg-slate-500/80 z-10"
                              aria-hidden="true"
                            />
                            <div
                              style={{ width: `${scorePct}%` }}
                              className={`h-full transition-all ${
                                pos.compositeScore >= 20
                                  ? 'bg-emerald-400'
                                  : pos.compositeScore <= -18
                                  ? 'bg-rose-400'
                                  : 'bg-sky-400'
                              }`}
                            />
                          </div>
                          <span className="text-[10px] font-mono text-slate-500 block mt-0.5">
                            Confiance {pos.confidencePct}%
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() => setExpandedSymbol(isExpanded ? null : pos.symbol)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#101A2B] hover:bg-[#192841] border border-subtle text-[11px] font-semibold text-slate-200 transition-colors"
                        >
                          {isExpanded ? (
                            <>
                              Masquer <ChevronUp className="w-3.5 h-3.5" />
                            </>
                          ) : (
                            <>
                              Détails &amp; 5 Stratégies <ChevronDown className="w-3.5 h-3.5" />
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Position Telemetry Strip */}
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 text-[11px] font-mono">
                      <div className="px-3 py-2 rounded-lg bg-[#0B1220] border border-subtle">
                        <span className="text-[10px] text-slate-500 font-sans block">Détenu &amp; Valeur</span>
                        <span className="text-slate-100 font-semibold">
                          {Number(pos.quantityHeld).toFixed(4)} · $
                          {Number(pos.marketValue).toLocaleString('en-US', { maximumFractionDigits: 2 })}
                        </span>
                      </div>
                      <div className="px-3 py-2 rounded-lg bg-[#0B1220] border border-subtle">
                        <span className="text-[10px] text-slate-500 font-sans block">PRU → Cours Actuel</span>
                        <span className="text-slate-100 font-semibold">
                          ${Number(pos.avgCost).toFixed(2)} →{' '}
                          <span className="text-sky-300">${Number(pos.currentPrice).toFixed(2)}</span>
                        </span>
                      </div>
                      <div className="px-3 py-2 rounded-lg bg-[#0B1220] border border-subtle">
                        <span className="text-[10px] text-slate-500 font-sans block">P&amp;L Latent</span>
                        <span className={`font-bold ${pnlPositive ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {pnlPositive ? '+' : ''}${Number(pos.unrealizedPnl).toFixed(2)} ({pnlPositive ? '+' : ''}
                          {Number(pos.unrealizedPnlPct).toFixed(2)}%)
                        </span>
                      </div>
                      <div className="px-3 py-2 rounded-lg bg-[#0B1220] border border-subtle">
                        <span className="text-[10px] text-slate-500 font-sans block">Poids Portefeuille</span>
                        <span
                          className={`font-bold ${
                            Number(pos.portfolioWeightPct) > maxWeightPct ? 'text-amber-300' : 'text-slate-100'
                          }`}
                        >
                          {Number(pos.portfolioWeightPct).toFixed(1)}% / max {maxWeightPct}%
                        </span>
                      </div>
                    </div>

                    {/* Action Plan + 1-Click Order Button */}
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-[#0E172A] border border-subtle">
                      <div className="space-y-1 text-xs">
                        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-slate-400">
                          <span className="inline-flex items-center gap-1 text-sky-300 font-sans font-bold uppercase text-[10px]">
                            <Target className="w-3 h-3" /> {pos.activeStrategyName || 'Plan d’action'}
                          </span>
                          <span>
                            · SL suggéré : <strong className="text-rose-300">${Number(pos.suggestedStopLoss).toFixed(2)}</strong>
                          </span>
                          <span>
                            · TP suggéré : <strong className="text-emerald-300">${Number(pos.suggestedTakeProfit).toFixed(2)}</strong>
                          </span>
                          <span>· R/R 1:{Number(pos.riskRewardRatio).toFixed(1)}</span>
                        </div>
                        <p className="text-slate-200 leading-relaxed">{pos.actionPlan}</p>
                      </div>

                      {canExecute && (
                        <div className="flex items-center gap-2 shrink-0">
                          {confirmSymbol === pos.symbol ? (
                            <>
                              <button
                                type="button"
                                disabled={executingSymbol === pos.symbol}
                                onClick={() => handleExecuteRecommendation(pos)}
                                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-slate-950 transition-colors ${
                                  pos.suggestedOrderSide === 'BUY'
                                    ? 'bg-emerald-400 hover:bg-emerald-300'
                                    : 'bg-rose-400 hover:bg-rose-300'
                                }`}
                              >
                                {executingSymbol === pos.symbol ? (
                                  <OrbitalSpinner size="xs" tone="slate" />
                                ) : (
                                  <Check className="w-3.5 h-3.5" />
                                )}
                                Confirmer {pos.suggestedOrderSide} {Number(pos.suggestedQuantity).toFixed(4)}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmSymbol(null)}
                                className="px-2.5 py-2 rounded-xl bg-[#101A2B] text-slate-400 hover:text-white text-xs border border-subtle"
                              >
                                Annuler
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmSymbol(pos.symbol)}
                              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors ${
                                pos.suggestedOrderSide === 'BUY'
                                  ? 'bg-emerald-500/20 hover:bg-emerald-500 hover:text-slate-950 text-emerald-300 border-emerald-500/40'
                                  : 'bg-rose-500/20 hover:bg-rose-500 hover:text-white text-rose-300 border-rose-500/40'
                              }`}
                            >
                              {pos.suggestedOrderSide === 'BUY' ? (
                                <>
                                  <TrendingUp className="w-3.5 h-3.5" />
                                  Acheter +{Number(pos.suggestedQuantity).toFixed(2)} (~$
                                  {Number(pos.suggestedNotionalUsd).toFixed(0)})
                                </>
                              ) : (
                                <>
                                  <TrendingDown className="w-3.5 h-3.5" />
                                  Vendre {Number(pos.suggestedQuantity).toFixed(2)} (
                                  {Number(pos.suggestedPercentOfPosition).toFixed(0)}%)
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Expanded Multi-Strategy Comparison + 5 Pillars Breakdown */}
                  {isExpanded && (
                    <div className="px-4 pb-4 pt-3 border-t border-subtle bg-[#050811]/75 space-y-4">
                      {/* Per-Asset 5-Strategy Comparison */}
                      {pos.strategyComparison && pos.strategyComparison.length > 0 && (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-bold uppercase tracking-wider text-amber-300 inline-flex items-center gap-1.5">
                              <Sparkles className="w-3.5 h-3.5" />
                              Consensus &amp; Taux de Succès des 5 Stratégies sur {pos.symbol}
                            </span>
                            <span className="font-mono text-slate-400">
                              Audit historique sur {pos.technicals.candlesUsed} bougies réelles
                            </span>
                          </div>
                          <div className="grid grid-cols-1 md:grid-cols-5 gap-2">
                            {pos.strategyComparison.map((v) => (
                              <div
                                key={v.strategyCode}
                                onClick={() => handleSelectStrategy(v.strategyCode)}
                                className={`p-2.5 rounded-xl border cursor-pointer transition-all space-y-1.5 ${
                                  v.bestForAsset
                                    ? 'bg-amber-500/10 border-amber-400/40'
                                    : 'bg-[#0B1220] border-subtle hover:border-sky-500/40'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-1">
                                  <span className="text-[10px] font-bold text-white truncate">
                                    {v.strategyName.split('(')[0].trim()}
                                  </span>
                                  {v.bestForAsset && <Crown className="w-3 h-3 text-amber-400 shrink-0" />}
                                </div>
                                <div className="flex items-center justify-between gap-1 font-mono text-[10px]">
                                  <span
                                    className={`px-1.5 py-0.5 rounded font-bold border ${
                                      v.signal === 'BUY'
                                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                                        : v.signal === 'SELL'
                                        ? 'bg-rose-500/15 text-rose-300 border-rose-500/35'
                                        : 'bg-slate-800 text-slate-300 border-subtle'
                                    }`}
                                  >
                                    {v.signal}
                                  </span>
                                  <span className="text-emerald-300 font-bold">
                                    {v.totalHistoricalSignals > 0
                                      ? `${Number(v.historicalWinRatePct).toFixed(0)}% (${v.winningHistoricalSignals}/${v.totalHistoricalSignals})`
                                      : 'N/A'}
                                  </span>
                                </div>
                                <span className="font-mono text-[9.5px] text-sky-300 block truncate">
                                  {v.keyMetrics}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* 5 Portfolio Pillars Breakdown */}
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <span className="font-bold uppercase tracking-wider text-sky-400">
                            Décomposition des 5 Piliers Portefeuille
                          </span>
                          <span className="font-mono text-slate-400">
                            {pos.technicals.dataSource} · EMA9 ${Number(pos.technicals.ema9).toFixed(2)} · EMA21 $
                            {Number(pos.technicals.ema21).toFixed(2)} · RSI {Number(pos.technicals.rsi14).toFixed(1)} ·
                            ATR {Number(pos.technicals.atrPct).toFixed(2)}%
                          </span>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-5 gap-2.5">
                          {pos.pillars.map((pillar) => {
                            const positive = pillar.score > 0;
                            const negative = pillar.score < 0;
                            const pct = Math.min(
                              100,
                              (Math.abs(pillar.score) / Math.max(1, pillar.maxAbsScore)) * 100
                            );
                            return (
                              <div
                                key={pillar.code}
                                className="p-3 rounded-xl bg-[#0B1220] border border-subtle flex flex-col justify-between gap-2"
                              >
                                <div className="space-y-1">
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="text-[11px] font-bold text-slate-200 leading-tight">
                                      {pillar.label}
                                    </span>
                                    <span
                                      className={`font-mono text-[11px] font-extrabold shrink-0 ${
                                        pillar.status === 'ALERT' || negative
                                          ? 'text-rose-400'
                                          : positive
                                          ? 'text-emerald-400'
                                          : 'text-slate-400'
                                      }`}
                                    >
                                      {pillar.score > 0 ? '+' : ''}
                                      {pillar.score}/{pillar.maxAbsScore}
                                    </span>
                                  </div>
                                  <span className="font-mono text-[10px] text-sky-300 block">
                                    {pillar.metricSummary}
                                  </span>
                                  <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                                    <div
                                      style={{ width: `${pct}%` }}
                                      className={`h-full ${
                                        pillar.status === 'ALERT' || negative
                                          ? 'bg-rose-400'
                                          : positive
                                          ? 'bg-emerald-400'
                                          : 'bg-slate-500'
                                      }`}
                                    />
                                  </div>
                                </div>
                                <p className="text-[11px] text-slate-400 leading-snug">{pillar.detail}</p>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
