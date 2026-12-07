import React, { useState, useEffect, useMemo, useRef, useCallback, CSSProperties } from 'react';
import { AppShell } from '../components/layout/AppShell';
import { OrderModal } from '../components/OrderModal';
import { TradingViewChart } from '../components/TradingViewChart';
import { PortfolioDiversificationChart } from '../components/PortfolioDiversificationChart';
import { OrderBookWidget } from '../components/trading/OrderBookWidget';
import { VoiceTradingDeskModal } from '../components/trading/VoiceTradingDeskModal';
import { useMarketWebSocket, LiveQuote } from '../hooks/useMarketWebSocket';
import { notifyPendingOrdersUpdated } from '../hooks/usePendingLimitOrders';
import {
  getPortfolioSummary,
  getPositions,
  PortfolioSummary,
  PositionItem,
} from '../api/trading';
import {
  multiAssetApi,
  ForexQuote,
  BondInstrument,
  CommodityInstrument,
  AssetAllocationBreakdown,
  CurrencyConversion,
} from '../api/multiAsset';
import {
  Globe,
  TrendingUp,
  TrendingDown,
  DollarSign,
  ArrowRightLeft,
  Clock,
  ShieldCheck,
  AlertTriangle,
  Layers,
  Calendar,
  Flame,
  Landmark,
  RefreshCw,
  PieChart as PieChartIcon,
  Mic,
  ChevronLeft,
  ChevronRight,
  BarChart2,
  SlidersHorizontal,
  Zap,
  ShoppingCart,
  Minus,
} from 'lucide-react';
import {
  useToast,
  PageTransition,
  QuantOrbitalLoader,
  AssetLogo,
  LivePulseDot,
  AnimatedPriceIndicator,
} from '../components/ui';
import { getAssetDisplay } from '../utils/assetCatalog';

interface UnifiedMultiAssetItem {
  symbol: string;
  displayName: string;
  assetClass: 'FOREX' | 'BOND' | 'COMMODITY';
  price: number;
  bid: number;
  ask: number;
  changePct: number;
  sourceLabel: string;
  sessionLabel: string;
  detailLabel: string;
  decimals: number;
  prefix: string;
  timestamp: string;
}

export const MultiAssetHubPage: React.FC = () => {
  const toast = useToast();
  const stripScrollRef = useRef<HTMLDivElement>(null);
  const workstationRef = useRef<HTMLDivElement>(null);
  const [activeTab, setActiveTab] = useState<'ALL' | 'FOREX' | 'BOND' | 'COMMODITY' | 'PORTFOLIO'>('ALL');

  // Market data states
  const [forexQuotes, setForexQuotes] = useState<ForexQuote[]>([]);
  const [bonds, setBonds] = useState<BondInstrument[]>([]);
  const [commodities, setCommodities] = useState<CommodityInstrument[]>([]);
  const [allocation, setAllocation] = useState<AssetAllocationBreakdown | null>(null);
  const [portfolioSummary, setPortfolioSummary] = useState<PortfolioSummary | null>(null);
  const [positions, setPositions] = useState<PositionItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  // Live TradingView Workstation state
  const [selectedSymbol, setSelectedSymbol] = useState<string>('EUR/USD');
  const [rightPanelTab, setRightPanelTab] = useState<'COMBINED' | 'TICKET' | 'ORDERBOOK'>('COMBINED');

  // Currency Converter states
  const [convAmount, setConvAmount] = useState<number>(10000);
  const [convFrom, setConvFrom] = useState<string>('EUR');
  const [convTo, setConvTo] = useState<string>('USD');
  const [convResult, setConvResult] = useState<CurrencyConversion | null>(null);
  const [convLoading, setConvLoading] = useState<boolean>(false);

  // Order modal state
  const [showVoiceDesk, setShowVoiceDesk] = useState<boolean>(false);
  const [orderState, setOrderState] = useState<{
    isOpen: boolean;
    symbol: string;
    side: 'BUY' | 'SELL';
    price: number | null;
    orderType?: 'MARKET' | 'LIMIT';
    limitPrice?: number;
    quantity?: number;
    stopLoss?: number;
    takeProfit?: number;
  }>({
    isOpen: false,
    symbol: 'EUR/USD',
    side: 'BUY',
    price: null,
    orderType: 'MARKET',
  });

  const { quotes: wsQuotes, history: wsHistory, isConnected: wsConnected } = useMarketWebSocket();

  const loadAllData = useCallback(async () => {
    setLoading(true);
    try {
      const [fxData, bondData, cmdData, allocData, summaryData, posData] = await Promise.all([
        multiAssetApi.getAllForexQuotes(),
        multiAssetApi.getAllBonds(),
        multiAssetApi.getAllCommodities(),
        multiAssetApi.getPortfolioAllocation(0).catch(() => null),
        getPortfolioSummary().catch(() => null),
        getPositions().catch(() => []),
      ]);
      setForexQuotes(fxData);
      setBonds(bondData);
      setCommodities(cmdData);
      setAllocation(allocData);
      setPortfolioSummary(summaryData);
      setPositions(posData);
    } catch (err: any) {
      toast.error('Erreur de chargement multi-actifs', err?.message || 'Connexion impossible');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadAllData();
    const timer = setInterval(async () => {
      try {
        const [fxData, bondData, cmdData] = await Promise.all([
          multiAssetApi.getAllForexQuotes().catch(() => null),
          multiAssetApi.getAllBonds().catch(() => null),
          multiAssetApi.getAllCommodities().catch(() => null),
        ]);
        if (fxData) setForexQuotes(fxData);
        if (bondData) setBonds(bondData);
        if (cmdData) setCommodities(cmdData);
      } catch {
        // Silent background refresh
      }
    }, 8000);
    return () => clearInterval(timer);
  }, [loadAllData]);

  // Run currency conversion
  const handleConvert = async () => {
    if (convAmount <= 0) return;
    setConvLoading(true);
    try {
      const res = await multiAssetApi.convertCurrency(convAmount, convFrom, convTo);
      setConvResult(res);
    } catch (err: any) {
      toast.error('Erreur conversion', err?.message || 'Calcul impossible');
    } finally {
      setConvLoading(false);
    }
  };

  useEffect(() => {
    handleConvert();
  }, [convFrom, convTo]);

  const handleOpenOrder = (
    symbol: string,
    side: 'BUY' | 'SELL',
    price: number,
    orderType: 'MARKET' | 'LIMIT' = 'MARKET',
    limitPrice?: number
  ) => {
    setOrderState({
      isOpen: true,
      symbol,
      side,
      price,
      orderType,
      limitPrice: limitPrice ?? price,
    });
  };

  const isForexOpen = useMemo(() => {
    const now = new Date();
    const day = now.getUTCDay();
    const hour = now.getUTCHours();
    if (day === 6) return false;
    if (day === 0 && hour < 21) return false;
    if (day === 5 && hour >= 21) return false;
    return true;
  }, []);

  const allUnifiedAssets = useMemo<UnifiedMultiAssetItem[]>(() => {
    const list: UnifiedMultiAssetItem[] = [];
    forexQuotes.forEach((fx) => {
      const dec = fx.pipSize < 0.001 ? 4 : 2;
      const wsPrice = wsQuotes[fx.symbol]?.price;
      const effectiveMid = wsPrice && wsPrice > 0 ? wsPrice : fx.midPrice;
      const halfSpread = (fx.ask - fx.bid) / 2;
      const info = getAssetDisplay(fx.symbol, fx.displayName);
      list.push({
        symbol: fx.symbol,
        displayName: info.realName,
        assetClass: 'FOREX',
        price: effectiveMid,
        bid: Number((effectiveMid - halfSpread).toFixed(5)),
        ask: Number((effectiveMid + halfSpread).toFixed(5)),
        changePct: fx.change24hPct,
        sourceLabel: wsQuotes[fx.symbol] ? 'Interbancaire 24/5 Live' : 'Taux Interbancaire 24/5',
        sessionLabel: fx.sessionStatus === 'OPEN' ? 'FOREX 24/5' : 'FERMÉ',
        detailLabel: `Spread ${fx.spreadPips} pips · Pip $${fx.pipValueUsd.toFixed(2)}`,
        decimals: dec,
        prefix: '',
        timestamp: wsQuotes[fx.symbol]?.ts || fx.timestamp,
      });
    });
    commodities.forEach((c) => {
      const wsPrice = wsQuotes[c.symbol]?.price;
      const effectivePrice = wsPrice && wsPrice > 0 ? wsPrice : c.currentPrice;
      const info = getAssetDisplay(c.symbol, c.displayName);
      list.push({
        symbol: c.symbol,
        displayName: info.realName,
        assetClass: 'COMMODITY',
        price: effectivePrice,
        bid: c.bid,
        ask: c.ask,
        changePct: c.change24hPct,
        sourceLabel: 'Marché Matières Premières',
        sessionLabel: 'CMDTY',
        detailLabel: `${c.unit} · ${c.commodityGroup}`,
        decimals: 2,
        prefix: '$',
        timestamp: wsQuotes[c.symbol]?.ts || c.timestamp,
      });
    });
    bonds.forEach((b) => {
      const wsPrice = wsQuotes[b.symbol]?.price;
      const effectivePrice = wsPrice && wsPrice > 0 ? wsPrice : b.cleanPrice;
      const info = getAssetDisplay(b.symbol, b.displayName);
      list.push({
        symbol: b.symbol,
        displayName: info.realName,
        assetClass: 'BOND',
        price: effectivePrice,
        bid: Number((effectivePrice - 0.05).toFixed(2)),
        ask: Number((effectivePrice + 0.05).toFixed(2)),
        changePct: b.change24hPct,
        sourceLabel: 'Marché Obligataire',
        sessionLabel: 'BOND',
        detailLabel: `YTM ${b.yieldToMaturity.toFixed(2)}% · Dur ${b.modifiedDuration.toFixed(1)}a`,
        decimals: 2,
        prefix: '$',
        timestamp: wsQuotes[b.symbol]?.ts || b.timestamp,
      });
    });
    return list;
  }, [forexQuotes, commodities, bonds, wsQuotes]);

  const stripAssets = useMemo(() => {
    if (activeTab === 'FOREX') return allUnifiedAssets.filter((a) => a.assetClass === 'FOREX');
    if (activeTab === 'BOND') return allUnifiedAssets.filter((a) => a.assetClass === 'BOND');
    if (activeTab === 'COMMODITY') return allUnifiedAssets.filter((a) => a.assetClass === 'COMMODITY');
    return allUnifiedAssets;
  }, [allUnifiedAssets, activeTab]);

  const selectedAsset = useMemo(
    () =>
      allUnifiedAssets.find((a) => a.symbol === selectedSymbol) ||
      stripAssets[0] ||
      allUnifiedAssets[0] ||
      null,
    [allUnifiedAssets, stripAssets, selectedSymbol]
  );

  const effectiveSelectedSymbol = selectedAsset?.symbol || selectedSymbol;

  const selectedLiveQuote = useMemo<LiveQuote | undefined>(() => {
    const wsQ = wsQuotes[effectiveSelectedSymbol];
    if (wsQ && wsQ.price > 0) return wsQ;
    if (!selectedAsset) return undefined;
    return {
      symbol: selectedAsset.symbol,
      price: selectedAsset.price,
      ts: selectedAsset.timestamp || new Date().toISOString(),
      source: selectedAsset.sourceLabel,
      change: (selectedAsset.price * selectedAsset.changePct) / 100,
      changePercent: selectedAsset.changePct,
      flash: null,
    };
  }, [wsQuotes, effectiveSelectedSymbol, selectedAsset]);

  const handleSelectAsset = (sym: string, scrollToChart = false) => {
    setSelectedSymbol(sym);
    if (scrollToChart && workstationRef.current) {
      workstationRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleTabChange = (tabId: 'ALL' | 'FOREX' | 'BOND' | 'COMMODITY' | 'PORTFOLIO') => {
    setActiveTab(tabId);
    if (tabId === 'FOREX' && selectedAsset?.assetClass !== 'FOREX' && forexQuotes.length > 0) {
      setSelectedSymbol(forexQuotes[0].symbol);
    } else if (tabId === 'BOND' && selectedAsset?.assetClass !== 'BOND' && bonds.length > 0) {
      setSelectedSymbol(bonds[0].symbol);
    } else if (
      tabId === 'COMMODITY' &&
      selectedAsset?.assetClass !== 'COMMODITY' &&
      commodities.length > 0
    ) {
      setSelectedSymbol(commodities[0].symbol);
    }
  };

  const scrollStrip = (dir: 'left' | 'right') => {
    if (stripScrollRef.current) {
      stripScrollRef.current.scrollBy({ left: dir === 'right' ? 340 : -340, behavior: 'smooth' });
    }
  };

  return (
    <AppShell
      title="Marchés Multi-Actifs"
      section="Trading Multi-Classes"
      badge="Forex · Matières Premières · Obligations"
      wsStatus={{
        connected: wsConnected,
        label: wsConnected ? 'MULTI-ACTIFS LIVE' : 'COURS DE RÉFÉRENCE',
      }}
      equityBadge={portfolioSummary?.equity}
      topbarActions={
        <button
          onClick={() => setShowVoiceDesk(true)}
          className="flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg border bg-gradient-to-r from-sky-500/20 to-blue-500/20 border-sky-500/40 text-sky-300 hover:text-white hover:border-sky-400 transition shadow-sm"
          title="AI Voice Trading Desk (Raccourci : Alt + V)"
        >
          <Mic className="w-3.5 h-3.5 text-sky-400 animate-pulse" />
          <span className="hidden sm:inline">Desk Vocal</span>
        </button>
      }
    >
      <PageTransition className="space-y-6 pb-12">
        {/* Top Header & Market Clocks */}
        <div className="relative overflow-hidden rounded-2xl border border-sky-500/20 bg-gradient-to-r from-[#0B1220] via-[#0E172B] to-[#101A2B] p-6 shadow-2xl backdrop-blur-md">
          <div className="absolute right-0 top-0 -mr-16 -mt-16 h-64 w-64 rounded-full bg-sky-500/10 blur-3xl" />
          <div className="absolute left-1/3 bottom-0 -mb-16 h-48 w-48 rounded-full bg-emerald-500/10 blur-3xl" />

          <div className="relative z-10 flex flex-col justify-between gap-6 md:flex-row md:items-center">
            <div>
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/20 text-sky-400 ring-1 ring-sky-400/30">
                  <Globe className="h-5 w-5" />
                </span>
                <h1 className="text-2xl font-bold tracking-tight text-white md:text-3xl">
                  Terminal Multi-Actifs Institutionnel
                </h1>
              </div>
              <p className="mt-1.5 text-sm text-slate-400 max-w-2xl">
                Accès direct aux paires de devises Forex (BCE 24/5), aux obligations souveraines & benchmarks (YTM, duration)
                et aux matières premières physiques & énergies avec exécution Bid/Ask et ventilation d'allocation.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-[#070B14]/80 px-3.5 py-2 text-xs backdrop-blur-sm">
                <span className={`h-2.5 w-2.5 rounded-full ${isForexOpen ? 'bg-emerald-400 animate-pulse' : 'bg-rose-500'}`} />
                <span className="text-slate-400">Forex 24/5:</span>
                <span className={isForexOpen ? 'font-semibold text-emerald-400' : 'font-semibold text-rose-400'}>
                  {isForexOpen ? 'OUVERT (Interbancaire)' : 'FERMÉ (Week-end)'}
                </span>
              </div>

              <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-[#070B14]/80 px-3.5 py-2 text-xs backdrop-blur-sm">
                <Clock className="h-3.5 w-3.5 text-indigo-400" />
                <span className="text-slate-400">Dette US (100$ Par):</span>
                <span className="font-semibold text-indigo-300">Clean / Dirty Price</span>
              </div>

              <button
                onClick={loadAllData}
                disabled={loading}
                className="flex items-center gap-1.5 rounded-xl border border-sky-500/30 bg-sky-500/10 px-3.5 py-2 text-xs font-medium text-sky-300 transition-all hover:bg-sky-500/20"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                Actualiser
              </button>
            </div>
          </div>

          {/* Navigation Filter Tabs */}
          <div className="mt-6 flex flex-wrap gap-2 border-t border-slate-800/80 pt-4">
            {[
              { id: 'ALL', label: 'Vue d\'Ensemble', icon: Layers },
              { id: 'FOREX', label: 'Devises Forex (8 Paires)', icon: ArrowRightLeft },
              { id: 'BOND', label: 'Obligations & Courbe des Taux (7 Benchmarks)', icon: Landmark },
              { id: 'COMMODITY', label: 'Matières Premières & Énergie (7 Actifs)', icon: Flame },
              { id: 'PORTFOLIO', label: 'Allocation & Diversification Portefeuille', icon: PieChartIcon },
            ].map(tab => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => handleTabChange(tab.id as any)}
                  className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-all ${
                    isActive
                      ? 'bg-sky-500 text-white shadow-lg shadow-sky-500/25 ring-1 ring-sky-400'
                      : 'border border-slate-800 bg-[#070B14]/60 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* ── CHARGEMENT ANIMÉ INSTITUTIONNEL ─────────────────────────────── */}
        {loading ? (
          <div className="space-y-6">
            <div className="rounded-2xl border border-amber-500/25 bg-[#0B1220]/95 p-8 shadow-2xl flex flex-col items-center justify-center text-center relative overflow-hidden backdrop-blur-md">
              <div className="absolute inset-x-0 top-0 h-[3px] bg-slate-800 overflow-hidden">
                <div className="h-full w-1/3 bg-gradient-to-r from-amber-500 via-sky-400 to-emerald-400 animate-pulse rounded-full" />
              </div>
              <QuantOrbitalLoader
                size="lg"
                tone="amber"
                icon={Globe}
                badge="SYNCHRONISATION DES MARCHÉS EN COURS"
                title="Chargement des Marchés Multi-Actifs..."
                subtitle="Interrogation des taux interbancaires BCE (EUR/USD, GBP/USD), des obligations US (TLT, IEF) et des matières premières physiques..."
              />
            </div>

            {/* Skeletons preview */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map(i => (
                <div key={i} className="rounded-2xl border border-slate-800/80 bg-[#0B1220] p-4 space-y-3 animate-pulse">
                  <div className="flex justify-between items-center">
                    <div className="h-4 w-20 bg-slate-800 rounded" />
                    <div className="h-4 w-12 bg-slate-800 rounded" />
                  </div>
                  <div className="h-6 w-28 bg-slate-800 rounded" />
                  <div className="grid grid-cols-2 gap-2 pt-2">
                    <div className="h-8 bg-slate-800/60 rounded-xl" />
                    <div className="h-8 bg-slate-800/60 rounded-xl" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <>
            {/* ── TERMINAL GRAPHES TRADINGVIEW MULTI-ACTIFS (CHANDELIERS & LIGNE CONTINUE) ── */}
            {activeTab !== 'PORTFOLIO' && allUnifiedAssets.length > 0 && (
              <div ref={workstationRef} className="space-y-5">
                {/* Watchlist Multi-Actifs Strip (Sélecteur Rapide) */}
                <section className="workstation-panel rounded-xl overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-subtle flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <LivePulseDot color="emerald" active={true} />
                      <h2 className="text-xs font-semibold text-white uppercase tracking-wider">
                        Watchlist Multi-Actifs (Forex · Matières Premières · Obligations)
                      </h2>
                      <span className="text-[11px] text-slate-400 font-mono tabular-nums">
                        {stripAssets.length} actifs
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => scrollStrip('left')}
                        className="p-1.5 rounded-lg bg-[#070B14] border border-subtle hover:border-strong text-slate-400 hover:text-white transition"
                        aria-label="Défiler à gauche"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => scrollStrip('right')}
                        className="p-1.5 rounded-lg bg-[#070B14] border border-subtle hover:border-strong text-slate-400 hover:text-white transition"
                        aria-label="Défiler à droite"
                      >
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div
                    ref={stripScrollRef}
                    className="flex gap-3 overflow-x-auto p-3.5"
                    style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' } as CSSProperties}
                  >
                    {stripAssets.map((asset) => {
                      const isSel = effectiveSelectedSymbol === asset.symbol;
                      const isUp = asset.changePct >= 0;
                      const badgeCls =
                        asset.assetClass === 'FOREX'
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/25'
                          : asset.assetClass === 'BOND'
                          ? 'bg-indigo-500/15 text-indigo-300 border-indigo-500/25'
                          : 'bg-pink-500/15 text-pink-300 border-pink-500/25';

                      const info = getAssetDisplay(asset.symbol, asset.displayName);
                      return (
                        <div
                          key={asset.symbol}
                          onClick={() => handleSelectAsset(asset.symbol)}
                          className={`flex-shrink-0 w-52 border rounded-xl p-3 cursor-pointer transition-all duration-200 select-none ${
                            isSel
                              ? 'bg-[#142035] border-sky-400/80 shadow-[0_0_20px_rgba(56,189,248,0.28)] ring-1 ring-sky-400/50 scale-[1.01]'
                              : 'bg-[#101A2B]/90 border-subtle hover:border-sky-500/40 hover:bg-[#132035]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-1.5 mb-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <AssetLogo symbol={asset.symbol} size="md" />
                              <div className="min-w-0">
                                <div
                                  className={`text-xs font-bold truncate leading-tight ${
                                    isSel ? 'text-sky-300' : 'text-white'
                                  }`}
                                  title={`${info.realName} (${info.displaySymbol})`}
                                >
                                  {info.shortName}
                                </div>
                                <div className="text-[10px] font-mono text-slate-400 truncate">
                                  {info.displaySymbol}
                                </div>
                              </div>
                            </div>
                            <span className={`text-[9px] font-mono font-semibold px-1.5 py-0.5 rounded border shrink-0 ${badgeCls}`}>
                              {asset.sessionLabel}
                            </span>
                          </div>

                          <div className="flex items-baseline justify-between gap-2">
                            <div className="text-sm font-bold font-mono tabular-nums text-white">
                              {asset.prefix}
                              {asset.price.toFixed(asset.decimals)}
                            </div>
                            <div
                              className={`text-[10px] font-mono tabular-nums font-semibold flex items-center gap-0.5 ${
                                isUp ? 'text-emerald-400' : 'text-rose-400'
                              }`}
                            >
                              {isUp ? (
                                <TrendingUp className="w-2.5 h-2.5" />
                              ) : (
                                <TrendingDown className="w-2.5 h-2.5" />
                              )}
                              {isUp ? '+' : ''}
                              {asset.changePct.toFixed(2)}%
                            </div>
                          </div>

                          <div className="mt-1.5 text-[10px] text-slate-400 truncate">
                            {asset.displayName}
                          </div>

                          <div className="mt-2.5 flex gap-1.5">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleSelectAsset(asset.symbol);
                                handleOpenOrder(asset.symbol, 'BUY', asset.ask);
                              }}
                              className="flex-1 flex items-center justify-center gap-1 py-1 rounded-lg text-[10px] font-bold bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 hover:bg-emerald-500 hover:text-slate-950 transition"
                            >
                              <ShoppingCart className="w-2.5 h-2.5" /> Buy
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleSelectAsset(asset.symbol);
                                handleOpenOrder(asset.symbol, 'SELL', asset.bid);
                              }}
                              className="flex-1 flex items-center justify-center gap-1 py-1 rounded-lg text-[10px] font-bold bg-rose-500/10 border border-rose-500/30 text-rose-300 hover:bg-rose-500 hover:text-white transition"
                            >
                              <Minus className="w-2.5 h-2.5" /> Sell
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>

                {/* Grille Workstation TradingView + Ticket d'Exécution & Carnet L2 */}
                <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                  <div className="lg:col-span-8 flex flex-col gap-5">
                    <TradingViewChart
                      symbol={effectiveSelectedSymbol}
                      currentQuote={selectedLiveQuote}
                      points={wsHistory[effectiveSelectedSymbol] || []}
                      onBuy={() =>
                        handleOpenOrder(
                          effectiveSelectedSymbol,
                          'BUY',
                          selectedAsset?.ask ?? selectedAsset?.price ?? 0
                        )
                      }
                      onSell={() =>
                        handleOpenOrder(
                          effectiveSelectedSymbol,
                          'SELL',
                          selectedAsset?.bid ?? selectedAsset?.price ?? 0
                        )
                      }
                      watchlist={stripAssets.map((a) => a.symbol)}
                      onSelectSymbol={(sym) => handleSelectAsset(sym)}
                      portfolioCash={portfolioSummary?.cash ?? null}
                      positions={positions}
                      onOrderExecuted={loadAllData}
                      feedLabel={
                        selectedAsset?.assetClass === 'FOREX'
                          ? 'FOREX INTERBANCAIRE LIVE'
                          : 'MARCHÉ LIVE MULTI-ACTIFS'
                      }
                    />
                  </div>

                  {/* Colonne droite : Mode Selector + Ticket d'Exécution + Carnet d'Ordres L2 */}
                  <div className="lg:col-span-4 flex flex-col gap-5">
                    <div className="flex items-center gap-1 p-1 bg-[#070B14] rounded-xl border border-subtle">
                      <button
                        type="button"
                        onClick={() => setRightPanelTab('COMBINED')}
                        className={`flex-1 py-1.5 px-2 text-[11px] font-bold rounded-lg transition flex items-center justify-center gap-1.5 ${
                          rightPanelTab === 'COMBINED'
                            ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40 shadow-sm'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        <SlidersHorizontal className="w-3 h-3" /> Combiné
                      </button>
                      <button
                        type="button"
                        onClick={() => setRightPanelTab('TICKET')}
                        className={`flex-1 py-1.5 px-2 text-[11px] font-bold rounded-lg transition flex items-center justify-center gap-1.5 ${
                          rightPanelTab === 'TICKET'
                            ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40 shadow-sm'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        <Zap className="w-3 h-3" /> Ticket
                      </button>
                      <button
                        type="button"
                        onClick={() => setRightPanelTab('ORDERBOOK')}
                        className={`flex-1 py-1.5 px-2 text-[11px] font-bold rounded-lg transition flex items-center justify-center gap-1.5 ${
                          rightPanelTab === 'ORDERBOOK'
                            ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40 shadow-sm'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        <Layers className="w-3 h-3" /> Carnet L2
                      </button>
                    </div>

                    {selectedAsset && (rightPanelTab === 'COMBINED' || rightPanelTab === 'TICKET') && (
                      <div className="workstation-panel rounded-xl p-4">
                        <div className="flex items-start justify-between gap-2 pb-3 border-b border-subtle">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <AssetLogo symbol={selectedAsset.symbol} size="lg" />
                            <div className="min-w-0">
                              <span className="text-[10px] font-semibold uppercase tracking-wider text-sky-400">
                                Ticket Multi-Actifs
                              </span>
                              <div className="text-base font-bold text-white mt-0.5 leading-tight truncate">
                                {getAssetDisplay(selectedAsset.symbol, selectedAsset.displayName).realName}
                              </div>
                              <div className="text-[11px] font-mono text-sky-300 font-semibold truncate">
                                {getAssetDisplay(selectedAsset.symbol).displaySymbol}
                              </div>
                            </div>
                          </div>
                          <span className="inline-flex items-center gap-1 text-[10px] font-mono font-semibold px-2 py-1 rounded-md bg-sky-500/15 text-sky-300 border border-sky-500/25 shrink-0">
                            {selectedAsset.sessionLabel}
                          </span>
                        </div>

                        <div className="py-3 grid grid-cols-2 gap-y-2 text-xs font-mono tabular-nums">
                          <span className="text-slate-400">Cours de référence</span>
                          <span className="text-right font-bold">
                            <AnimatedPriceIndicator
                              value={selectedAsset.price}
                              showTrendBadge
                              formatValue={(val) =>
                                `${selectedAsset.prefix}${val.toFixed(selectedAsset.decimals)}`
                              }
                              className="text-white"
                            />
                          </span>
                          <span className="text-slate-400">Bid (Vente) / Ask (Achat)</span>
                          <span className="text-right text-slate-200">
                            <span className="text-rose-300">
                              {selectedAsset.prefix}
                              {selectedAsset.bid.toFixed(selectedAsset.decimals)}
                            </span>
                            {' / '}
                            <span className="text-emerald-300">
                              {selectedAsset.prefix}
                              {selectedAsset.ask.toFixed(selectedAsset.decimals)}
                            </span>
                          </span>
                          <span className="text-slate-400">Variation 24h</span>
                          <span
                            className={`text-right font-semibold ${
                              selectedAsset.changePct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {selectedAsset.changePct >= 0 ? '+' : ''}
                            {selectedAsset.changePct.toFixed(2)}%
                          </span>
                          <span className="text-slate-400">Convention</span>
                          <span className="text-right text-slate-300 truncate" title={selectedAsset.detailLabel}>
                            {selectedAsset.detailLabel}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-subtle">
                          <button
                            type="button"
                            onClick={() =>
                              handleOpenOrder(selectedAsset.symbol, 'BUY', selectedAsset.ask)
                            }
                            className="py-2.5 rounded-xl text-xs font-bold btn-bullish text-slate-950 transition-all active:scale-[0.98]"
                          >
                            BUY ({selectedAsset.prefix}
                            {selectedAsset.ask.toFixed(selectedAsset.decimals)})
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleOpenOrder(selectedAsset.symbol, 'SELL', selectedAsset.bid)
                            }
                            className="py-2.5 rounded-xl text-xs font-bold btn-bearish text-white transition-all active:scale-[0.98]"
                          >
                            SELL ({selectedAsset.prefix}
                            {selectedAsset.bid.toFixed(selectedAsset.decimals)})
                          </button>
                        </div>

                        <div className="mt-2.5 pt-2 border-t border-subtle/50 flex items-center justify-between text-[11px]">
                          <button
                            type="button"
                            onClick={() =>
                              handleOpenOrder(
                                selectedAsset.symbol,
                                'BUY',
                                selectedAsset.price,
                                'LIMIT',
                                selectedAsset.price
                              )
                            }
                            className="text-sky-400 hover:text-sky-300 hover:underline font-mono text-xs font-semibold"
                          >
                            + Ordre Limite (Carnet L2)
                          </button>
                          <span className="text-[10px] text-slate-500 truncate max-w-[140px]">
                            {selectedAsset.sourceLabel}
                          </span>
                        </div>
                      </div>
                    )}

                    {(rightPanelTab === 'COMBINED' || rightPanelTab === 'ORDERBOOK') && (
                      <OrderBookWidget
                        symbol={effectiveSelectedSymbol}
                        currentPrice={selectedAsset?.price ?? null}
                        compact={rightPanelTab === 'COMBINED'}
                        onSelectPrice={(price, side) => {
                          handleOpenOrder(effectiveSelectedSymbol, side, price, 'LIMIT', price);
                        }}
                      />
                    )}
                  </div>
                </section>
              </div>
            )}

            {/* ── CONVERTISSEUR DEVISES EN DIRECT (BCE) ───────────────────────── */}
        <div className="rounded-2xl border border-slate-800 bg-[#0B1220]/90 p-5 shadow-xl backdrop-blur-sm">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-400">
                <DollarSign className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-white">Convertisseur Devises Réel (Banque Centrale Européenne)</h3>
                <p className="text-xs text-slate-400">Taux de change officiels BCE avec actualisation continue</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-[#070B14] px-3 py-1.5">
                <span className="text-xs text-slate-400">Montant :</span>
                <input
                  type="number"
                  value={convAmount}
                  onChange={e => setConvAmount(Number(e.target.value))}
                  className="w-28 bg-transparent text-right font-mono text-sm font-bold text-white focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-1.5">
                <select
                  value={convFrom}
                  onChange={e => setConvFrom(e.target.value)}
                  className="rounded-xl border border-slate-800 bg-[#070B14] px-3 py-1.5 font-mono text-xs font-semibold text-emerald-400 focus:outline-none"
                >
                  {['EUR', 'USD', 'GBP', 'JPY', 'CHF', 'AUD', 'CAD'].map(c => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
                <ArrowRightLeft className="h-3.5 w-3.5 text-slate-500" />
                <select
                  value={convTo}
                  onChange={e => setConvTo(e.target.value)}
                  className="rounded-xl border border-slate-800 bg-[#070B14] px-3 py-1.5 font-mono text-xs font-semibold text-sky-400 focus:outline-none"
                >
                  {['USD', 'EUR', 'GBP', 'JPY', 'CHF', 'AUD', 'CAD'].map(c => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>

              <button
                onClick={handleConvert}
                disabled={convLoading}
                className="rounded-xl bg-emerald-500 px-4 py-1.5 text-xs font-semibold text-slate-950 transition-all hover:bg-emerald-400"
              >
                {convLoading ? 'Calcul...' : 'Convertir'}
              </button>
            </div>
          </div>

          {convResult && (
            <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/5 px-4 py-2.5 text-xs">
              <div className="flex items-center gap-2">
                <span className="font-mono text-slate-300">
                  {convResult.amount.toLocaleString()} {convResult.fromCurrency} =
                </span>
                <span className="font-mono text-base font-bold text-emerald-400">
                  {convResult.convertedAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 4 })} {convResult.toCurrency}
                </span>
                <span className="text-slate-400">
                  (1 {convResult.fromCurrency} = {convResult.exchangeRate} {convResult.toCurrency})
                </span>
              </div>
              <div className="flex items-center gap-2 text-[11px] text-slate-500">
                <Calendar className="h-3 w-3" />
                <span>Date de référence BCE : {convResult.rateDate}</span>
                <span>•</span>
                <span>{convResult.marketDataSource}</span>
              </div>
            </div>
          )}
        </div>

        {/* ── SECTION 1 : FOREX MARKET ────────────────────────────────────── */}
        {(activeTab === 'ALL' || activeTab === 'FOREX') && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-400">
                  <ArrowRightLeft className="h-4 w-4" />
                </span>
                <h2 className="text-lg font-bold text-white">Bureau Devises Forex • Spreads & Négociation 24/5</h2>
              </div>
              <span className="text-xs text-slate-400">
                Source : Banque Centrale Européenne (BCE) • Exécution Bid (Vente) / Ask (Achat)
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {forexQuotes.map(fx => {
                const isSelectedFx = effectiveSelectedSymbol === fx.symbol;
                return (
                <div
                  key={fx.symbol}
                  onClick={() => handleSelectAsset(fx.symbol, true)}
                  className={`group relative overflow-hidden rounded-2xl border p-4 cursor-pointer transition-all ${
                    isSelectedFx
                      ? 'border-sky-400/80 bg-[#131F36] shadow-[0_0_24px_rgba(56,189,248,0.25)] ring-1 ring-sky-400/40'
                      : 'border-slate-800/90 bg-[#0B1220] hover:border-sky-500/40 hover:shadow-xl hover:shadow-sky-500/5'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <AssetLogo symbol={fx.symbol} size="md" />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white group-hover:text-sky-300 truncate">
                          {getAssetDisplay(fx.symbol, fx.displayName).realName}
                        </div>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <span className="font-mono text-[11px] font-semibold text-sky-300">
                            {getAssetDisplay(fx.symbol).displaySymbol}
                          </span>
                          <span className="rounded-md border border-slate-700 bg-slate-800/60 px-1.5 py-0.2 text-[9px] font-semibold text-slate-300">
                            {fx.spreadPips} pips
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="text-right">
                      <div className="font-mono text-base font-extrabold text-white">
                        {fx.midPrice.toFixed(fx.pipSize < 0.001 ? 4 : 2)}
                      </div>
                      <div
                        className={`flex items-center justify-end gap-1 text-[11px] font-semibold ${
                          fx.change24hPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {fx.change24hPct >= 0 ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
                        <span>{fx.change24hPct >= 0 ? '+' : ''}{fx.change24hPct.toFixed(2)}%</span>
                      </div>
                    </div>
                  </div>

                  {/* Bid & Ask Execution Buttons */}
                  <div className="mt-4 grid grid-cols-2 gap-2">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleSelectAsset(fx.symbol);
                        handleOpenOrder(fx.symbol, 'SELL', fx.bid);
                      }}
                      className="group/btn flex flex-col items-center justify-center rounded-xl border border-rose-500/30 bg-rose-500/10 py-2 transition-all hover:bg-rose-500 hover:text-white"
                    >
                      <span className="text-[10px] font-bold text-rose-400 group-hover/btn:text-white">VENTE (BID)</span>
                      <span className="font-mono text-xs font-extrabold text-white">
                        {fx.bid.toFixed(fx.pipSize < 0.001 ? 4 : 2)}
                      </span>
                    </button>

                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleSelectAsset(fx.symbol);
                        handleOpenOrder(fx.symbol, 'BUY', fx.ask);
                      }}
                      className="group/btn flex flex-col items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/10 py-2 transition-all hover:bg-emerald-500 hover:text-white"
                    >
                      <span className="text-[10px] font-bold text-emerald-400 group-hover/btn:text-white">ACHAT (ASK)</span>
                      <span className="font-mono text-xs font-extrabold text-white">
                        {fx.ask.toFixed(fx.pipSize < 0.001 ? 4 : 2)}
                      </span>
                    </button>
                  </div>

                  {/* Pip value & Session metadata */}
                  <div className="mt-3 flex items-center justify-between border-t border-slate-800/80 pt-2.5 text-[10px] text-slate-400">
                    <span>Valeur pip : <strong className="text-slate-200">${fx.pipValueUsd.toFixed(2)}</strong></span>
                    <span className="flex items-center gap-1 text-sky-400 font-semibold">
                      <BarChart2 className="h-3 w-3" />
                      {isSelectedFx ? 'Courbe active' : 'Voir courbe'}
                    </span>
                  </div>
                </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ── SECTION 2 : FIXED INCOME / OBLIGATIONS ──────────────────────── */}
        {(activeTab === 'ALL' || activeTab === 'BOND') && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-500/20 text-indigo-400">
                  <Landmark className="h-4 w-4" />
                </span>
                <h2 className="text-lg font-bold text-white">Obligations & Courbe des Taux (Fixed Income)</h2>
              </div>
              <span className="text-xs text-slate-400">
                Calculs certifiés : Rendement actuel, YTM approximé, Macaulay & Modified Duration
              </span>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-[#0B1220] shadow-xl">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 bg-[#070B14]/80 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    <th className="px-4 py-3.5">Instrument / Émetteur</th>
                    <th className="px-3 py-3.5 text-right">Cours Propre (Clean)</th>
                    <th className="px-3 py-3.5 text-right">Cours Sale (Dirty)</th>
                    <th className="px-3 py-3.5 text-right">Coupon Annuel</th>
                    <th className="px-3 py-3.5 text-right">Rendement Actuel</th>
                    <th className="px-3 py-3.5 text-right">YTM (À Échéance)</th>
                    <th className="px-3 py-3.5 text-right">Duration Modifiée</th>
                    <th className="px-3 py-3.5 text-center">Échéance</th>
                    <th className="px-4 py-3.5 text-center">Négociation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 font-mono">
                  {bonds.map(b => {
                    const isSelectedBond = effectiveSelectedSymbol === b.symbol;
                    return (
                    <tr
                      key={b.symbol}
                      onClick={() => handleSelectAsset(b.symbol, true)}
                      className={`cursor-pointer transition-colors ${
                        isSelectedBond ? 'bg-sky-500/10' : 'hover:bg-slate-800/30'
                      }`}
                    >
                      <td className="px-4 py-3 font-sans">
                        <div className="flex items-center gap-2.5">
                          <AssetLogo symbol={b.symbol} size="md" />
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-white">
                                {getAssetDisplay(b.symbol, b.displayName).realName}
                              </span>
                              <span className="rounded-md border border-indigo-500/30 bg-indigo-500/10 px-1.5 py-0.5 font-mono text-[10px] font-bold text-indigo-400">
                                {getAssetDisplay(b.symbol).displaySymbol}
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-400">{b.issuerName}</div>
                          </div>
                        </div>
                      </td>

                      <td className="px-3 py-3 text-right font-bold text-white">
                        ${b.cleanPrice.toFixed(2)}
                      </td>

                      <td className="px-3 py-3 text-right text-indigo-300">
                        ${b.dirtyPrice.toFixed(2)}
                        <span className="block text-[10px] text-slate-500">+{b.accruedInterest.toFixed(2)}$ courus</span>
                      </td>

                      <td className="px-3 py-3 text-right text-slate-300 font-sans">
                        <span className="font-mono font-semibold text-white">{b.couponRate.toFixed(2)}%</span>
                        <span className="block text-[10px] text-slate-500">{b.paymentFrequency}</span>
                      </td>

                      <td className="px-3 py-3 text-right text-emerald-400 font-bold">
                        {b.currentYield.toFixed(2)}%
                      </td>

                      <td className="px-3 py-3 text-right text-amber-400 font-bold">
                        {b.yieldToMaturity.toFixed(2)}%
                      </td>

                      <td className="px-3 py-3 text-right text-indigo-400 font-semibold">
                        {b.modifiedDuration.toFixed(2)} ans
                        <span className="block text-[10px] text-slate-500">Mac: {b.macaulayDuration.toFixed(1)}a</span>
                      </td>

                      <td className="px-3 py-3 text-center text-slate-300">
                        {b.maturityYears.toFixed(1)} ans
                      </td>

                      <td className="px-4 py-3 text-center font-sans">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSelectAsset(b.symbol, true);
                            }}
                            className={`rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition-all flex items-center gap-1 ${
                              isSelectedBond
                                ? 'border-sky-400 bg-sky-500/20 text-sky-300'
                                : 'border-slate-700 bg-[#070B14] text-slate-300 hover:border-sky-500/50 hover:text-sky-300'
                            }`}
                          >
                            <BarChart2 className="w-3.5 h-3.5" />
                            Courbe
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSelectAsset(b.symbol);
                              handleOpenOrder(b.symbol, 'BUY', b.cleanPrice);
                            }}
                            className="rounded-xl border border-indigo-500/40 bg-indigo-500/20 px-3 py-1.5 text-xs font-semibold text-indigo-300 transition-all hover:bg-indigo-500 hover:text-white"
                          >
                            Ordre
                          </button>
                        </div>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ── SECTION 3 : COMMODITIES / MATIÈRES PREMIÈRES ────────────────── */}
        {(activeTab === 'ALL' || activeTab === 'COMMODITY') && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-pink-500/20 text-pink-400">
                  <Flame className="h-4 w-4" />
                </span>
                <h2 className="text-lg font-bold text-white">Matières Premières, Énergie & Agriculture</h2>
              </div>
              <span className="text-xs text-slate-400">
                Contrats Spot physiques & indices à terme de référence (Finnhub Quotes)
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {commodities.map(c => {
                const groupColor =
                  c.commodityGroup === 'PRECIOUS_METALS'
                    ? 'border-amber-500/30 text-amber-400 bg-amber-500/10'
                    : c.commodityGroup === 'ENERGY'
                    ? 'border-rose-500/30 text-rose-400 bg-rose-500/10'
                    : c.commodityGroup === 'INDUSTRIAL_METALS'
                    ? 'border-cyan-500/30 text-cyan-400 bg-cyan-500/10'
                    : 'border-emerald-500/30 text-emerald-400 bg-emerald-500/10';

                const isSelectedCmd = effectiveSelectedSymbol === c.symbol;

                return (
                  <div
                    key={c.symbol}
                    onClick={() => handleSelectAsset(c.symbol, true)}
                    className={`group flex flex-col justify-between rounded-2xl border p-4 cursor-pointer transition-all ${
                      isSelectedCmd
                        ? 'border-sky-400/80 bg-[#131F36] shadow-[0_0_24px_rgba(56,189,248,0.25)] ring-1 ring-sky-400/40'
                        : 'border-slate-800 bg-[#0B1220] hover:border-pink-500/40 hover:shadow-xl'
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className={`inline-block rounded-md border px-2 py-0.5 text-[10px] font-bold ${groupColor}`}>
                              {c.commodityGroup}
                            </span>
                            <span className="text-[10px] text-sky-400 font-semibold flex items-center gap-1">
                              <BarChart2 className="h-3 w-3" />
                              {isSelectedCmd ? 'Actif' : 'Courbe'}
                            </span>
                          </div>
                          <div className="mt-2 flex items-center gap-2.5">
                            <AssetLogo symbol={c.symbol} size="md" />
                            <div className="min-w-0">
                              <h3 className="text-sm font-bold text-white leading-tight truncate">
                                {getAssetDisplay(c.symbol, c.displayName).realName}
                              </h3>
                              <span className="font-mono text-[11px] font-semibold text-sky-300">
                                {getAssetDisplay(c.symbol).displaySymbol}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="text-right">
                          <div className="font-mono text-base font-extrabold text-white">${c.currentPrice.toFixed(2)}</div>
                          <div
                            className={`flex items-center justify-end gap-1 text-[11px] font-semibold ${
                              c.change24hPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {c.change24hPct >= 0 ? '+' : ''}{c.change24hPct.toFixed(2)}%
                          </div>
                        </div>
                      </div>

                      {/* Physical backing description */}
                      <div className="mt-3 rounded-xl border border-slate-800/80 bg-[#070B14]/70 p-2.5 text-[11px] text-slate-400">
                        <span className="font-semibold text-slate-300">Sous-jacent & Unité : </span>
                        {c.unit} • {c.physicalBacking}
                      </div>
                    </div>

                    <div className="mt-4 flex items-center gap-2 border-t border-slate-800/80 pt-3">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleSelectAsset(c.symbol);
                          handleOpenOrder(c.symbol, 'SELL', c.bid);
                        }}
                        className="flex-1 rounded-xl border border-rose-500/30 bg-rose-500/10 py-1.5 text-center font-mono text-xs font-bold text-rose-300 transition-all hover:bg-rose-500 hover:text-white"
                      >
                        Vendre ${c.bid.toFixed(2)}
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleSelectAsset(c.symbol);
                          handleOpenOrder(c.symbol, 'BUY', c.ask);
                        }}
                        className="flex-1 rounded-xl border border-emerald-500/30 bg-emerald-500/10 py-1.5 text-center font-mono text-xs font-bold text-emerald-300 transition-all hover:bg-emerald-500 hover:text-white"
                      >
                        Acheter ${c.ask.toFixed(2)}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ── SECTION 4 : ALLOCATION MULTI-ACTIFS & RISQUE ─────────────────── */}
        {(activeTab === 'ALL' || activeTab === 'PORTFOLIO') && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-sky-500/20 text-sky-400">
                  <PieChartIcon className="h-4 w-4" />
                </span>
                <h2 className="text-lg font-bold text-white">Allocation & Diversification Multi-Actifs</h2>
              </div>
              <span className="text-xs text-slate-400">
                Liquidités, Actions par domaine (Tech, Finance...), Matières Premières, Forex & Obligations
              </span>
            </div>

            {allocation && (
              <div className="rounded-2xl border border-slate-800 bg-[#0B1220] p-4 sm:p-5 shadow-xl flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <span
                    className={`flex h-10 w-10 items-center justify-center rounded-xl shrink-0 ${
                      allocation.isDiversified ? 'bg-emerald-500/20 text-emerald-400' : 'bg-amber-500/20 text-amber-400'
                    }`}
                  >
                    {allocation.isDiversified ? <ShieldCheck className="h-6 w-6" /> : <AlertTriangle className="h-6 w-6" />}
                  </span>
                  <div>
                    <div className="text-sm font-bold text-white">
                      {allocation.isDiversified ? 'Portefeuille Bien Diversifié' : 'Diversification Partielle'}
                    </div>
                    <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">
                      {allocation.riskCommentary}
                    </p>
                    <span className="inline-block text-[11px] text-slate-400 mt-0.5">
                      {allocation.isDiversified ? 'Conforme aux limites institutionnelles' : 'Concentration sectorielle élevée'}
                    </span>
                  </div>
                </div>

                {allocation.concentrationAlerts && allocation.concentrationAlerts.length > 0 && (
                  <div className="flex flex-col gap-1.5 lg:max-w-md">
                    {allocation.concentrationAlerts.map((alert, idx) => (
                      <div key={idx} className="flex items-center gap-2 text-xs text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-lg px-3 py-1.5">
                        <AlertTriangle className="h-3.5 w-3.5 flex-shrink-0" />
                        <span>{alert}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <PortfolioDiversificationChart
              summary={portfolioSummary}
              positions={positions}
              onSelectSymbol={(sym, price) => handleOpenOrder(sym, 'BUY', price ?? 100)}
              compactHeader
            />
          </div>
        )}
          </>
        )}

        {/* Modal d'Ordre pour tous les actifs */}
        {orderState.isOpen && (
          <OrderModal
            isOpen={orderState.isOpen}
            symbol={orderState.symbol}
            lastPrice={orderState.price}
            initialSide={orderState.side}
            initialOrderType={orderState.orderType || 'MARKET'}
            initialLimitPrice={orderState.limitPrice}
            initialQty={orderState.quantity || null}
            initialStopLoss={orderState.stopLoss || null}
            initialTakeProfit={orderState.takeProfit || null}
            sessionId={0}
            onClose={() => setOrderState(prev => ({ ...prev, isOpen: false }))}
            onFilled={(fill) => {
              loadAllData();
              setOrderState(prev => ({ ...prev, isOpen: false }));
              if (fill?.status === 'PENDING') {
                notifyPendingOrdersUpdated();
              } else {
                toast.success('Ordre exécuté', `Ordre sur ${orderState.symbol} exécuté avec succès.`);
              }
            }}
          />
        )}

        <VoiceTradingDeskModal
          isOpen={showVoiceDesk}
          onClose={() => setShowVoiceDesk(false)}
          selectedSymbol={orderState.symbol || 'AAPL'}
          onOpenOrderModal={(params) => {
            setOrderState({
              isOpen: true,
              symbol: params.symbol,
              side: params.side,
              price: null,
              orderType: params.orderType,
              limitPrice: params.limitPrice ?? undefined,
              quantity: params.quantity,
              stopLoss: params.stopLoss ?? undefined,
              takeProfit: params.takeProfit ?? undefined,
            });
          }}
          onOrderFilled={() => {
            loadAllData();
          }}
        />
      </PageTransition>
    </AppShell>
  );
};
