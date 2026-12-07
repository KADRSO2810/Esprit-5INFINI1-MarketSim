import React, { useEffect, useId, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Link } from 'react-router-dom';
import {
  Wallet,
  CreditCard,
  Coins,
  Receipt,
  PieChart,
  ShieldAlert,
  Shield,
  SlidersHorizontal,
  Lock,
  Unlock,
  Plus,
  Minus,
  Sparkles,
  ArrowRight,
  RotateCw,
  Wifi,
  ChevronRight,
  TrendingUp,
  TrendingDown,
  Clock,
} from 'lucide-react';
import {
  PortfolioSummary,
  PositionItem,
  TradeItem,
  WalletDeckResponse,
  getWalletDeck,
} from '../../api/trading';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { AnimatedNumber, AssetLogo } from '../ui';
import { WalletCardHolder } from './WalletCardHolder';
import { PortfolioDiversificationChart } from '../PortfolioDiversificationChart';
import { PortfolioRiskAnalyticsView } from '../risk/PortfolioRiskAnalyticsView';
import { usePendingLimitOrders } from '../../hooks/usePendingLimitOrders';
import { PendingLimitOrdersList } from '../trading/PendingLimitOrdersList';

export type WalletCompartment =
  | 'bifold'
  | 'cards'
  | 'assets'
  | 'orders'
  | 'receipts'
  | 'analytics';

interface PhysicalWalletViewProps {
  summary: PortfolioSummary | null;
  positions: PositionItem[];
  trades: TradeItem[];
  onBuy: (symbol: string, currentPrice?: number) => void;
  onSell: (symbol: string, currentPrice?: number, quantity?: number) => void;
  onOpenSlTp: (pos: PositionItem) => void;
  onOpenLimits?: () => void;
  onRefresh?: () => void;
  deckVersion?: number;
  fullPage?: boolean;
  pendingOrdersState?: ReturnType<typeof usePendingLimitOrders>;
  focusOrdersNonce?: number;
}

const fmtUsd = (n: number, decimals = 2) =>
  `$${Math.abs(n).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;

export const PhysicalWalletView: React.FC<PhysicalWalletViewProps> = ({
  summary,
  positions,
  trades,
  onBuy,
  onSell,
  onOpenSlTp,
  onOpenLimits,
  onRefresh,
  deckVersion = 0,
  fullPage = false,
  pendingOrdersState,
  focusOrdersNonce = 0,
}) => {
  const uid = useId().replace(/:/g, '');
  const { user } = useAuth();
  const { isDark } = useTheme();

  const internalPending = usePendingLimitOrders(0, 10000, !pendingOrdersState);
  const pending = pendingOrdersState ?? internalPending;

  const [isWalletOpen, setIsWalletOpen] = useState(true);
  const [compartment, setCompartment] = useState<WalletCompartment>('bifold');
  const [analyticsSubTab, setAnalyticsSubTab] = useState<'contenu' | 'risk'>('contenu');
  const [bifoldSelectedCard, setBifoldSelectedCard] = useState<number>(0);
  const [bifoldCardFlipped, setBifoldCardFlipped] = useState<boolean>(false);
  const [walletDeck, setWalletDeck] = useState<WalletDeckResponse | null>(null);

  useEffect(() => {
    if (focusOrdersNonce > 0) {
      setIsWalletOpen(true);
      setCompartment('orders');
    }
  }, [focusOrdersNonce]);

  useEffect(() => {
    let active = true;
    getWalletDeck(0)
      .then((res) => {
        if (active) setWalletDeck(res);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [deckVersion, summary?.cash, summary?.equity, positions.length, compartment]);

  const cash = summary?.cash ?? 0;
  const freeLiquidity = walletDeck?.freeLiquidityCash ?? cash;
  const allocatedCardsTotal = walletDeck?.allocatedCardsTotal ?? 0;
  const equity = summary?.equity ?? 0;
  const unrealized = summary?.unrealizedPnl ?? 0;
  const realized = summary?.realizedPnl ?? 0;
  const netPnl = unrealized + realized;

  const holderName = user?.email
    ? user.email.split('@')[0].replace(/[._-]/g, ' ').toUpperCase().slice(0, 20)
    : 'TRADER VIP';

  const bifoldCards = [
    {
      title: 'Carte Liquidité',
      sub: 'SOURCE DISPONIBLE',
      val: fmtUsd(freeLiquidity),
      net: 'FUNDING USD',
      last4: '9011',
      grad: 'from-[#083529] via-[#051F19] to-[#0D4D3C]',
      border: 'border-emerald-400/40',
      accent: 'text-emerald-300',
    },
    ...(walletDeck?.cards ?? []).map((c) => ({
      title: c.cardLabel,
      sub: `${c.assetClass} · MAX ${c.riskMaxPct.toFixed(0)}% · HDSF ${c.structurerTargetPct.toFixed(1)}%`,
      val: fmtUsd(c.allocatedCash),
      net: c.assetClass,
      last4: c.last4,
      grad:
        c.cardTheme === 'gold'
          ? 'from-[#422D0C] via-[#261905] to-[#5B3D0E]'
          : c.cardTheme === 'crimson'
            ? 'from-[#451120] via-[#240812] to-[#5E172B]'
            : c.cardTheme === 'sapphire'
              ? 'from-[#132654] via-[#0B1531] to-[#1E3A7A]'
              : c.cardTheme === 'emerald'
                ? 'from-[#083529] via-[#051F19] to-[#0D4D3C]'
                : 'from-[#162033] via-[#0B111E] to-[#1D2B42]',
      border: 'border-sky-400/35',
      accent: 'text-sky-300',
    })),
    {
      title: 'MarketSim Black',
      sub: 'EQUITY TOTALE',
      val: fmtUsd(equity),
      net: 'QUANT VIP',
      last4: '2026',
      grad: 'from-[#162033] via-[#0B111E] to-[#1D2B42]',
      border: 'border-sky-400/35',
      accent: 'text-sky-300',
    },
  ];

  const activeBifoldCard = bifoldCards[bifoldSelectedCard] ?? bifoldCards[0];

  const compartments: Array<{
    id: WalletCompartment;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'bifold', label: 'Portefeuille', icon: Wallet },
    { id: 'cards', label: 'Mes Cartes', icon: CreditCard, badge: walletDeck?.cards.length },
    { id: 'assets', label: 'Casier Titres', icon: Coins, badge: positions.length },
    { id: 'orders', label: 'Ordres Limites', icon: Clock, badge: pending.orders.length },
    { id: 'receipts', label: 'Reçus', icon: Receipt, badge: trades.length },
    { id: 'analytics', label: 'Contenu & VaR', icon: PieChart },
  ];

  return (
    <div
      className={`relative rounded-2xl border overflow-hidden transition-all duration-300 ${
        isDark
          ? 'bg-gradient-to-b from-[#131C2D] via-[#0B1220] to-[#080D18] border-amber-500/20 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.8)]'
          : 'bg-gradient-to-b from-slate-100 via-white to-slate-50 border-slate-300/80 shadow-xl'
      }`}
    >
      {/* Subtle outer leather stitched border */}
      <div
        className={`pointer-events-none absolute inset-2 rounded-xl border border-dashed z-0 ${
          isDark ? 'border-amber-300/12' : 'border-slate-300/75'
        }`}
      />

      {/* Ambient Aura reflecting PnL (static gradient -> zéro repaint blur) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 right-12 w-72 h-72 rounded-full opacity-25"
        style={{
          background:
            netPnl >= 0
              ? 'radial-gradient(circle, rgba(16,185,129,0.55), transparent 70%)'
              : 'radial-gradient(circle, rgba(244,63,94,0.55), transparent 70%)',
        }}
      />

      {/* Top Physical Wallet Spine / Clasp Bar */}
      <div
        className={`relative z-10 px-4 sm:px-5 py-3 border-b flex flex-wrap items-center justify-between gap-3 ${
          isDark ? 'border-white/10 bg-[#0D1524]/80' : 'border-slate-200 bg-slate-900 text-white'
        }`}
      >
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setIsWalletOpen((o) => !o)}
            className={`px-2.5 py-1.5 rounded-xl border flex items-center gap-1.5 text-[11px] font-mono font-bold transition-colors duration-150 active:scale-[0.96] shadow-md ${
              isWalletOpen
                ? 'bg-amber-400/15 hover:bg-amber-400/25 border-amber-400/45 text-amber-300'
                : 'bg-emerald-500/20 hover:bg-emerald-500/30 border-emerald-400/50 text-emerald-300'
            }`}
            title={isWalletOpen ? 'Refermer le fermoir du portefeuille' : 'Déverrouiller et ouvrir le portefeuille'}
          >
            {isWalletOpen ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
            <span>{isWalletOpen ? 'Ouvert' : 'Fermé'}</span>
          </button>

          <div>
            <div className="text-xs font-bold tracking-wide text-white flex items-center gap-1.5">
              <span>MON PORTEFEUILLE RÉEL</span>
              <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                CUIR &amp; COFFRE 3D
              </span>
            </div>
            <div className="text-[10px] font-mono text-slate-400">
              Titulaire : {holderName} · {positions.length} titre{positions.length > 1 ? 's' : ''} · Liquidité{' '}
              <span className="text-emerald-300 font-semibold">{fmtUsd(freeLiquidity)}</span>
              {allocatedCardsTotal > 0 && (
                <>
                  {' '}· Cartes <span className="text-sky-300 font-semibold">{fmtUsd(allocatedCardsTotal)}</span>
                </>
              )}
              {pending.orders.length > 0 && (
                <>
                  {' '}·{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setIsWalletOpen(true);
                      setCompartment('orders');
                    }}
                    className="text-amber-300 font-semibold hover:underline"
                  >
                    {pending.orders.length} ordre{pending.orders.length > 1 ? 's' : ''} L2
                  </button>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Summary Badges */}
        <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
          <div className="px-2.5 py-1 rounded-lg bg-black/30 border border-white/10">
            <span className="text-slate-400 mr-1.5">Equity</span>
            <strong className="text-white tabular-nums">
              <AnimatedNumber value={equity} format={(v) => fmtUsd(v)} />
            </strong>
          </div>
          <div
            className={`px-2.5 py-1 rounded-lg border ${
              netPnl >= 0
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
            }`}
          >
            <span className="opacity-75 mr-1">PnL</span>
            <strong className="tabular-nums">
              {netPnl >= 0 ? '+' : '-'}{fmtUsd(netPnl)}
            </strong>
          </div>
        </div>
      </div>

      {/* Closed vs Open Wallet State */}
      <AnimatePresence mode="wait">
        {!isWalletOpen ? (
          <motion.div
            key="wallet-closed"
            initial={{ opacity: 0, rotateX: -12, scale: 0.97 }}
            animate={{ opacity: 1, rotateX: 0, scale: 1 }}
            exit={{ opacity: 0, rotateX: 12, scale: 0.97 }}
            transition={{ type: 'spring', stiffness: 260, damping: 24 }}
            onClick={() => setIsWalletOpen(true)}
            className="relative z-10 p-6 sm:p-8 flex flex-col items-center justify-center cursor-pointer select-none"
          >
            <div className="relative w-full max-w-md rounded-2xl bg-gradient-to-br from-[#1C2436] via-[#101623] to-[#1A2130] border-2 border-amber-400/35 hover:border-amber-400/65 p-6 shadow-[0_24px_50px_rgba(0,0,0,0.65)] overflow-hidden transition-colors duration-150">
              {/* Peeking banknotes & card edges at top of closed wallet */}
              <div className="flex justify-center gap-2 -mt-8 mb-4 opacity-80">
                <div className="w-24 h-6 rounded-t-lg bg-emerald-700/80 border border-emerald-300/40" />
                <div className="w-24 h-6 rounded-t-lg bg-sky-700/80 border border-sky-300/40" />
                <div className="w-24 h-6 rounded-t-lg bg-amber-700/80 border border-amber-300/40" />
              </div>

              <div className="border border-dashed border-amber-300/25 rounded-xl p-5 flex flex-col items-center text-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-amber-400/15 border border-amber-400/40 flex items-center justify-center shadow-inner">
                  <Wallet className="w-6 h-6 text-amber-300" />
                </div>
                <div>
                  <div className="text-sm font-extrabold tracking-widest uppercase text-amber-200">
                    MARKETSIM LEATHER VAULT
                  </div>
                  <div className="text-xs font-mono text-slate-400 mt-1">
                    {fmtUsd(freeLiquidity)} liquidité · {fmtUsd(allocatedCardsTotal)} sur cartes · {positions.length} actif{positions.length > 1 ? 's' : ''}
                  </div>
                </div>
                <span className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-amber-400 text-slate-950 text-xs font-bold shadow-lg mt-1">
                  <Unlock className="w-3.5 h-3.5" /> Ouvrir les casiers du portefeuille
                </span>
              </div>
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="wallet-open"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.25 }}
            className="relative z-10 p-4 sm:p-5 space-y-4"
          >
            {/* Interactive Compartment Navigation ("Les Casiers") */}
            <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-[#070B14]/75 border border-white/10">
              {compartments.map((tab) => {
                const Icon = tab.icon;
                const active = compartment === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setCompartment(tab.id)}
                    className={`relative px-3 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-1.5 transition-colors z-0 ${
                      active ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId={`wallet-tab-${uid}`}
                        transition={{ type: 'spring', stiffness: 450, damping: 34 }}
                        className="pointer-events-none absolute inset-0 rounded-lg bg-gradient-to-r from-sky-500/25 to-emerald-500/20 border border-sky-400/40 -z-10"
                      />
                    )}
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{tab.label}</span>
                    {tab.badge !== undefined && (
                      <span
                        className={`px-1.5 py-0.2 rounded text-[10px] font-mono tabular-nums ${
                          active ? 'bg-white/15 text-white' : 'bg-[#142035] text-slate-400'
                        }`}
                      >
                        {tab.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Active Compartment Stage */}
            <AnimatePresence mode="wait">
              {compartment === 'bifold' && (
                <motion.div
                  key="comp-bifold"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.22 }}
                  className="space-y-4"
                >
                  {/* Split Bifold Physical Wallet: Left = Billfold Cash Pocket, Right = Card Slots */}
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
                    {/* LEFT WING: Carte Liquidité Centrale & Partitionnement vers Cartes d'Actifs */}
                    <div
                      className={`lg:col-span-6 rounded-2xl border p-4 relative overflow-hidden flex flex-col justify-between ${
                        isDark
                          ? 'bg-gradient-to-b from-[#0D1E22] via-[#0B1422] to-[#090F1A] border-emerald-500/25'
                          : 'bg-white border-slate-200 shadow-sm'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1">
                            <Wallet className="w-3.5 h-3.5" /> Carte Liquidité Centrale
                          </span>
                          <div className={`text-xl sm:text-2xl font-black font-mono tabular-nums mt-0.5 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                            <AnimatedNumber value={freeLiquidity} format={(v) => fmtUsd(v)} />
                          </div>
                          <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                            Total cash : {fmtUsd(cash)} · Alloué sur cartes :{' '}
                            <span className="text-sky-300 font-semibold">{fmtUsd(allocatedCardsTotal)}</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setCompartment('cards')}
                          className="text-[10px] font-mono text-emerald-300 hover:text-emerald-200 bg-emerald-500/10 border border-emerald-500/30 px-2.5 py-1 rounded-lg flex items-center gap-1 transition"
                        >
                          Partitionner <ChevronRight className="w-3 h-3" />
                        </button>
                      </div>

                      {/* Aperçu du partitionnement sur les Cartes d'Actifs */}
                      <div className="my-3 space-y-1.5">
                        <div className="text-[9px] font-mono uppercase tracking-wider text-slate-400 flex justify-between">
                          <span>Répartition par Carte d’Actif (Achats uniquement)</span>
                          <span>Solde Carte</span>
                        </div>
                        {(walletDeck?.cards ?? []).length === 0 ? (
                          <div className="py-4 text-center rounded-xl border border-dashed border-white/15 text-[11px] font-mono text-slate-400">
                            Aucune carte d’actif créée — ouvrez « Mes Cartes » pour créer et alimenter vos cartes.
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                            {(walletDeck?.cards ?? []).map((c) => {
                              const pctOfCap =
                                c.riskMaxAmount > 0
                                  ? Math.min(100, (c.allocatedCash / c.riskMaxAmount) * 100)
                                  : 0;
                              return (
                                <button
                                  key={c.id}
                                  type="button"
                                  onClick={() => setCompartment('cards')}
                                  className="text-left rounded-xl bg-[#070B14]/70 hover:bg-[#0D1729] border border-white/10 hover:border-sky-400/40 px-2.5 py-2 transition"
                                >
                                  <div className="flex items-center justify-between gap-1 text-[10px] font-mono">
                                    <span className="font-bold text-white truncate">{c.cardLabel}</span>
                                    <span
                                      className={`font-bold tabular-nums ${
                                        c.allocatedCash > 0 ? 'text-sky-300' : 'text-slate-500'
                                      }`}
                                    >
                                      {fmtUsd(c.allocatedCash)}
                                    </span>
                                  </div>
                                  <div className="mt-1 h-1 rounded-full bg-slate-800 overflow-hidden">
                                    <div
                                      style={{ width: `${Math.max(c.allocatedCash > 0 ? 4 : 0, pctOfCap)}%` }}
                                      className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-sky-400 transition-all duration-300"
                                    />
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {/* Rule footer + Quick jump to Mes Cartes */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
                        <span className="text-[10px] font-mono text-slate-400 flex items-center gap-1">
                          <Sparkles className="w-3 h-3 text-emerald-400 shrink-0" />
                          Achats prélevés sur la carte · Ventes créditées en liquidité
                        </span>
                        <button
                          type="button"
                          onClick={() => setCompartment('cards')}
                          className="px-2.5 py-1 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-[10px] font-mono font-bold text-sky-300 transition flex items-center gap-1"
                        >
                          <CreditCard className="w-3 h-3" /> Gérer / Retirer tout
                        </button>
                      </div>
                    </div>

                    {/* RIGHT WING: Stepped Card Slots + Interactive Mini 3D Pull-Out Card */}
                    <div
                      className={`lg:col-span-6 rounded-2xl border p-4 flex flex-col justify-between ${
                        isDark
                          ? 'bg-gradient-to-b from-[#131C2D] to-[#090F1A] border-sky-500/25'
                          : 'bg-white border-slate-200 shadow-sm'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-sky-400 flex items-center gap-1">
                          <CreditCard className="w-3.5 h-3.5" /> Casier Cartes ({bifoldCards.length}+)
                        </span>
                        <button
                          type="button"
                          onClick={() => setCompartment('cards')}
                          className="text-[10px] font-mono text-sky-300 hover:text-sky-200 bg-sky-500/10 border border-sky-500/30 px-2 py-1 rounded-lg flex items-center gap-1 transition"
                        >
                          Toutes &amp; + Ajouter <ChevronRight className="w-3 h-3" />
                        </button>
                      </div>

                      {/* Mini 3D Flippable Pulled Card */}
                      <div className="[perspective:1000px] my-1">
                        <motion.div
                          animate={{ rotateY: bifoldCardFlipped ? 180 : 0 }}
                          transition={{ type: 'spring', stiffness: 280, damping: 26 }}
                          onClick={() => setBifoldCardFlipped((f) => !f)}
                          style={{ transformStyle: 'preserve-3d' }}
                          className="relative w-full h-32 rounded-xl cursor-pointer select-none shadow-xl"
                        >
                          <div
                            style={{ backfaceVisibility: 'hidden' }}
                            className={`keep-dark absolute inset-0 rounded-xl bg-gradient-to-br ${activeBifoldCard.grad} border ${activeBifoldCard.border} p-3.5 flex flex-col justify-between overflow-hidden`}
                          >
                            <div className="flex items-center justify-between">
                              <div>
                                <div className="text-[9px] font-mono text-white/60">{activeBifoldCard.sub}</div>
                                <div className="text-xs font-bold text-white">{activeBifoldCard.title}</div>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <Wifi className="w-3.5 h-3.5 text-white/70 rotate-90" />
                                <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-white/10 text-white border border-white/15">
                                  {activeBifoldCard.net}
                                </span>
                              </div>
                            </div>
                            <div className="flex items-end justify-between">
                              <div className="flex items-center gap-2">
                                <div className="w-7 h-5 rounded bg-gradient-to-br from-amber-200 to-amber-500 border border-amber-100/70" />
                                <span className="text-[10px] font-mono text-white/75 tracking-widest">
                                  •••• {activeBifoldCard.last4}
                                </span>
                              </div>
                              <div className={`text-lg font-black font-mono tabular-nums ${activeBifoldCard.accent}`}>
                                {activeBifoldCard.val}
                              </div>
                            </div>
                          </div>

                          <div
                            style={{ backfaceVisibility: 'hidden', transform: 'rotateY(180deg)' }}
                            className={`keep-dark absolute inset-0 rounded-xl bg-gradient-to-bl ${activeBifoldCard.grad} border ${activeBifoldCard.border} p-3.5 flex flex-col justify-between`}
                          >
                            <div className="h-5 -mx-3.5 bg-black/75" />
                            <div className="flex items-center justify-between text-[11px] font-mono text-white">
                              <span>TITULAIRE : {holderName}</span>
                              <span className="text-emerald-300 font-bold">CVV {activeBifoldCard.last4.slice(0, 3)}</span>
                            </div>
                            <div className="text-[10px] font-mono text-white/70 flex items-center justify-between">
                              <span>Cliquer pour retourner</span>
                              <RotateCw className="w-3 h-3" />
                            </div>
                          </div>
                        </motion.div>
                      </div>

                      {/* Staggered Leather Card Slot Selector */}
                      <div className="grid grid-cols-3 gap-1.5 pt-2">
                        {bifoldCards.map((c, idx) => (
                          <button
                            key={c.title}
                            type="button"
                            onClick={() => {
                              setBifoldSelectedCard(idx);
                              setBifoldCardFlipped(false);
                            }}
                            className={`px-2 py-1.5 rounded-lg border text-left transition ${
                              bifoldSelectedCard === idx
                                ? 'bg-sky-500/15 border-sky-400/50 text-white'
                                : 'bg-[#070B14]/60 border-white/10 text-slate-400 hover:text-white'
                            }`}
                          >
                            <div className="text-[10px] font-bold truncate">{c.title}</div>
                            <div className="text-[9px] font-mono opacity-80 truncate">{c.val}</div>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Compact Pending Limit Orders Tray inside default Bifold view */}
                  <PendingLimitOrdersList
                    orders={pending.orders}
                    loading={pending.loading}
                    cancellingId={pending.cancellingId}
                    error={pending.error}
                    variant="compact"
                    maxCompactItems={5}
                    onCancel={pending.cancelOrder}
                    onRefresh={() => void pending.refresh(false)}
                    onViewAll={() => setCompartment('orders')}
                  />

                  {/* BOTTOM TRAY INSIDE BIFOLD: Asset Vault Slots ("Casier des Titres en Portefeuille") */}
                  <div
                    className={`rounded-2xl border p-4 ${
                      isDark ? 'bg-[#0A111E]/90 border-white/10' : 'bg-white border-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                        <Coins className="w-3.5 h-3.5" /> Casier des Actifs &amp; Titres Détenus ({positions.length})
                      </span>
                      {positions.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setCompartment('assets')}
                          className="text-[10px] font-mono text-slate-300 hover:text-white flex items-center gap-1"
                        >
                          Vue détaillée <ArrowRight className="w-3 h-3" />
                        </button>
                      )}
                    </div>

                    {positions.length === 0 ? (
                      <div className="py-5 text-center border border-dashed border-white/10 rounded-xl">
                        <p className="text-xs font-semibold text-slate-300">
                          Aucune carte d’actif dans ce casier pour le moment
                        </p>
                        <p className="text-[11px] text-slate-500 mt-1">
                          Achetez une action, crypto, matière première ou devise : son titre apparaîtra ici sous forme de carte animée.
                        </p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
                        {positions.map((pos) => {
                          const isUp = pos.unrealizedPnl >= 0;
                          return (
                            <div
                              key={pos.symbol}
                              className={`rounded-xl border p-3 transition-colors duration-150 ${
                                isDark
                                  ? 'bg-[#101A2B] border-white/10 hover:border-sky-400/45 hover:bg-[#142238]'
                                  : 'bg-slate-50 border-slate-200 hover:border-sky-400'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  <AssetLogo symbol={pos.symbol} size="sm" />
                                  <div className="min-w-0">
                                    <div className={`text-xs font-bold truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                      {pos.symbol}
                                    </div>
                                    <div className="text-[10px] font-mono text-slate-400">
                                      {Number(pos.quantity).toFixed(4)} · PRU ${Number(pos.avgPrice).toFixed(2)}
                                    </div>
                                  </div>
                                </div>
                                <div className="text-right font-mono tabular-nums">
                                  <div className={`text-xs font-bold ${isUp ? 'text-emerald-400' : 'text-rose-400'}`}>
                                    {isUp ? '+' : '-'}${fmtUsd(pos.unrealizedPnl).replace('$', '')}
                                  </div>
                                  <div className={`text-[10px] ${isUp ? 'text-emerald-400/80' : 'text-rose-400/80'}`}>
                                    {pos.unrealizedPnlPercent >= 0 ? '+' : ''}
                                    {Number(pos.unrealizedPnlPercent).toFixed(2)}%
                                  </div>
                                </div>
                              </div>

                              <div className="mt-2.5 pt-2 border-t border-white/10 flex items-center justify-between gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => onOpenSlTp(pos)}
                                  className="px-2 py-0.5 rounded bg-sky-500/10 border border-sky-500/25 text-[10px] font-mono text-sky-300 hover:bg-sky-500/20 flex items-center gap-1 transition"
                                >
                                  <Shield className="w-2.5 h-2.5" />
                                  {pos.stopLoss || pos.takeProfit ? 'SL/TP ✓' : '+ SL/TP'}
                                </button>
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => onBuy(pos.symbol, pos.lastPrice)}
                                    className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/25 text-[10px] font-bold"
                                    title="Renforcer"
                                  >
                                    +
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onSell(pos.symbol, pos.lastPrice, Number(pos.quantity))}
                                    className="px-2 py-0.5 rounded bg-rose-500/15 border border-rose-500/30 text-rose-300 hover:bg-rose-500/25 text-[10px] font-bold"
                                    title="Vendre"
                                  >
                                    −
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </motion.div>
              )}

              {compartment === 'cards' && (
                <motion.div
                  key="comp-cards"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.22 }}
                >
                  <WalletCardHolder
                    summary={summary}
                    positions={positions}
                    holderEmail={user?.email}
                    onSwitchToAssets={() => setCompartment('assets')}
                    onOpenLimits={onOpenLimits}
                    onDeckUpdated={(updatedDeck) => {
                      setWalletDeck(updatedDeck);
                      onRefresh?.();
                    }}
                    deckVersion={deckVersion}
                  />
                </motion.div>
              )}

              {compartment === 'assets' && (
                <motion.div
                  key="comp-assets"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.22 }}
                >
                  {positions.length === 0 ? (
                    <div className="py-10 text-center rounded-2xl border border-dashed border-white/15">
                      <Coins className="w-8 h-8 text-amber-400 mx-auto mb-2 opacity-80" />
                      <p className="text-sm font-bold text-white">Casier Titres vide</p>
                      <p className="text-xs text-slate-400 mt-1">
                        Vos positions ouvertes s’affichent ici sous forme de jetons &amp; cartes d’actifs interactives.
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                      {positions.map((pos) => {
                        const isUp = pos.unrealizedPnl >= 0;
                        const weightPct = equity > 0 ? Math.min(100, (pos.marketValue / equity) * 100) : 0;
                        return (
                          <div
                            key={pos.symbol}
                            className={`rounded-2xl border p-4 relative overflow-hidden transition-colors duration-150 ${
                              isDark
                                ? 'bg-gradient-to-br from-[#121D31] to-[#0B1220] border-white/12 hover:border-sky-400/45'
                                : 'bg-white border-slate-200 hover:border-sky-400 shadow-sm'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex items-center gap-2.5">
                                <AssetLogo symbol={pos.symbol} size="md" />
                                <div>
                                  <div className={`text-sm font-extrabold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                    {pos.symbol}
                                  </div>
                                  <div className="text-[11px] font-mono text-slate-400">
                                    Qté {Number(pos.quantity).toFixed(4)} · Poids {weightPct.toFixed(1)}%
                                  </div>
                                </div>
                              </div>
                              <div className="text-right font-mono tabular-nums">
                                <div className={`text-sm font-bold flex items-center justify-end gap-1 ${isUp ? 'text-emerald-400' : 'text-rose-400'}`}>
                                  {isUp ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
                                  {isUp ? '+' : '-'}{fmtUsd(pos.unrealizedPnl)}
                                </div>
                                <div className={`text-[11px] ${isUp ? 'text-emerald-300/80' : 'text-rose-300/80'}`}>
                                  ({pos.unrealizedPnlPercent >= 0 ? '+' : ''}{Number(pos.unrealizedPnlPercent).toFixed(2)}%)
                                </div>
                              </div>
                            </div>

                            <div className="mt-3 grid grid-cols-3 gap-2 text-[11px] font-mono bg-[#070B14]/55 rounded-xl p-2.5 border border-white/5">
                              <div>
                                <div className="text-[9px] text-slate-400">PRU MOY.</div>
                                <div className="text-white font-semibold">${Number(pos.avgPrice).toFixed(4)}</div>
                              </div>
                              <div>
                                <div className="text-[9px] text-slate-400">DERNIER</div>
                                <div className="text-sky-300 font-semibold">${Number(pos.lastPrice).toFixed(4)}</div>
                              </div>
                              <div className="text-right">
                                <div className="text-[9px] text-slate-400">VALEUR</div>
                                <div className="text-white font-bold">{fmtUsd(pos.marketValue)}</div>
                              </div>
                            </div>

                            {/* Weight bar */}
                            <div className="mt-2.5 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                              <motion.div
                                initial={{ width: 0 }}
                                animate={{ width: `${Math.max(4, weightPct)}%` }}
                                transition={{ duration: 0.5 }}
                                className={`h-full rounded-full ${isUp ? 'bg-emerald-400' : 'bg-rose-400'}`}
                              />
                            </div>

                            <div className="mt-3 flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                {pos.stopLoss != null && (
                                  <button
                                    type="button"
                                    onClick={() => onOpenSlTp(pos)}
                                    className="px-2 py-0.5 rounded bg-rose-500/10 border border-rose-500/30 text-[10px] font-mono text-rose-300"
                                  >
                                    SL ${Number(pos.stopLoss).toFixed(2)}
                                  </button>
                                )}
                                {pos.takeProfit != null && (
                                  <button
                                    type="button"
                                    onClick={() => onOpenSlTp(pos)}
                                    className="px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30 text-[10px] font-mono text-emerald-300"
                                  >
                                    TP ${Number(pos.takeProfit).toFixed(2)}
                                  </button>
                                )}
                                {pos.stopLoss == null && pos.takeProfit == null && (
                                  <button
                                    type="button"
                                    onClick={() => onOpenSlTp(pos)}
                                    className="px-2.5 py-1 rounded-lg bg-[#070B14] border border-white/10 text-[10px] font-mono text-slate-300 hover:text-sky-300 flex items-center gap-1"
                                  >
                                    <Shield className="w-3 h-3" /> Protéger SL/TP
                                  </button>
                                )}
                              </div>

                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => onOpenSlTp(pos)}
                                  className="p-1.5 rounded-lg bg-sky-500/10 border border-sky-500/25 text-sky-400 hover:bg-sky-500/20"
                                  title="Configurer SL/TP"
                                >
                                  <SlidersHorizontal className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onBuy(pos.symbol, pos.lastPrice)}
                                  className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/25 text-xs font-bold flex items-center gap-1"
                                >
                                  <Plus className="w-3 h-3" /> Acheter
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onSell(pos.symbol, pos.lastPrice, Number(pos.quantity))}
                                  className="px-2.5 py-1 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-300 hover:bg-rose-500/25 text-xs font-bold flex items-center gap-1"
                                >
                                  <Minus className="w-3 h-3" /> Vendre
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </motion.div>
              )}

              {compartment === 'orders' && (
                <motion.div
                  key="comp-orders"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.22 }}
                >
                  <PendingLimitOrdersList
                    orders={pending.orders}
                    loading={pending.loading}
                    cancellingId={pending.cancellingId}
                    error={pending.error}
                    variant="cards"
                    onCancel={pending.cancelOrder}
                    onRefresh={() => void pending.refresh(false)}
                  />
                </motion.div>
              )}

              {compartment === 'receipts' && (
                <motion.div
                  key="comp-receipts"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.22 }}
                >
                  {trades.length === 0 ? (
                    <div className="py-10 text-center rounded-2xl border border-dashed border-white/15">
                      <Receipt className="w-8 h-8 text-sky-400 mx-auto mb-2 opacity-80" />
                      <p className="text-sm font-bold text-white">Pochette Reçus vide</p>
                      <p className="text-xs text-slate-400 mt-1">
                        Chaque ordre exécuté génère un ticket horodaté rangé dans cette pochette.
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[380px] overflow-y-auto pr-1">
                      {trades.slice(0, 24).map((t, idx) => (
                        <motion.div
                          key={t.id}
                          initial={{ opacity: 0, x: -8 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{ delay: idx * 0.025 }}
                          className={`rounded-xl border border-dashed p-3.5 relative ${
                            isDark
                              ? 'bg-[#0C1322] border-slate-700/70'
                              : 'bg-amber-50/40 border-slate-300'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 pb-2 border-b border-dashed border-white/10">
                            <div className="flex items-center gap-2">
                              <AssetLogo symbol={t.symbol} size="xs" />
                              <span className={`text-xs font-bold font-mono ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                {t.symbol}
                              </span>
                              <span
                                className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold border ${
                                  t.side === 'BUY'
                                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                    : 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                                }`}
                              >
                                {t.side}
                              </span>
                            </div>
                            <span className="text-[10px] font-mono text-slate-400">
                              {new Date(t.ts).toLocaleString('fr-FR', {
                                day: '2-digit',
                                month: 'short',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>
                          <div className="pt-2 flex items-center justify-between text-[11px] font-mono">
                            <span className="text-slate-400">
                              {Number(t.quantity).toFixed(4)} @ <strong className="text-white">${Number(t.price).toFixed(4)}</strong>
                            </span>
                            {t.realizedPnl != null ? (
                              <span className={`font-bold ${t.realizedPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                                {t.realizedPnl >= 0 ? '+' : '-'}{fmtUsd(t.realizedPnl)}
                              </span>
                            ) : (
                              <span className="text-[10px] text-slate-500">
                                {t.tradeReason || 'MANUEL'}
                              </span>
                            )}
                          </div>
                        </motion.div>
                      ))}
                    </div>
                  )}
                </motion.div>
              )}

              {compartment === 'analytics' && (
                <motion.div
                  key="comp-analytics"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.22 }}
                  className="space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex p-1 rounded-xl bg-[#070B14] border border-subtle">
                      <button
                        type="button"
                        onClick={() => setAnalyticsSubTab('contenu')}
                        className={`px-3 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
                          analyticsSubTab === 'contenu'
                            ? 'bg-sky-500/20 text-sky-300 border border-sky-400/40'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        <PieChart className="w-3.5 h-3.5" /> Contenu du portefeuille
                      </button>
                      <button
                        type="button"
                        onClick={() => setAnalyticsSubTab('risk')}
                        className={`px-3 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
                          analyticsSubTab === 'risk'
                            ? 'bg-violet-500/20 text-violet-300 border border-violet-400/40'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        <ShieldAlert className="w-3.5 h-3.5" /> Risk Intelligence &amp; VaR
                      </button>
                    </div>

                    {fullPage && (
                      <Link
                        to="/app"
                        className="text-xs font-mono text-sky-300 hover:text-sky-200 flex items-center gap-1"
                      >
                        Ouvrir Terminal Live <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    )}
                  </div>

                  {analyticsSubTab === 'contenu' ? (
                    <PortfolioDiversificationChart
                      summary={summary}
                      positions={positions}
                      onSelectSymbol={onBuy}
                    />
                  ) : (
                    <PortfolioRiskAnalyticsView
                      onOpenLimitsModal={() => onOpenLimits?.()}
                      onSelectSymbol={onBuy}
                    />
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
