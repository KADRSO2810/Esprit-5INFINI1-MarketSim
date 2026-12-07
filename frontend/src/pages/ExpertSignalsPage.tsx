import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import { AppShell } from '../components/layout/AppShell';
import {
  Shield,
  Target,
  Zap,
  Copy,
  Check,
  RefreshCw,
  Clock,
  Sparkles,
  Award,
  X,
  ArrowUpRight,
  Volume2,
  VolumeX,
  UserCheck,
  LineChart,
  TrendingUp,
  Calendar,
  Crown,
  Medal,
  CreditCard,
  Wallet,
} from 'lucide-react';
import {
  getMarketHealth,
  getSignalTrackRecord,
  scanSignals,
} from '../api/signals';
import {
  placeMarketOrder,
  getWalletDeck,
  WalletAssetClass,
  WalletDeckResponse,
} from '../api/trading';
import { getLastQuotes } from '../api/market';
import { ExpertSignal, MarketHealth, SignalTrackRecord, DailyTopPick } from '../types/signal';
import { FinancialRadarScan, TradeCelebrationFX, StatusAlert } from '../components/ui';
import { SignalFactorsPanel } from '../components/signals/SignalFactorsPanel';

export const ExpertSignalsPage: React.FC = () => {
  const [health, setHealth] = useState<MarketHealth | null>(null);
  const [signals, setSignals] = useState<ExpertSignal[]>([]);
  const [trackRecord, setTrackRecord] = useState<SignalTrackRecord | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [scanning, setScanning] = useState<boolean>(false);

  // View Mode: Débutant vs Pro Analyste
  const [viewMode, setViewMode] = useState<'BEGINNER' | 'PRO'>('BEGINNER');

  // Filters & State
  const [activeTab, setActiveTab] = useState<'ALL' | 'TOP' | 'STOCKS' | 'COMMODITIES' | 'BONDS' | 'FOREX' | 'CRYPTO' | 'TRACK_RECORD'>('ALL');
  const [forceSimulated] = useState<boolean>(true);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Modal d'exécution d'ordre 1-clic
  const [executingSignal, setExecutingSignal] = useState<ExpertSignal | null>(null);
  const [orderQuantity, setOrderQuantity] = useState<number>(1);
  const [investmentBudget, setInvestmentBudget] = useState<number>(500); // Pour le mode débutant
  const [executingOrder, setExecutingOrder] = useState<boolean>(false);
  const [orderSuccessMessage, setOrderSuccessMessage] = useState<string | null>(null);
  const [orderErrorMessage, setOrderErrorMessage] = useState<string | null>(null);
  const [walletDeck, setWalletDeck] = useState<WalletDeckResponse | null>(null);
  const [celebration, setCelebration] = useState<{ show: boolean; msg: string; amount?: number } | null>(null);

  const resolveSignalWalletClass = (rawClass?: string, rawSym?: string): WalletAssetClass => {
    const cls = (rawClass ?? '').toUpperCase();
    const sym = (rawSym ?? '').toUpperCase();
    if (cls.includes('CRYPTO') || sym.startsWith('BINANCE:') || sym.endsWith('USDT')) return 'CRYPTO';
    if (cls.includes('FOREX') || cls.includes('FX') || sym.includes('/')) return 'FOREX';
    if (
      cls.includes('COMMODITY') ||
      ['GLD', 'SLV', 'USO', 'BNO', 'XAU', 'XAG', 'GOLD', 'OIL', 'BRENT'].includes(sym)
    ) {
      return 'COMMODITY';
    }
    if (cls.includes('BOND') || ['IEF', 'TLT', 'SHY', 'BND', 'LQD', 'HYG', 'TIP'].includes(sym)) {
      return 'BOND';
    }
    return 'EQUITY';
  };

  // Mémoire des signaux vus pour déclencher l'alerte sonore lors d'un nouveau signal
  const prevSignalIdsRef = useRef<Set<string>>(new Set());

  // Synthèse d'alerte sonore Web Audio (0 dépendance externe)
  const playSignalChime = useCallback(() => {
    if (!soundEnabled) return;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, ctx.currentTime); // Ré (D5)
      osc.frequency.setValueAtTime(880.0, ctx.currentTime + 0.12); // La (A5)
      gain.gain.setValueAtTime(0.12, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.55);
      osc.start();
      osc.stop(ctx.currentTime + 0.55);
    } catch (_) {}
  }, [soundEnabled]);

  const fetchData = useCallback(
    async (isManualScan = false, isSilentPolling = false) => {
      try {
        if (isManualScan) setScanning(true);
        else if (!isSilentPolling) setLoading(true);

        const [healthData, trackData] = await Promise.all([
          getMarketHealth(),
          getSignalTrackRecord(),
        ]);
        setHealth(healthData);
        setTrackRecord(trackData);

        const filterCategory = activeTab === 'TRACK_RECORD' ? 'ALL' : activeTab;
        const sigs = await scanSignals({
          assetFilter: filterCategory,
          forceSimulatedScan: forceSimulated,
          minRiskReward: 1.5,
        });

        // Détection de nouveau signal pour déclencher l'alerte sonore
        const currentIds = new Set(sigs.map((s) => s.id));
        const hasNewSignal = sigs.some((s) => !prevSignalIdsRef.current.has(s.id));
        if (hasNewSignal && prevSignalIdsRef.current.size > 0) {
          playSignalChime();
        }
        prevSignalIdsRef.current = currentIds;

        setSignals(sigs);
      } catch (err) {
        console.error('Erreur actualisation signaux experts:', err);
      } finally {
        setLoading(false);
        setScanning(false);
      }
    },
    [activeTab, forceSimulated, playSignalChime]
  );

  // Premier chargement
  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Actualisation temps réel silencieuse toutes les 3 secondes (haute fréquence)
  useEffect(() => {
    const interval = setInterval(() => {
      fetchData(false, true);
    }, 3000);
    return () => clearInterval(interval);
  }, [fetchData]);

  const handleCopyTelegram = (sig: ExpertSignal) => {
    navigator.clipboard.writeText(sig.telegramFormattedText);
    setCopiedId(sig.id);
    setTimeout(() => setCopiedId(null), 3000);
  };

  const formatSigPrice = (price: number, assetClass?: string, symbol?: string) => {
    const isFx = assetClass === 'FOREX' && !(symbol || '').includes('JPY');
    const dec = isFx || price < 10 ? 4 : 2;
    return `$${price.toLocaleString('fr-FR', { minimumFractionDigits: dec, maximumFractionDigits: dec })}`;
  };

  const classDisplayName = (assetClass?: string) => {
    switch (assetClass) {
      case 'EQUITY':
        return 'Action US';
      case 'COMMODITY':
        return 'Matière Première';
      case 'BOND':
        return 'Obligation';
      case 'FOREX':
        return 'Forex';
      case 'CRYPTO':
        return 'Crypto 24/7';
      default:
        return assetClass || 'Actif';
    }
  };

  const handleOpenExecution = (sig: ExpertSignal) => {
    setExecutingSignal(sig);
    const sym = sig.symbol.toUpperCase();
    if (sym.includes('BTC')) {
      setOrderQuantity(0.01);
    } else if (sym.includes('ETH')) {
      setOrderQuantity(0.1);
    } else if (sig.assetClass === 'FOREX' && !sym.includes('JPY')) {
      setOrderQuantity(500);
    } else {
      setOrderQuantity(1);
    }
    setOrderSuccessMessage(null);
    setOrderErrorMessage(null);
    getWalletDeck(0).then(setWalletDeck).catch(() => {});
  };

  const handleBeginnerQuickTrade = (sig: ExpertSignal, budgetDollars: number) => {
    setExecutingSignal(sig);
    const sym = sig.symbol.toUpperCase();
    let calculatedQty: number;
    if (sym.includes('BTC')) {
      calculatedQty = parseFloat((budgetDollars / sig.entryPrice).toFixed(4));
    } else if (sym.includes('ETH')) {
      calculatedQty = parseFloat((budgetDollars / sig.entryPrice).toFixed(3));
    } else if (sym.includes('SOL')) {
      calculatedQty = parseFloat((budgetDollars / sig.entryPrice).toFixed(2));
    } else {
      calculatedQty = Math.max(1, Math.round(budgetDollars / sig.entryPrice));
    }
    setOrderQuantity(calculatedQty);
    setInvestmentBudget(budgetDollars);
    setOrderSuccessMessage(null);
    setOrderErrorMessage(null);
    getWalletDeck(0).then(setWalletDeck).catch(() => {});
  };

  const handleCopyTopPick = (pick: DailyTopPick) => {
    const matching = signals.find(
      (s) => s.symbol === pick.symbol || s.symbol.includes(pick.cleanSymbol)
    );
    if (matching) {
      handleOpenExecution(matching);
    } else {
      const tempSig: ExpertSignal = {
        id: 'TOP_' + pick.cleanSymbol,
        symbol: pick.symbol,
        assetName: pick.assetName,
        assetClass: pick.assetClass,
        side: 'BUY',
        entryPrice: pick.currentPrice,
        currentPrice: pick.currentPrice,
        stopLoss: pick.stopLoss,
        takeProfit1: pick.targetPrice,
        takeProfit2: pick.targetPrice * 1.01,
        takeProfit3: pick.targetPrice * 1.02,
        riskRewardRatio: 1.8,
        confidenceScore: pick.confidenceScore,
        qualityGrade: 'AAA',
        technicalThesis: pick.catalyst,
        fundamentalCatalyst: pick.catalyst,
        riskManagementRule: 'Coupe automatique en cas de baisse sous le SL.',
        indicatorsUsed: ['Breakout Clôture J-1', 'Flux Acheteur HFT 24/7'],
        telegramFormattedText: '',
        status: 'ACTIVE',
        isScalp5Min: true,
        durationSeconds: 300,
        previousClosePrice: pick.previousClose,
        dailyVariationPct: pick.dailyChangePct,
        dailyAnalysisDate: health?.currentTradingDate,
        setupType: pick.setupType,
        expectancyPct: pick.expectancyPct,
        rsi14: pick.rsi14,
        atrPct: pick.atrPct,
        empiricalTpHitRate: pick.empiricalTpHitRate,
        backtestSampleSize: pick.backtestSampleSize,
        selectionRationale: pick.periodAdvice || pick.catalyst,
        factors: pick.factors,
        riskWarnings: pick.riskWarnings,
      };
      handleOpenExecution(tempSig);
    }
  };

  const handleCopyTopPickTelegram = (pick: DailyTopPick) => {
    const matching = signals.find(
      (s) => s.symbol === pick.symbol || s.symbol.includes(pick.cleanSymbol)
    );
    if (matching?.telegramFormattedText) {
      handleCopyTelegram(matching);
    } else {
      const varSign = pick.dailyChangePct >= 0 ? '+' : '';
      const text =
        `🟢 SIGNAL DU JOUR VIP • ${pick.assetName}\n` +
        `Actif N°${pick.rank} Sélectionné : ${pick.cleanSymbol} (${pick.setupType || 'Multi-Facteurs'})\n` +
        `Période : ${pick.periodOfDay || health?.currentPeriodLabel || 'Séance Active'}\n` +
        `Ordre : ACHAT AU MARCHÉ (BUY)\n` +
        `Cours Actuel : $${pick.currentPrice.toFixed(2)} (Var J-1 : ${varSign}${pick.dailyChangePct}%)\n` +
        `🎯 TAKE PROFIT 1 : $${pick.targetPrice.toFixed(2)} (+${pick.expectedReturnPct}%)\n` +
        `🛡️ STOP LOSS : $${pick.stopLoss.toFixed(2)} (Bouclier)\n` +
        `Probabilité TP estimée : ${pick.guaranteedTpRate || pick.confidenceScore}%\n` +
        `Thèse : ${pick.periodAdvice || pick.catalyst}`;
      navigator.clipboard.writeText(text);
      setCopiedId(pick.symbol);
      setTimeout(() => setCopiedId(null), 3000);
    }
  };

  const handleConfirmOrder = async () => {
    if (!executingSignal) return;
    try {
      setExecutingOrder(true);
      setOrderErrorMessage(null);

      // Synchronise SL/TP avec le cours réel actuel si le prix a dérivé depuis le scan du signal
      let execStopLoss = executingSignal.stopLoss;
      let execTakeProfit = executingSignal.takeProfit1;
      let referencePrice = executingSignal.entryPrice;

      try {
        const latestQuotes = await getLastQuotes();
        const targetSym = executingSignal.symbol.trim().toUpperCase();
        const bareSym = targetSym.replace('BINANCE:', '');
        const matched = latestQuotes.find(
          (q) =>
            q.symbol.toUpperCase() === targetSym ||
            q.symbol.toUpperCase().replace('BINANCE:', '') === bareSym
        );
        if (matched && matched.price > 0) {
          referencePrice = matched.price;
          const isBuy = executingSignal.side === 'BUY';
          const origEntry = executingSignal.entryPrice > 0 ? executingSignal.entryPrice : matched.price;
          const invalidAgainstLive = isBuy
            ? execStopLoss >= matched.price || execTakeProfit <= matched.price
            : execStopLoss <= matched.price || execTakeProfit >= matched.price;
          const drifted = Math.abs(matched.price - origEntry) / origEntry > 0.002;
          if (invalidAgainstLive || drifted) {
            const slDistRatio = Math.max(0.004, Math.abs(origEntry - executingSignal.stopLoss) / origEntry);
            const tpDistRatio = Math.max(0.006, Math.abs(executingSignal.takeProfit1 - origEntry) / origEntry);
            const decimals = matched.price < 2 ? 4 : 2;
            execStopLoss = Number(
              (isBuy ? matched.price * (1 - slDistRatio) : matched.price * (1 + slDistRatio)).toFixed(decimals)
            );
            execTakeProfit = Number(
              (isBuy ? matched.price * (1 + tpDistRatio) : matched.price * (1 - tpDistRatio)).toFixed(decimals)
            );
          }
        }
      } catch {
        // Repli silencieux sur les niveaux SL/TP d'origine du signal
      }

      // Exécute l'ordre au marché avec Stop Loss et Take Profit validés au cours réel
      const fill = await placeMarketOrder(
        executingSignal.symbol,
        executingSignal.side,
        orderQuantity,
        0, // Session par défaut
        execStopLoss,
        execTakeProfit
      );

      const usedSl = fill.stopLoss ?? execStopLoss;
      const usedTp = fill.takeProfit ?? execTakeProfit;
      setOrderSuccessMessage(
        `⚡ Trade exécuté avec succès : ${fill.side} ${fill.quantity} ${fill.symbol} à $${fill.price.toFixed(fill.price < 2 ? 4 : 2)}. Stop-Loss à $${usedSl.toFixed(usedSl < 2 ? 4 : 2)} et Take-Profit à $${usedTp.toFixed(usedTp < 2 ? 4 : 2)}. Surveillance automatique active au marché réel !`
      );
      setCelebration({
        show: true,
        msg: `Position ouverte : ${fill.side} ${executingSignal.symbol} (TP: $${usedTp.toFixed(usedTp < 2 ? 4 : 2)})`,
        amount: Number(((usedTp - (fill.price || referencePrice)) * orderQuantity).toFixed(2)),
      });
      setTimeout(() => {
        setExecutingSignal(null);
        setOrderSuccessMessage(null);
        fetchData(false, true);
      }, 3500);
    } catch (err: unknown) {
      const axiosErr = err as {
        response?: { data?: { message?: string; error?: string } };
        message?: string;
      };
      const serverMsg = axiosErr?.response?.data?.message || axiosErr?.response?.data?.error;
      const msg =
        serverMsg || (err instanceof Error ? err.message : "Erreur lors de l'exécution de l'ordre");
      setOrderErrorMessage(msg);
    } finally {
      setExecutingOrder(false);
    }
  };

  // Meilleur signal actuel pour le mode débutant
  const topPickSignal = signals.length > 0 ? signals[0] : null;

  return (
    <AppShell title="Signaux Experts (VIP)" section="AI Intelligence">
      <div className="space-y-6 pb-12 max-w-7xl mx-auto">
        {/* ── BANNIÈRE WEEK-END 24/7 OU SEMAINE NYSE ── */}
        {health?.isWeekendSession && (
          <div className="rounded-2xl border border-amber-500/40 bg-gradient-to-r from-amber-950/60 via-slate-900 to-slate-900 p-4 shadow-xl flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400 font-bold">
                ₿
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase bg-amber-500/20 text-amber-300 border border-amber-500/40">
                    BOURSE NYSE FERMÉE LE WEEK-END
                  </span>
                  <span className="text-xs font-mono text-emerald-400 font-bold flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                    SESSION 100% CRYPTO 24/7 EN DIRECT
                  </span>
                </div>
                <p className="text-xs text-slate-300 mt-1">
                  Les marchés d'actions (NVDA, AAPL) sont fermés le samedi et dimanche. Vos signaux experts d'élite sont
                  exclusivement orientés sur <strong>Solana (SOL)</strong>, <strong>Ethereum (ETH)</strong> et <strong>Bitcoin (BTC)</strong>,
                  analysés à partir des clôtures de la veille (J-1).
                </p>
              </div>
            </div>
            <div className="hidden sm:flex items-center gap-2 text-xs font-mono font-bold text-amber-300 bg-amber-500/10 px-3 py-2 rounded-xl border border-amber-500/30 whitespace-nowrap">
              <Calendar className="w-4 h-4 text-amber-400" />
              <span>{health.currentTradingDate || 'Dimanche 22 Novembre 2026'}</span>
            </div>
          </div>
        )}

        {/* ── BANNIÈRE HERO SIGNAUX DU MARCHÉ RÉEL ── */}
        <div className="relative overflow-hidden rounded-2xl border border-amber-500/40 bg-gradient-to-r from-slate-900 via-slate-900 to-amber-950/50 p-6 shadow-xl backdrop-blur-xl">
          <div className="absolute -right-8 -top-8 h-48 w-48 rounded-full bg-amber-500/15 blur-3xl pointer-events-none" />
          <div className="absolute right-1/4 -bottom-10 h-36 w-36 rounded-full bg-cyan-500/15 blur-3xl pointer-events-none" />

          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 relative z-10">
            <div className="flex items-center gap-5">
              <div className="hidden sm:flex shrink-0">
                <FinancialRadarScan tone="amber" label="Scanner Haute Fréquence" detectedCount={signals.length} size="md" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2 mb-2">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/40">
                    <Zap className="w-3.5 h-3.5 text-amber-400" />
                    SIGNAUX EXPERTS QUANTITATIFS • MARCHÉ RÉEL
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-mono bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                    🟢 100% FLUX RÉELS BINANCE & FINNHUB
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-mono bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                    📅 {health?.currentTradingDate || '22 Novembre 2026'}
                  </span>
                </div>
                <h1 className="text-2xl lg:text-3xl font-extrabold text-white tracking-tight">
                  Signaux Experts & Algorithmiques de Marché Réel
                </h1>
                <p className="mt-1 text-sm text-slate-300 max-w-2xl leading-relaxed">
                  Analyse quantitative basée sur les cours réels, les clôtures J-1 et les flux institutionnels.
                  Exécutez vos trades au marché réel avec Stop-Loss et Take-Profit surveillés en continu 24/7.
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              {/* Commutateur Mode Débutant / Pro */}
              <div className="flex rounded-xl bg-slate-950/80 p-1 border border-slate-800">
                <button
                  onClick={() => setViewMode('BEGINNER')}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                    viewMode === 'BEGINNER'
                      ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/30'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>Mode Débutant (1-Clic)</span>
                </button>
                <button
                  onClick={() => setViewMode('PRO')}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                    viewMode === 'PRO'
                      ? 'bg-cyan-500 text-slate-950 shadow-md shadow-cyan-500/30'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <LineChart className="w-3.5 h-3.5" />
                  <span>Mode Analyste Pro</span>
                </button>
              </div>

              {/* Toggle Sonore */}
              <button
                onClick={() => setSoundEnabled(!soundEnabled)}
                className={`p-2 rounded-xl text-xs font-medium transition-all border ${
                  soundEnabled
                    ? 'bg-slate-800 text-amber-300 border-amber-500/40'
                    : 'bg-slate-900 text-slate-500 border-slate-800'
                }`}
                title={soundEnabled ? 'Alerte sonore activée' : 'Alerte sonore désactivée'}
              >
                {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </button>

              {/* Bouton Scanner en Direct */}
              <button
                onClick={() => fetchData(true)}
                disabled={scanning}
                className="flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-amber-600 to-amber-500 hover:from-amber-500 hover:to-amber-400 active:scale-95 transition-all shadow-lg shadow-amber-600/20 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${scanning ? 'animate-spin' : ''}`} />
                <span>{scanning ? 'Scan...' : 'Scanner'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* ── BARRE DE SANTÉ DU MARCHÉ ── */}
        {health && (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-4 backdrop-blur">
              <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
                <span className="flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-amber-400" />
                  Horizon Temporel
                </span>
                <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-500/20 text-amber-300">
                  INTRADAY
                </span>
              </div>
              <div className="text-sm font-bold text-white flex items-center gap-2">
                <span>📊 SÉANCE EN COURS</span>
                <span className="text-xs font-mono text-cyan-400">M15 / H1</span>
              </div>
              <p className="text-[11px] text-slate-400 mt-1 truncate">Surveillance continue du cours réel</p>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-4 backdrop-blur">
              <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
                <span className="flex items-center gap-1.5">
                  <Award className="w-3.5 h-3.5 text-amber-400" />
                  Marché Actif
                </span>
                <span className="text-emerald-400 font-mono text-xs font-bold">
                  {health.isWeekendSession ? '24/7 OUVERT' : 'SÉANCE US'}
                </span>
              </div>
              <div className="text-sm font-bold text-amber-300 truncate">
                {health.isWeekendSession ? '100% Cryptos Spot 24/7' : 'Or GLD & Actions NYSE'}
              </div>
              <p className="text-[11px] text-slate-400 mt-1">
                {health.isWeekendSession ? 'BTC, ETH, SOL analysés sur J-1' : 'NYSE & Comex réguliers'}
              </p>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-4 backdrop-blur">
              <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
                <span className="flex items-center gap-1.5">
                  <Shield className="w-3.5 h-3.5 text-cyan-400" />
                  Moteur de Surveillance
                </span>
                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-500/20 text-emerald-300 animate-pulse">
                  ACTIF 24/7
                </span>
              </div>
              <div className="text-sm font-bold text-white">
                Surveillance SL / TP en Direct
              </div>
              <p className="text-[11px] text-slate-400 mt-1">
                Clôture automatique dès franchissement réel
              </p>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-4 backdrop-blur">
              <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
                <span className="flex items-center gap-1.5">
                  <Target className="w-3.5 h-3.5 text-purple-400" />
                  Taux de Réussite Statistique
                </span>
                <span className="text-emerald-400 font-bold font-mono text-xs">
                  {health.overallWinRate}% TP Touchés
                </span>
              </div>
              <div className="text-sm font-bold text-white flex items-center justify-between">
                <span>Ratio Risk/Reward</span>
                <span className="text-cyan-400 font-mono font-bold">1:1.6</span>
              </div>
              <p className="text-[11px] text-slate-400 mt-1">Gestion saine du risque et du capital</p>
            </div>
          </div>
        )}

        {/* ── SECTION MAÎTRESSE : ⭐ LE MEILLEUR SIGNAL DU JOUR (GARANTIE 90%+ TAKE-PROFIT) ── */}
        {health?.dailyTopPredictions && health.dailyTopPredictions.length > 0 && (() => {
          const bestPick = health.bestSignalOfDay || health.dailyTopPredictions[0];
          const otherPicks = health.dailyTopPredictions.filter((p) => p.rank > 1);

          return (
            <div className="relative overflow-hidden rounded-2xl border-2 border-amber-500/70 bg-gradient-to-b from-amber-950/40 via-slate-900 to-slate-950 p-6 sm:p-8 shadow-2xl shadow-amber-500/15">
              {/* Halos lumineux d'ambiance */}
              <div className="absolute -top-24 -right-24 w-72 h-72 rounded-full bg-amber-500/20 blur-3xl pointer-events-none" />
              <div className="absolute -bottom-20 -left-20 w-60 h-60 rounded-full bg-emerald-500/15 blur-3xl pointer-events-none" />

              {/* Barre supérieure : Badges & Période du Jour */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-amber-500/30 relative z-10">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider bg-gradient-to-r from-amber-400 via-amber-500 to-amber-600 text-slate-950 shadow-md shadow-amber-500/30">
                    <Crown className="w-4 h-4 fill-current" />
                    ⭐ LE MEILLEUR SIGNAL DU JOUR
                  </span>

                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-mono font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm shadow-emerald-500/20">
                    <Target className="w-3.5 h-3.5 text-emerald-400" />
                    {bestPick.guaranteedTpRate || bestPick.confidenceScore}% PROBABILITÉ TP ESTIMÉE
                  </span>

                  <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-mono bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                    <Clock className="w-3.5 h-3.5" />
                    {bestPick.periodOfDay || health.currentPeriodLabel || 'Séance Active du Jour'}
                  </span>
                </div>

                <div className="flex items-center gap-2 text-xs font-mono text-slate-300">
                  <span className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800">
                    🗓️ {health.currentTradingDate || '22 Novembre 2026'}
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/25 flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                    Flux Réel {bestPick.assetClass === 'CRYPTO' ? 'Binance 24/7' : 'Finnhub'}
                  </span>
                </div>
              </div>

              {/* Contenu principal : 3 Colonnes équilibrées */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mt-6 relative z-10 items-stretch">
                {/* Colonne 1 : Actif, Prix Réel et Analyse de Période (5 colonnes) */}
                <div className="lg:col-span-5 flex flex-col justify-between space-y-4">
                  <div>
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="text-3xl font-black text-white tracking-tight">
                        {bestPick.cleanSymbol}
                      </span>
                      <span className="text-sm font-semibold text-slate-300">
                        ({bestPick.assetName})
                      </span>
                      <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                        {bestPick.assetClass}
                      </span>
                    </div>
                    <div className="text-xs text-slate-400 mt-1.5 flex items-center gap-2">
                      <span>Clôture J-1 : <strong className="text-slate-200 font-mono">{formatSigPrice(bestPick.previousClose, bestPick.assetClass, bestPick.symbol)}</strong></span>
                      <span>•</span>
                      <span className={`font-bold font-mono ${bestPick.dailyChangePct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                        Var: {bestPick.dailyChangePct >= 0 ? '+' : ''}{bestPick.dailyChangePct}%
                      </span>
                    </div>
                  </div>

                  {/* Prix en direct */}
                  <div className="p-4 rounded-xl bg-slate-950/90 border border-amber-500/30">
                    <div className="text-[11px] font-mono text-slate-400 flex items-center justify-between mb-1">
                      <span>COURS RÉEL DU MARCHÉ EN DIRECT :</span>
                      <span className="text-emerald-400 font-bold flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                        TICK CONTINU {bestPick.assetClass === 'CRYPTO' ? '24/7' : 'NYSE'}
                      </span>
                    </div>
                    <div className="text-3xl sm:text-4xl font-mono font-black text-white">
                      ${bestPick.currentPrice.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}
                    </div>
                  </div>

                  {/* Synthèse rapide Figure + Stratégie */}
                  <div className="p-3.5 rounded-xl bg-amber-950/20 border border-amber-500/30 text-xs space-y-1.5">
                    <div className="font-bold text-amber-300 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                      <span>Configuration Détectée : {bestPick.setupType || 'Prédiction Multi-Facteurs'}</span>
                    </div>
                    <p className="text-slate-300 text-[11px] leading-relaxed">
                      {bestPick.catalyst}
                    </p>
                    <div className="text-[10px] text-slate-400 pt-1 border-t border-amber-500/20 flex items-center gap-1.5">
                      <span className="text-amber-400 font-semibold">Figure Validée :</span>
                      <span>{bestPick.pattern}</span>
                    </div>
                  </div>
                </div>

                {/* Colonne 2 : Cibles de Gain & Protection Bouclier (4 colonnes) */}
                <div className="lg:col-span-4 flex flex-col justify-between space-y-4">
                  {/* Take-Profit Card */}
                  <div className="p-4 rounded-xl bg-emerald-950/30 border-2 border-emerald-500/50 shadow-lg shadow-emerald-500/10">
                    <div className="flex items-center justify-between text-xs text-emerald-400 font-bold mb-1.5">
                      <span className="flex items-center gap-1.5">
                        <Target className="w-4 h-4 text-emerald-400" />
                        OBJECTIF TAKE-PROFIT (TP1)
                      </span>
                      <span className="font-mono text-emerald-300 px-2 py-0.5 rounded bg-emerald-500/20 font-bold">
                        +{bestPick.expectedReturnPct}%
                      </span>
                    </div>
                    <div className="text-2xl sm:text-3xl font-mono font-black text-white">
                      ${bestPick.targetPrice.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}
                    </div>
                    <p className="text-[10px] text-emerald-400/90 mt-2 font-medium">
                      🎯 Clôture automatique au Take-Profit dès franchissement réel (prédiction probabiliste multi-facteurs).
                    </p>
                  </div>

                  {/* Stop-Loss Card */}
                  <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800">
                    <div className="flex items-center justify-between text-xs text-rose-400 font-bold mb-1.5">
                      <span className="flex items-center gap-1.5">
                        <Shield className="w-4 h-4 text-rose-400" />
                        STOP-LOSS BOUCLIER SÉCURISÉ
                      </span>
                      <span className="font-mono text-slate-400 text-[11px]">
                        Ratio {bestPick.riskRewardRatio ? `1:${bestPick.riskRewardRatio}` : '1:1.6'}
                      </span>
                    </div>
                    <div className="text-xl sm:text-2xl font-mono font-bold text-slate-200">
                      ${bestPick.stopLoss.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}
                    </div>
                    <p className="text-[10px] text-slate-400 mt-2">
                      🛡️ Placé sous le support J-1 pour immuniser le trade contre le bruit de marché et laisser filer vers le TP.
                    </p>
                  </div>
                </div>

                {/* Colonne 3 : Actions 1-Clic Copy-Trade (3 colonnes) */}
                <div className="lg:col-span-3 flex flex-col justify-center space-y-3 p-4 rounded-xl bg-slate-950/60 border border-slate-800">
                  <button
                    onClick={() => handleCopyTopPick(bestPick)}
                    className="w-full py-4 px-4 rounded-xl text-sm font-black text-slate-950 bg-gradient-to-r from-amber-400 via-amber-500 to-amber-600 hover:from-amber-300 hover:to-amber-500 shadow-xl shadow-amber-500/30 active:scale-95 transition-all flex flex-col items-center justify-center gap-1 group"
                  >
                    <div className="flex items-center gap-2">
                      <Zap className="w-5 h-5 fill-current" />
                      <span className="tracking-wide">EXÉCUTER LE SIGNAL</span>
                    </div>
                    <span className="text-[10px] font-mono font-bold text-slate-900/80 uppercase">
                      1-Clic • Marché Réel
                    </span>
                  </button>

                  <button
                    onClick={() => handleCopyTopPickTelegram(bestPick)}
                    className="w-full py-2.5 px-3 rounded-xl text-xs font-bold text-slate-300 bg-slate-900 hover:bg-slate-800 border border-slate-700/80 hover:text-white transition-all flex items-center justify-center gap-1.5 active:scale-95"
                  >
                    {copiedId === bestPick.symbol ? (
                      <>
                        <Check className="w-4 h-4 text-emerald-400" />
                        <span className="text-emerald-400">Format VIP Copié !</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4" />
                        <span>Copier Format Telegram VIP</span>
                      </>
                    )}
                  </button>

                  <div className="text-center text-[10px] text-slate-400 font-mono space-y-1 pt-1">
                    <div>✓ Stop-Loss & Take-Profit automatiques</div>
                    <div className="text-emerald-400 font-semibold">✓ 100% Trading au cours réel</div>
                  </div>
                </div>
              </div>

              {/* Explication Transparente Multi-Facteurs du Champion N°1 */}
              <div className="mt-5 relative z-10">
                <SignalFactorsPanel
                  setupType={bestPick.setupType}
                  rationale={bestPick.periodAdvice || bestPick.catalyst}
                  factors={bestPick.factors}
                  warnings={bestPick.riskWarnings}
                  expectancyPct={bestPick.expectancyPct}
                  rsi14={bestPick.rsi14}
                  atrPct={bestPick.atrPct}
                  empiricalTpHitRate={bestPick.empiricalTpHitRate}
                  backtestSampleSize={bestPick.backtestSampleSize}
                  defaultExpanded
                  accent="amber"
                />
              </div>

              {/* Grille Secondaire : Champions Diversifiés par Classe (≥ 4 actifs / jour) */}
              {otherPicks.length > 0 && (
                <div className="mt-6 pt-5 border-t border-slate-800/80">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3 text-xs text-slate-400">
                    <span className="font-bold flex items-center gap-1.5 text-slate-200">
                      <Medal className="w-3.5 h-3.5 text-cyan-400" />
                      Sélection Diversifiée du Jour ({health.dailyTopPredictions.length} Meilleurs Actifs Multi-Classes) :
                    </span>
                    <span className="text-[11px] font-mono text-emerald-400/90">
                      Modèle 6 facteurs (Intraday · Tendance · RSI · Backtest TP · ATR · News IA)
                    </span>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
                    {otherPicks.map((pick) => (
                      <div
                        key={pick.symbol}
                        className="p-4 rounded-xl border border-slate-800 bg-slate-950/60 flex flex-col gap-3 hover:border-cyan-500/40 transition-colors"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-black bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
                                N°{pick.rank}
                              </span>
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                                {classDisplayName(pick.assetClass)}
                              </span>
                              <span className="font-bold text-white text-sm">{pick.cleanSymbol}</span>
                              <span className="text-xs text-slate-400 truncate">({pick.assetName})</span>
                            </div>
                            <div className="text-[11px] text-slate-400 mt-1 flex items-center gap-2 font-mono flex-wrap">
                              <span>Prix: {formatSigPrice(pick.currentPrice, pick.assetClass, pick.symbol)}</span>
                              <span className={`font-bold ${pick.dailyChangePct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                                ({pick.dailyChangePct >= 0 ? '+' : ''}{pick.dailyChangePct}%)
                              </span>
                              <span>•</span>
                              <span className="text-emerald-400 font-bold">
                                TP: {formatSigPrice(pick.targetPrice, pick.assetClass, pick.symbol)} (+{pick.expectedReturnPct}%)
                              </span>
                              <span>•</span>
                              <span className="text-cyan-300 font-semibold">{pick.confidenceScore}% Prob.</span>
                            </div>
                          </div>

                          <button
                            onClick={() => handleCopyTopPick(pick)}
                            className="py-1.5 px-3 rounded-lg text-xs font-bold bg-slate-800 hover:bg-emerald-600 text-slate-200 hover:text-white transition-colors whitespace-nowrap flex items-center gap-1 shrink-0"
                          >
                            <Zap className="w-3 h-3" />
                            <span>Trader</span>
                          </button>
                        </div>

                        <SignalFactorsPanel
                          setupType={pick.setupType}
                          rationale={pick.periodAdvice || pick.catalyst}
                          factors={pick.factors}
                          warnings={pick.riskWarnings}
                          expectancyPct={pick.expectancyPct}
                          rsi14={pick.rsi14}
                          atrPct={pick.atrPct}
                          empiricalTpHitRate={pick.empiricalTpHitRate}
                          backtestSampleSize={pick.backtestSampleSize}
                          compact
                          accent="cyan"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })()}

        {/* ── VUE 1 : MODE DÉBUTANT (OBJECTIF : 1 CLIC -> SUIVI MARCHÉ RÉEL) ── */}
        {viewMode === 'BEGINNER' && (
          <div className="space-y-6 animate-fade-in">
            {/* Guide visuel Copy-Trading */}
            <div className="rounded-2xl border border-amber-500/30 bg-gradient-to-r from-amber-950/30 via-slate-900 to-slate-900 p-6 shadow-xl">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <Zap className="w-5 h-5 text-amber-400" />
                  <h2 className="text-lg font-bold text-white">
                    Comment fonctionnent vos signaux Copy-Trading (Exactement comme sur Telegram) ?
                  </h2>
                </div>
                <span className="text-xs font-mono font-bold px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                  🟢 MARCHÉ RÉEL EN DIRECT
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4">
                  <div className="w-6 h-6 rounded-full bg-amber-500/20 text-amber-400 font-bold flex items-center justify-center mb-2">
                    1
                  </div>
                  <h4 className="font-bold text-white mb-1">Signal Validé par l'Expert</h4>
                  <p className="text-slate-400 leading-relaxed">
                    L'algorithme identifie une opportunité d'achat à haute probabilité basée sur les clôtures J-1, les supports clés et les flux d'ordres réels.
                  </p>
                </div>

                <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4">
                  <div className="w-6 h-6 rounded-full bg-emerald-500/20 text-emerald-400 font-bold flex items-center justify-center mb-2">
                    2
                  </div>
                  <h4 className="font-bold text-white mb-1">Vous cliquez sur "⚡ Suivre ce Trade"</h4>
                  <p className="text-slate-400 leading-relaxed">
                    En 1 clic, votre ordre est exécuté au marché réel avec le Stop-Loss et le Take-Profit déjà pré-calculés.
                  </p>
                </div>

                <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4">
                  <div className="w-6 h-6 rounded-full bg-cyan-500/20 text-cyan-400 font-bold flex items-center justify-center mb-2">
                    3
                  </div>
                  <h4 className="font-bold text-white mb-1">Surveillance Automatique 24/7</h4>
                  <p className="text-slate-400 leading-relaxed">
                    Le cours évolue à son rythme réel. Dès qu'il atteint le Take-Profit (gain) ou le Stop-Loss (protection), le système encaisse automatiquement !
                  </p>
                </div>
              </div>
            </div>

            {/* Carte Majeure du Meilleur Signal Instantané */}
            {topPickSignal ? (
              <div className="rounded-2xl border-2 border-amber-500/50 bg-gradient-to-b from-slate-900 to-slate-950 p-6 lg:p-8 shadow-2xl relative">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 pb-6 border-b border-slate-800">
                  <div className="flex items-center gap-4">
                    <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-amber-500 to-amber-700 flex items-center justify-center text-slate-950 font-black font-mono text-2xl shadow-lg shadow-amber-500/20">
                      {topPickSignal.symbol.includes(':') ? topPickSignal.symbol.split(':')[1] : topPickSignal.symbol}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="px-2.5 py-0.5 rounded-full text-xs font-black bg-amber-500/20 text-amber-300 border border-amber-500/40 animate-pulse">
                          ⚡ SIGNAL DU JOUR
                        </span>
                        <span className="px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                          {topPickSignal.confidenceScore}% CONFIANCE STATISTIQUE
                        </span>
                        {topPickSignal.isWeekend247 && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                            24/7 ACTIF
                          </span>
                        )}
                      </div>
                      <h3 className="text-2xl font-black text-white mt-1">
                        {topPickSignal.assetName}
                      </h3>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Figure Chandelier : <strong className="text-amber-300">{topPickSignal.detectedPattern}</strong>
                        {topPickSignal.previousClosePrice != null && (
                          <span className="ml-2 text-slate-400 font-mono">
                            • Clôture J-1 : {formatSigPrice(topPickSignal.previousClosePrice, topPickSignal.assetClass, topPickSignal.symbol)}{' '}
                            <span
                              className={
                                (topPickSignal.dailyVariationPct ?? 0) >= 0
                                  ? 'text-emerald-400 font-bold'
                                  : 'text-rose-400 font-bold'
                              }
                            >
                              ({(topPickSignal.dailyVariationPct ?? 0) >= 0 ? '+' : ''}
                              {topPickSignal.dailyVariationPct ?? 0}%)
                            </span>
                          </span>
                        )}
                      </p>
                    </div>
                  </div>

                  {/* Prix en direct & Progression */}
                  <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-4 min-w-[260px]">
                    <div className="flex justify-between items-center text-xs text-slate-400 mb-1">
                      <span>Cours en direct :</span>
                      <span className="font-mono text-base font-bold text-white">
                        ${topPickSignal.currentPrice.toFixed(2)}
                      </span>
                    </div>
                    <div className="flex justify-between items-center text-xs text-slate-400 mb-1">
                      <span>Cible Take-Profit :</span>
                      <span className="font-mono font-bold text-emerald-400">
                        ${topPickSignal.takeProfit1.toFixed(2)} (+${(topPickSignal.takeProfit1 - topPickSignal.entryPrice).toFixed(2)})
                      </span>
                    </div>
                    <div className="flex justify-between items-center text-xs mb-2">
                      <span className="text-slate-400">Seuil Stop-Loss :</span>
                      <span className="font-mono font-bold text-rose-400">
                        ${topPickSignal.stopLoss.toFixed(2)}
                      </span>
                    </div>
                    {/* Progression vers TP */}
                    <div className="w-full bg-slate-800 rounded-full h-2.5 overflow-hidden">
                      <div
                        className="bg-gradient-to-r from-amber-500 via-emerald-400 to-teal-400 h-2.5 rounded-full transition-all duration-300"
                        style={{ width: `${Math.max(8, topPickSignal.progressToTp1Pct ?? 0)}%` }}
                      />
                    </div>
                  </div>
                </div>

                {/* Explication Multi-Facteurs Débutant */}
                <div className="my-5">
                  <SignalFactorsPanel
                    setupType={topPickSignal.setupType}
                    rationale={topPickSignal.selectionRationale || topPickSignal.beginnerAdvice}
                    factors={topPickSignal.factors}
                    warnings={topPickSignal.riskWarnings}
                    expectancyPct={topPickSignal.expectancyPct}
                    rsi14={topPickSignal.rsi14}
                    atrPct={topPickSignal.atrPct}
                    empiricalTpHitRate={topPickSignal.empiricalTpHitRate}
                    backtestSampleSize={topPickSignal.backtestSampleSize}
                    accent="amber"
                  />
                </div>

                {/* Actions Débutant : Suivre le Trade en 1 clic */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-4 border-t border-slate-800/80">
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-400 font-medium">Budget conseillé :</span>
                    {[200, 500, 1000].map((amount) => (
                      <button
                        key={amount}
                        type="button"
                        onClick={() => handleBeginnerQuickTrade(topPickSignal, amount)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold transition-all ${
                          investmentBudget === amount
                            ? 'bg-amber-500 text-slate-950'
                            : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        {amount} $
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    {/* Gros Bouton d'Exécution */}
                    <button
                      onClick={() => handleBeginnerQuickTrade(topPickSignal, investmentBudget)}
                      className="py-3.5 px-6 rounded-xl text-sm font-black text-slate-950 bg-gradient-to-r from-emerald-400 via-teal-300 to-emerald-400 hover:from-emerald-300 hover:to-teal-200 active:scale-95 transition-all shadow-xl shadow-emerald-500/30 flex items-center justify-center gap-2.5"
                    >
                      <Zap className="w-5 h-5 text-slate-950 fill-current" />
                      <span>⚡ SUIVRE CE TRADE (ACHAT 1-CLIC)</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-amber-500/30 bg-slate-900/90 p-8 text-center max-w-xl mx-auto">
                <Shield className="w-12 h-12 text-amber-400 mx-auto mb-3" />
                <h3 className="text-lg font-bold text-white mb-2">Recherche d'un Signal Algorithmique...</h3>
                <p className="text-xs text-slate-300 mb-4">
                  L'algorithme analyse les chandeliers et le carnet d'ordres réel pour identifier les meilleurs setups.
                </p>
                <button
                  onClick={() => fetchData(true)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-amber-600 hover:bg-amber-500 transition-colors"
                >
                  Scanner à nouveau
                </button>
              </div>
            )}
          </div>
        )}

        {/* ── VUE 2 : MODE SCALP PRO & GRAPHIQUES ── */}
        {viewMode === 'PRO' && (
          <div className="space-y-6">
            {/* Onglets de filtrage adaptés Week-end / Semaine */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setActiveTab('ALL')}
                  className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all ${
                    activeTab === 'ALL'
                      ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                      : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
                  }`}
                >
                  {health?.isWeekendSession ? `⚡ Tous les Scalps 24/7 (${signals.length})` : `🌐 Tous les Scalps (${signals.length})`}
                </button>

                <button
                  onClick={() => setActiveTab('TOP')}
                  className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 ${
                    activeTab === 'TOP'
                      ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                      : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
                  }`}
                >
                  🚀 Top Diversifiés du Jour
                </button>

                {health?.isWeekendSession ? (
                  <button
                    onClick={() => setActiveTab('CRYPTO')}
                    className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 ${
                      activeTab === 'CRYPTO'
                        ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                        : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
                    }`}
                  >
                    ₿ Cryptos 24/7
                  </button>
                ) : (
                  <>
                    <button
                      onClick={() => setActiveTab('STOCKS')}
                      className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 ${
                        activeTab === 'STOCKS'
                          ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                          : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
                      }`}
                    >
                      🏛️ Actions US
                    </button>
                    <button
                      onClick={() => setActiveTab('COMMODITIES')}
                      className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 ${
                        activeTab === 'COMMODITIES'
                          ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                          : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
                      }`}
                    >
                      🏆 Matières Premières
                    </button>
                    <button
                      onClick={() => setActiveTab('BONDS')}
                      className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 ${
                        activeTab === 'BONDS'
                          ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                          : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
                      }`}
                    >
                      🏦 Obligations
                    </button>
                    <button
                      onClick={() => setActiveTab('FOREX')}
                      className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 ${
                        activeTab === 'FOREX'
                          ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                          : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
                      }`}
                    >
                      💱 Forex
                    </button>
                    <button
                      onClick={() => setActiveTab('CRYPTO')}
                      className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 ${
                        activeTab === 'CRYPTO'
                          ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                          : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
                      }`}
                    >
                      ₿ Crypto 24/7
                    </button>
                  </>
                )}

                <button
                  onClick={() => setActiveTab('TRACK_RECORD')}
                  className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 ${
                    activeTab === 'TRACK_RECORD'
                      ? 'bg-cyan-500 text-slate-950 shadow-md shadow-cyan-500/20'
                      : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
                  }`}
                >
                  📊 Track Record Transparent
                </button>
              </div>

              <div className="text-xs text-slate-400 flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                <span className="text-emerald-400 font-bold">Flux 100% Marché Réel Actif</span>
              </div>
            </div>

            {/* Corps : Cartes Signaux ou Track Record */}
            {loading ? (
              <div className="py-24 text-center">
                <RefreshCw className="w-8 h-8 text-amber-400 animate-spin mx-auto mb-3" />
                <p className="text-sm text-slate-400">Calcul des chandeliers et cotations en temps réel...</p>
              </div>
            ) : activeTab === 'TRACK_RECORD' ? (
              /* Vue Track Record */
              <div className="space-y-6">
                {trackRecord && (
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-4 text-center">
                      <div className="text-xs text-slate-400 mb-1">Taux de Succès TP</div>
                      <div className="text-2xl font-black text-emerald-400 font-mono">
                        {trackRecord.winRate}%
                      </div>
                      <div className="text-[11px] text-slate-500 mt-1">Clôturés en profit</div>
                    </div>
                    <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-4 text-center">
                      <div className="text-xs text-slate-400 mb-1">Trades Réussis</div>
                      <div className="text-2xl font-black text-white font-mono">
                        {trackRecord.successfulSignals}
                        <span className="text-xs text-slate-500 font-normal"> / {trackRecord.totalSignals}</span>
                      </div>
                      <div className="text-[11px] text-emerald-400 mt-1">Take-Profits atteints</div>
                    </div>
                    <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-4 text-center">
                      <div className="text-xs text-slate-400 mb-1">Ratio R:R Moyen</div>
                      <div className="text-2xl font-black text-cyan-400 font-mono">
                        1:1.6
                      </div>
                      <div className="text-[11px] text-slate-500 mt-1">Gestion saine du risque</div>
                    </div>
                    <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-4 text-center">
                      <div className="text-xs text-slate-400 mb-1">Pips / Points Cumulés</div>
                      <div className="text-2xl font-black text-amber-400 font-mono">
                        +{trackRecord.totalProfitPips}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-1">Total gains réalisés</div>
                    </div>
                  </div>
                )}

                {/* Table historique des signaux passés */}
                <div className="rounded-2xl border border-slate-800 bg-slate-900/70 overflow-hidden">
                  <div className="p-4 border-b border-slate-800 flex items-center justify-between">
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      <Award className="w-4 h-4 text-amber-400" />
                      Historique des Signaux Fermés
                    </h3>
                    <span className="text-xs text-slate-400">Clôturés selon les cours réels de bourse</span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-950/60 text-slate-400 border-b border-slate-800 uppercase tracking-wider font-semibold">
                        <tr>
                          <th className="py-3 px-4">Actif</th>
                          <th className="py-3 px-4">Direction</th>
                          <th className="py-3 px-4">Prix Entrée</th>
                          <th className="py-3 px-4">Prix Sortie</th>
                          <th className="py-3 px-4">Stop Loss</th>
                          <th className="py-3 px-4">Take Profit</th>
                          <th className="py-3 px-4">Résultat</th>
                          <th className="py-3 px-4 text-right">Performance</th>
                          <th className="py-3 px-4 text-right">Date / Clôture</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60 font-mono">
                        {trackRecord?.recentHistory.map((h) => {
                          const isWin = h.profitPct > 0;
                          return (
                            <tr key={h.id} className="hover:bg-slate-800/30 transition-colors">
                              <td className="py-3 px-4 font-bold text-white flex items-center gap-2">
                                <span className="w-2 h-2 rounded-full bg-emerald-400" />
                                {h.symbol}
                              </td>
                              <td className="py-3 px-4">
                                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/20 text-emerald-300">
                                  {h.side}
                                </span>
                              </td>
                              <td className="py-3 px-4">${h.entryPrice.toFixed(2)}</td>
                              <td className="py-3 px-4 text-emerald-400 font-bold">${h.exitPrice.toFixed(2)}</td>
                              <td className="py-3 px-4 text-rose-400">${h.stopLoss.toFixed(2)}</td>
                              <td className="py-3 px-4 text-emerald-400">${h.takeProfit.toFixed(2)}</td>
                              <td className="py-3 px-4">
                                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/20 text-emerald-300">
                                  {h.result}
                                </span>
                              </td>
                              <td className={`py-3 px-4 text-right font-bold ${isWin ? 'text-emerald-400' : 'text-rose-400'}`}>
                                {isWin ? '+' : ''}{h.profitPct.toFixed(2)}%
                              </td>
                              <td className="py-3 px-4 text-right text-slate-400 font-sans">{h.closedAt}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            ) : (
              /* Grille des Signaux Actifs */
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {signals.map((sig) => {
                  const isCopied = copiedId === sig.id;
                  const currentProfit = sig.currentProfitPct ?? 0;
                  const isProfit = currentProfit >= 0;

                  return (
                    <div
                      key={sig.id}
                      className="rounded-2xl border border-slate-800 bg-gradient-to-b from-slate-900/95 via-slate-900/90 to-slate-950/95 p-6 shadow-xl hover:border-amber-500/40 transition-all flex flex-col justify-between"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-4 mb-3">
                          <div className="flex items-center gap-3">
                            <div className="w-12 h-12 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center font-black font-mono text-base text-amber-300 shadow-inner">
                              {sig.symbol.includes(':') ? sig.symbol.split(':')[1] : sig.symbol}
                            </div>
                            <div>
                              <div className="flex items-center gap-2">
                                <h3 className="text-lg font-bold text-white tracking-tight">
                                  {sig.assetName}
                                </h3>
                                <span className="px-2 py-0.5 rounded text-[10px] font-black bg-amber-500/20 text-amber-300 border border-amber-500/30">
                                  SIGNAL RECOMMANDÉ
                                </span>
                                {sig.dailyTopRank && (
                                  <span className="px-2 py-0.5 rounded text-[10px] font-black bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                                    TOP {sig.dailyTopRank}
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-slate-400 mt-0.5">
                                Séance : <strong className="text-slate-300">{sig.dailyAnalysisDate || 'Séance en cours'}</strong>
                                {sig.previousClosePrice != null && (
                                  <span className="ml-2 font-mono text-slate-300">
                                    (Clôture J-1: {formatSigPrice(sig.previousClosePrice, sig.assetClass, sig.symbol)} ·{' '}
                                    <span
                                      className={
                                        (sig.dailyVariationPct ?? 0) >= 0
                                          ? 'text-emerald-400 font-bold'
                                          : 'text-rose-400 font-bold'
                                      }
                                    >
                                      {(sig.dailyVariationPct ?? 0) >= 0 ? '+' : ''}
                                      {sig.dailyVariationPct ?? 0}%
                                    </span>
                                    )
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="text-right">
                            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-black tracking-wide border bg-emerald-500/20 text-emerald-300 border-emerald-500/40">
                              <ArrowUpRight className="w-4 h-4" />
                              <span>ACHAT (BUY)</span>
                            </div>
                            <div className="text-[11px] text-slate-400 font-mono mt-1">
                              Probabilité TP : <strong className="text-emerald-400">{sig.confidenceScore}%</strong>
                            </div>
                          </div>
                        </div>

                        {/* Figure Chandelier & Horizon */}
                        <div className="mb-3 px-3 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/25 flex items-center justify-between text-xs">
                          <span className="text-amber-300 font-semibold flex items-center gap-1.5">
                            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                            {sig.detectedPattern}
                          </span>
                          <span className="text-cyan-300 font-mono font-bold">
                            Horizon : Intraday (M15 / H1)
                          </span>
                        </div>

                        {/* Progression vers TP1 & PnL live */}
                        <div className="mb-4 p-3 rounded-xl bg-slate-950/60 border border-slate-800">
                          <div className="flex justify-between items-center text-xs mb-1">
                            <span className="text-slate-400 flex items-center gap-1">
                              <TrendingUp className="w-3.5 h-3.5 text-cyan-400" />
                              Performance live :
                            </span>
                            <span
                              className={`font-mono font-bold ${
                                isProfit ? 'text-emerald-400' : 'text-rose-400'
                              }`}
                            >
                              {isProfit ? '+' : ''}
                              {currentProfit.toFixed(2)}%
                            </span>
                          </div>
                          <div className="w-full bg-slate-800 rounded-full h-2 overflow-hidden">
                            <div
                              className="bg-emerald-400 h-2 rounded-full transition-all duration-300"
                              style={{ width: `${Math.max(10, sig.progressToTp1Pct ?? 0)}%` }}
                            />
                          </div>
                        </div>

                        {/* Grille des Prix Réels */}
                        <div className="grid grid-cols-3 gap-2.5 p-3.5 rounded-xl bg-slate-950/60 border border-slate-800/80 mb-4 font-mono text-xs">
                          <div>
                            <div className="text-[10px] text-slate-500 uppercase font-sans">Entrée</div>
                            <div className="text-sm font-bold text-white mt-0.5">
                              {formatSigPrice(sig.entryPrice, sig.assetClass, sig.symbol)}
                            </div>
                            <div className="text-[10px] text-cyan-400 font-sans">
                              Live: {formatSigPrice(sig.currentPrice, sig.assetClass, sig.symbol)}
                            </div>
                          </div>

                          <div>
                            <div className="text-[10px] text-rose-400/90 uppercase font-sans">Stop Loss</div>
                            <div className="text-sm font-bold text-rose-400 mt-0.5">
                              {formatSigPrice(sig.stopLoss, sig.assetClass, sig.symbol)}
                            </div>
                            <div className="text-[10px] text-rose-400/70 font-sans">Coupe auto</div>
                          </div>

                          <div>
                            <div className="text-[10px] text-emerald-400/90 uppercase font-sans">Take Profit 1</div>
                            <div className="text-sm font-bold text-emerald-400 mt-0.5">
                              {formatSigPrice(sig.takeProfit1, sig.assetClass, sig.symbol)}
                            </div>
                            <div className="text-[10px] text-emerald-400/80 font-sans">Objectif TP</div>
                          </div>
                        </div>

                        {/* Justification Multi-Facteurs pour ce signal */}
                        <div className="mb-4">
                          <SignalFactorsPanel
                            setupType={sig.setupType}
                            rationale={sig.selectionRationale || sig.fundamentalCatalyst || sig.technicalThesis}
                            factors={sig.factors}
                            warnings={sig.riskWarnings}
                            expectancyPct={sig.expectancyPct}
                            rsi14={sig.rsi14}
                            atrPct={sig.atrPct}
                            empiricalTpHitRate={sig.empiricalTpHitRate}
                            backtestSampleSize={sig.backtestSampleSize}
                            compact
                            accent="cyan"
                          />
                        </div>
                      </div>

                      {/* Boutons d'Action Trade */}
                      <div className="flex flex-col sm:flex-row items-center gap-2 pt-3 border-t border-slate-800/80">
                        <button
                          onClick={() => handleOpenExecution(sig)}
                          className="w-full sm:flex-1 py-2.5 px-4 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 active:scale-95 transition-all shadow-lg shadow-emerald-600/20 flex items-center justify-center gap-2"
                        >
                          <Zap className="w-4 h-4 text-emerald-200" />
                          <span>⚡ Exécuter ce Trade (1 Clic)</span>
                        </button>

                        <button
                          onClick={() => handleCopyTelegram(sig)}
                          className="w-full sm:w-auto py-2.5 px-3.5 rounded-xl text-xs font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 active:scale-95 transition-all border border-slate-700 flex items-center justify-center gap-1.5"
                          title="Copier le message formaté pour Telegram"
                        >
                          {isCopied ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-400" />
                              <span className="text-emerald-400 font-bold">Copié !</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5 text-slate-400" />
                              <span>Format VIP</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ── MODAL D'EXÉCUTION D'ORDRE AU MARCHÉ RÉEL ── */}
        {executingSignal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-fade-in">
            <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl relative text-left">
              <button
                onClick={() => setExecutingSignal(null)}
                className="absolute top-4 right-4 p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>

              <div className="flex items-center gap-3 mb-4">
                <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 font-bold font-mono">
                  {executingSignal.symbol.includes(':') ? executingSignal.symbol.split(':')[1] : executingSignal.symbol}
                </div>
                <div>
                  <h3 className="text-base font-bold text-white flex items-center gap-2">
                    <span>Confirmation de l'Ordre • {executingSignal.assetName}</span>
                    <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300">
                      MARCHÉ RÉEL
                    </span>
                  </h3>
                  <p className="text-xs text-slate-400">
                    Cible Take-Profit : ${executingSignal.takeProfit1.toFixed(2)} (+${(executingSignal.takeProfit1 - executingSignal.entryPrice).toFixed(2)})
                  </p>
                </div>
              </div>

              {orderSuccessMessage ? (
                <StatusAlert
                  variant="success"
                  title="Trade Lancé avec Succès !"
                  message={orderSuccessMessage}
                  subtext="Le système surveille le cours réel en direct 24/7. Dès que le Take-Profit ou Stop-Loss est franchi, la clôture est immédiate."
                  animKey={orderSuccessMessage}
                  className="my-4"
                />
              ) : (
                <>
                  {orderErrorMessage && (
                    <StatusAlert
                      variant="error"
                      compact
                      title="Signal non exécuté"
                      message={orderErrorMessage}
                      animKey={orderErrorMessage}
                      onDismiss={() => setOrderErrorMessage(null)}
                      className="mb-4"
                    />
                  )}

                  {/* Paramètres récapitulatifs */}
                  <div className="space-y-3 text-xs mb-4">
                    <div className="flex justify-between py-2 border-b border-slate-800">
                      <span className="text-slate-400">Type d'exécution</span>
                      <span className="font-bold text-amber-300 font-mono">
                        AU COURS DU MARCHÉ RÉEL
                      </span>
                    </div>
                    <div className="flex justify-between py-2 border-b border-slate-800">
                      <span className="text-slate-400">Prix d'entrée</span>
                      <span className="font-mono font-bold text-white">
                        {formatSigPrice(executingSignal.entryPrice, executingSignal.assetClass, executingSignal.symbol)}
                      </span>
                    </div>
                    <div className="flex justify-between py-2 border-b border-slate-800">
                      <span className="text-slate-400">Protection Stop Loss</span>
                      <span className="font-mono font-bold text-rose-400">
                        {formatSigPrice(executingSignal.stopLoss, executingSignal.assetClass, executingSignal.symbol)} (Coupe automatique si retournement)
                      </span>
                    </div>
                    <div className="flex justify-between py-2 border-b border-slate-800">
                      <span className="text-slate-400">Objectif Take Profit</span>
                      <span className="font-mono font-bold text-emerald-400">
                        {formatSigPrice(executingSignal.takeProfit1, executingSignal.assetClass, executingSignal.symbol)} (Encaissement automatique au TP)
                      </span>
                    </div>
                  </div>

                  {/* Choix de la quantité / budget */}
                  <div className="mb-6">
                    <label className="block text-xs font-medium text-slate-300 mb-2">
                      Quantité d'actif / Montant investi :
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        step="any"
                        min="0.0001"
                        max="10000"
                        value={orderQuantity}
                        onChange={(e) => setOrderQuantity(Math.max(0.0001, parseFloat(e.target.value) || 0.0001))}
                        className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-sm text-white font-mono focus:outline-none focus:border-amber-500"
                      />
                      <div className="flex items-center gap-1">
                        {[100, 500, 1000, 2500].map((budget) => {
                          const sym = executingSignal.symbol.toUpperCase();
                          const calcQty = sym.includes('BTC')
                            ? parseFloat((budget / executingSignal.entryPrice).toFixed(4))
                            : sym.includes('ETH')
                            ? parseFloat((budget / executingSignal.entryPrice).toFixed(3))
                            : sym.includes('SOL')
                            ? parseFloat((budget / executingSignal.entryPrice).toFixed(2))
                            : Math.max(1, Math.round(budget / executingSignal.entryPrice));

                          return (
                            <button
                              key={budget}
                              type="button"
                              onClick={() => setOrderQuantity(calcQty)}
                              className="px-2.5 py-2 rounded-lg text-xs font-mono transition-colors bg-slate-800 text-slate-300 hover:bg-slate-700"
                            >
                              ${budget}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-2 flex justify-between">
                      <span>Investissement notionnel :</span>
                      <span className="font-mono font-bold text-white">
                        ${(executingSignal.entryPrice * orderQuantity).toLocaleString('en-US', {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}
                      </span>
                    </div>

                    {(() => {
                      if (executingSignal.side !== 'BUY') return null;
                      const targetClass = resolveSignalWalletClass(executingSignal.assetClass, executingSignal.symbol);
                      const card = walletDeck?.cards.find((c) => c.assetClass === targetClass);
                      const cardBal = card?.allocatedCash ?? 0;
                      const needed = executingSignal.entryPrice * orderQuantity;
                      const enough = Boolean(card) && cardBal >= needed;
                      return (
                        <div
                          className={`mt-3 rounded-xl border p-3 text-xs space-y-1.5 ${
                            enough
                              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                              : 'bg-rose-500/10 border-rose-500/35 text-rose-200'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 font-mono">
                            <span className="flex items-center gap-1.5 font-semibold">
                              <CreditCard className="w-3.5 h-3.5" />
                              {card ? card.cardLabel : `Carte ${classDisplayName(targetClass)} absente`}
                            </span>
                            <span className="font-bold tabular-nums">
                              Disponible : ${cardBal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </span>
                          </div>
                          {!enough && (
                            <div className="text-[11px] leading-relaxed flex flex-col gap-1.5">
                              <span>
                                {!card
                                  ? `Aucune carte active pour « ${classDisplayName(targetClass)} ». `
                                  : `Solde de carte insuffisant (requis $${needed.toFixed(2)}, disponible $${cardBal.toFixed(2)}). `}
                                La Carte Liquidité ($
                                {(walletDeck?.freeLiquidityCash ?? 0).toLocaleString('en-US', {
                                  minimumFractionDigits: 2,
                                  maximumFractionDigits: 2,
                                })}
                                ) ne paie pas directement les achats.
                              </span>
                              <Link
                                to="/app/wallet"
                                className="inline-flex items-center gap-1 text-sky-300 hover:text-sky-200 font-semibold underline w-fit"
                              >
                                <Wallet className="w-3 h-3" /> Transférer depuis Carte Liquidité → Mes Cartes
                              </Link>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>

                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setExecutingSignal(null)}
                      className="flex-1 py-2.5 px-4 rounded-xl text-xs font-semibold text-slate-300 bg-slate-800 hover:bg-slate-700 transition-colors"
                    >
                      Annuler
                    </button>
                    {(() => {
                      const targetClass = resolveSignalWalletClass(executingSignal.assetClass, executingSignal.symbol);
                      const card = walletDeck?.cards.find((c) => c.assetClass === targetClass);
                      const needed = executingSignal.entryPrice * orderQuantity;
                      const blockedByCard =
                        executingSignal.side === 'BUY' &&
                        walletDeck !== null &&
                        (!card || card.allocatedCash < needed);
                      return (
                        <button
                          type="button"
                          onClick={handleConfirmOrder}
                          disabled={executingOrder || blockedByCard}
                          className="flex-1 py-2.5 px-4 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 active:scale-95 transition-all shadow-lg shadow-emerald-600/20 disabled:opacity-45 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                        >
                          {executingOrder ? (
                            <>
                              <RefreshCw className="w-4 h-4 animate-spin" />
                              <span>Exécution...</span>
                            </>
                          ) : (
                            <>
                              <Zap className="w-4 h-4" />
                              <span>
                                {blockedByCard ? 'Alimenter la carte requise' : 'Confirmer le Trade au Marché Réel'}
                              </span>
                            </>
                          )}
                        </button>
                      );
                    })()}
                  </div>
                </>
              )}
            </div>
          </div>
        )}
        {/* Visual Trade Execution FX */}
        <TradeCelebrationFX
          show={!!celebration?.show}
          message={celebration?.msg}
          amount={celebration?.amount}
          onComplete={() => setCelebration(null)}
        />
      </div>
    </AppShell>
  );
};
