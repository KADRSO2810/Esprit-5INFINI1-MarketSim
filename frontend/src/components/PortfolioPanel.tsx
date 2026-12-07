import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { PortfolioSummary, PositionItem, TradeItem } from '../api/trading';
import { getAssetDisplay } from '../utils/assetCatalog';
import { PortfolioSkeleton, EmptyState, AnimatedTabs, AssetLogo } from './ui';
import { SlTpConfigModal } from './SlTpConfigModal';
import { RiskLimitsModal } from './risk/RiskLimitsModal';
import { PortfolioRiskAnalyticsView } from './risk/PortfolioRiskAnalyticsView';
import { PortfolioDiversificationChart } from './PortfolioDiversificationChart';
import { PhysicalWalletView } from './wallet/PhysicalWalletView';
import { usePendingLimitOrders } from '../hooks/usePendingLimitOrders';
import { PendingLimitOrdersList } from './trading/PendingLimitOrdersList';
import {
  TrendingUp,
  TrendingDown,
  DollarSign,
  Briefcase,
  BarChart3,
  Clock,
  ChevronDown,
  ChevronUp,
  Activity,
  Shield,
  ShieldAlert,
  SlidersHorizontal,
  PieChart,
  Wallet,
  Table2,
} from 'lucide-react';

interface PortfolioPanelProps {
  summary: PortfolioSummary | null;
  positions: PositionItem[];
  trades: TradeItem[];
  loading: boolean;
  onBuy: (symbol: string, currentPrice?: number) => void;
  onSell: (symbol: string, currentPrice?: number, quantity?: number) => void;
  onPositionUpdated?: () => void;
}

const fmt = (n: number, decimals = 2) =>
  n.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

const PnLBadge: React.FC<{ value: number; showSign?: boolean }> = ({ value, showSign = true }) => (
  <span
    className={`font-semibold font-mono tabular-nums ${
      value >= 0 ? 'text-emerald-400' : 'text-rose-400'
    }`}
  >
    {showSign && value >= 0 ? '+' : value < 0 ? '-' : ''}$
    {fmt(Math.abs(value))}
  </span>
);

export const PortfolioPanel: React.FC<PortfolioPanelProps> = ({
  summary,
  positions,
  trades,
  loading,
  onBuy,
  onSell,
  onPositionUpdated,
}) => {
  const [viewMode, setViewMode] = useState<'wallet' | 'table'>('wallet');
  const [tab, setTab] = useState<'positions' | 'pending' | 'trades' | 'diversification' | 'risk'>('positions');
  const [expanded, setExpanded] = useState(true);
  const [focusOrdersNonce, setFocusOrdersNonce] = useState<number>(0);
  const [selectedSlTpPos, setSelectedSlTpPos] = useState<PositionItem | null>(null);
  const [isSlTpOpen, setIsSlTpOpen] = useState<boolean>(false);
  const [isLimitsOpen, setIsLimitsOpen] = useState<boolean>(false);
  const [deckVersion, setDeckVersion] = useState<number>(0);
  const pending = usePendingLimitOrders(0, 10000, true);

  const openSlTp = (pos: PositionItem) => {
    setSelectedSlTpPos(pos);
    setIsSlTpOpen(true);
  };

  const handleSlTpUpdated = () => {
    setDeckVersion((v) => v + 1);
    onPositionUpdated?.();
  };

  if (loading && !summary) {
    return <PortfolioSkeleton />;
  }

  return (
    <div className="workstation-panel rounded-xl overflow-hidden">
      {/* Header */}
      <div
        className="px-4 py-3 border-b border-subtle flex items-center justify-between cursor-pointer hover:bg-[#142035]/60 transition"
        onClick={() => setExpanded((e) => !e)}
      >
        <div className="flex items-center gap-2.5">
          <div className="w-6 h-6 rounded-lg bg-sky-500/10 border border-sky-500/20 flex items-center justify-center">
            <Briefcase className="w-3.5 h-3.5 text-sky-400" />
          </div>
          <h3 className="text-xs font-semibold text-white uppercase tracking-wider">
            Portefeuille & Exécutions
          </h3>
          {summary && (
            <span className="hidden sm:inline text-[11px] font-mono tabular-nums text-slate-400">
              · {positions.length} position{positions.length > 1 ? 's' : ''}
            </span>
          )}
          {pending.orders.length > 0 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setExpanded(true);
                if (viewMode === 'table') {
                  setTab('pending');
                } else {
                  setFocusOrdersNonce((n) => n + 1);
                }
              }}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-[10px] font-mono font-bold text-amber-300 transition-colors"
              title="Voir et gérer vos ordres limites en attente dans le carnet L2"
            >
              <Clock className="w-3 h-3" />
              <span>
                {pending.orders.length} limite{pending.orders.length > 1 ? 's' : ''} L2
              </span>
            </button>
          )}
        </div>
        <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
          <div className="inline-flex items-center p-0.5 rounded-lg bg-[#070B14] border border-subtle">
            <button
              type="button"
              onClick={() => setViewMode('wallet')}
              className={`px-2 py-1 rounded-md text-[10px] font-mono font-semibold flex items-center gap-1 transition ${
                viewMode === 'wallet'
                  ? 'bg-amber-400/20 text-amber-300 border border-amber-400/35'
                  : 'text-slate-400 hover:text-white'
              }`}
              title="Vue Portefeuille Réel avec casiers et cartes d’actifs"
            >
              <Wallet className="w-3 h-3" />
              <span className="hidden md:inline">Portefeuille Réel</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`px-2 py-1 rounded-md text-[10px] font-mono font-semibold flex items-center gap-1 transition ${
                viewMode === 'table'
                  ? 'bg-sky-500/20 text-sky-300 border border-sky-400/35'
                  : 'text-slate-400 hover:text-white'
              }`}
              title="Vue Tableau Compact"
            >
              <Table2 className="w-3 h-3" />
              <span className="hidden md:inline">Tableau</span>
            </button>
          </div>
          <Link
            to="/app/structurer"
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/12 hover:bg-emerald-500/22 border border-emerald-500/30 text-[11px] text-emerald-300 font-semibold transition"
            title="Ouvrir le Structureur Quantitatif Anti-Pertes (GMV + ERC + Min-CVaR + Inv-DD)"
          >
            <Shield className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Structureur</span>
          </Link>
          <button
            type="button"
            onClick={() => setIsLimitsOpen(true)}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#142035] hover:bg-[#192841] border border-subtle text-[11px] text-sky-400 font-medium transition"
            title="Gérer les limites de risque pré-trade"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Règles de Risque</span>
          </button>
          <div onClick={() => setExpanded((e) => !e)} className="p-1 cursor-pointer">
            {expanded ? (
              <ChevronUp className="w-4 h-4 text-slate-400" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-400" />
            )}
          </div>
        </div>
      </div>

      {expanded && viewMode === 'wallet' && (
        <div className="p-3 sm:p-4 bg-[#070B14]/35">
          <PhysicalWalletView
            summary={summary}
            positions={positions}
            trades={trades}
            onBuy={onBuy}
            onSell={onSell}
            onOpenSlTp={openSlTp}
            onOpenLimits={() => setIsLimitsOpen(true)}
            onRefresh={handleSlTpUpdated}
            deckVersion={deckVersion}
            pendingOrdersState={pending}
            focusOrdersNonce={focusOrdersNonce}
          />
        </div>
      )}

      {expanded && viewMode === 'table' && (
        <>
          {summary && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 border-b border-subtle bg-[#070B14]/40">
              <div className="rounded-lg bg-[#101A2B] border border-subtle p-3 card-interactive">
                <div className="flex items-center gap-1.5 mb-1">
                  <DollarSign className="w-3 h-3 text-slate-400" />
                  <span className="text-[10px] text-slate-400 uppercase tracking-wider font-medium">
                    Cash Disponible
                  </span>
                </div>
                <div className="text-sm font-bold font-mono tabular-nums text-white">
                  ${fmt(summary.cash)}
                </div>
              </div>

              <div className="rounded-lg bg-[#101A2B] border border-subtle p-3 card-interactive">
                <div className="flex items-center gap-1.5 mb-1">
                  <BarChart3 className="w-3 h-3 text-sky-400" />
                  <span className="text-[10px] text-sky-300 uppercase tracking-wider font-medium">
                    Equity Totale
                  </span>
                </div>
                <div className="text-sm font-bold font-mono tabular-nums text-white">
                  ${fmt(summary.equity)}
                </div>
              </div>

              <div className="rounded-lg bg-[#101A2B] border border-subtle p-3 card-interactive">
                <div className="flex items-center gap-1.5 mb-1">
                  {summary.unrealizedPnl >= 0 ? (
                    <TrendingUp className="w-3 h-3 text-emerald-400" />
                  ) : (
                    <TrendingDown className="w-3 h-3 text-rose-400" />
                  )}
                  <span className="text-[10px] text-slate-400 uppercase tracking-wider font-medium">
                    PnL Latent
                  </span>
                </div>
                <div className="text-sm">
                  <PnLBadge value={summary.unrealizedPnl} />
                </div>
              </div>

              <div className="rounded-lg bg-[#101A2B] border border-subtle p-3 card-interactive">
                <div className="flex items-center gap-1.5 mb-1">
                  <Clock className="w-3 h-3 text-violet-400" />
                  <span className="text-[10px] text-slate-400 uppercase tracking-wider font-medium">
                    PnL Réalisé
                  </span>
                </div>
                <div className="text-sm">
                  <PnLBadge value={summary.realizedPnl} />
                </div>
              </div>
            </div>
          )}

          {/* Tabs */}
          <div className="px-4 py-2 border-b border-subtle bg-[#0B1220]">
            <AnimatedTabs
              layoutId="portfolio-panel-tabs"
              activeId={tab}
              onChange={setTab}
              accent="cyan"
              tabs={[
                { id: 'positions', label: 'Positions Ouvertes', badge: positions.length },
                { id: 'pending', label: 'Ordres Limites', icon: Clock, badge: pending.orders.length },
                { id: 'trades', label: 'Historique Trades', badge: trades.length },
                { id: 'diversification', label: 'Contenu du portefeuille', icon: PieChart },
                { id: 'risk', label: 'Risk Intelligence & VaR', icon: ShieldAlert },
              ]}
            />
          </div>

          {/* Content */}
          {tab === 'diversification' ? (
            <div className="p-4 sm:p-5 bg-[#070B14]/30">
              <PortfolioDiversificationChart
                summary={summary}
                positions={positions}
                onSelectSymbol={onBuy}
              />
            </div>
          ) : tab === 'risk' ? (
            <div className="p-4 sm:p-5 overflow-y-auto max-h-[850px] bg-[#070B14]/30">
              <PortfolioRiskAnalyticsView
                onOpenLimitsModal={() => setIsLimitsOpen(true)}
                onSelectSymbol={onBuy}
              />
            </div>
          ) : (
            <div className="max-h-72 overflow-y-auto overflow-x-auto">
            {tab === 'positions' ? (
              positions.length === 0 ? (
                <EmptyState
                  compact
                  icon={Briefcase}
                  title="Aucune position ouverte"
                  description="Passez un ordre d'achat sur un actif crypto ou action pour ouvrir votre première ligne."
                />
              ) : (
                <table className="w-full text-xs font-mono tabular-nums">
                  <thead className="sticky top-0 bg-[#0B1220] border-b border-subtle z-10">
                    <tr className="text-slate-400 uppercase text-[10px] tracking-wider">
                      <th className="px-4 py-2.5 text-left font-medium">Actif</th>
                      <th className="px-3 py-2.5 text-right font-medium">Quantité</th>
                      <th className="px-3 py-2.5 text-right font-medium">PRU Moy.</th>
                      <th className="px-3 py-2.5 text-right font-medium">Dernier</th>
                      <th className="px-3 py-2.5 text-right font-medium">PnL Latent</th>
                      <th className="px-3 py-2.5 text-center font-medium">Protection SL / TP</th>
                      <th className="px-4 py-2.5 text-center font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/40">
                    {positions.map((pos) => (
                      <tr key={pos.symbol} className="hover:bg-[#142035]/60 transition">
                        <td className="px-4 py-2.5 font-semibold text-white">
                          <div className="flex items-center gap-2">
                            <AssetLogo symbol={pos.symbol} size="sm" />
                            <div className="min-w-0">
                              <div className="font-sans font-bold text-white leading-tight truncate">
                                {getAssetDisplay(pos.symbol).realName}
                              </div>
                              <div className="text-[10px] font-mono text-slate-400">
                                {getAssetDisplay(pos.symbol).displaySymbol}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-right text-slate-300">
                          {Number(pos.quantity).toFixed(4)}
                        </td>
                        <td className="px-3 py-2.5 text-right text-slate-400">
                          ${Number(pos.avgPrice).toFixed(4)}
                        </td>
                        <td className="px-3 py-2.5 text-right text-white font-medium">
                          ${Number(pos.lastPrice).toFixed(4)}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <PnLBadge value={pos.unrealizedPnl} />
                          <div
                            className={`text-[10px] ${
                              pos.unrealizedPnlPercent >= 0 ? 'text-emerald-400/80' : 'text-rose-400/80'
                            }`}
                          >
                            {pos.unrealizedPnlPercent >= 0 ? '+' : ''}
                            {Number(pos.unrealizedPnlPercent).toFixed(2)}%
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          {pos.stopLoss != null || pos.takeProfit != null ? (
                            <div className="inline-flex flex-col gap-1 items-center">
                              <div className="flex items-center gap-1.5 flex-wrap justify-center">
                                {pos.stopLoss != null && (
                                  <span
                                    className="px-1.5 py-0.5 rounded text-[10px] bg-rose-500/10 text-rose-300 border border-rose-500/25 font-mono cursor-pointer hover:bg-rose-500/20"
                                    onClick={() => openSlTp(pos)}
                                    title={`Stop-Loss à $${Number(pos.stopLoss).toFixed(2)}${
                                      pos.slDistancePercent != null ? ' (-' + Number(pos.slDistancePercent).toFixed(1) + '%)' : ''
                                    }`}
                                  >
                                    SL ${Number(pos.stopLoss).toFixed(2)}
                                  </span>
                                )}
                                {pos.takeProfit != null && (
                                  <span
                                    className="px-1.5 py-0.5 rounded text-[10px] bg-emerald-500/10 text-emerald-300 border border-emerald-500/25 font-mono cursor-pointer hover:bg-emerald-500/20"
                                    onClick={() => openSlTp(pos)}
                                    title={`Take-Profit à $${Number(pos.takeProfit).toFixed(2)}${
                                      pos.tpDistancePercent != null ? ' (+' + Number(pos.tpDistancePercent).toFixed(1) + '%)' : ''
                                    }`}
                                  >
                                    TP ${Number(pos.takeProfit).toFixed(2)}
                                  </span>
                                )}
                              </div>
                              {pos.riskRewardRatio != null && (
                                <span className="text-[9px] text-slate-400 font-mono">
                                  R:R 1:{Number(pos.riskRewardRatio).toFixed(1)}
                                </span>
                              )}
                            </div>
                          ) : (
                            <button
                              onClick={() => openSlTp(pos)}
                              className="px-2 py-0.5 rounded text-[10px] font-mono text-slate-400 hover:text-sky-300 bg-[#101A2B] hover:bg-sky-500/10 border border-subtle transition flex items-center gap-1 mx-auto"
                            >
                              <Shield className="w-3 h-3 text-slate-400" />
                              <span>+ Définir</span>
                            </button>
                          )}
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="flex gap-1.5 justify-center items-center">
                            <button
                              onClick={() => openSlTp(pos)}
                              className="p-1 rounded-md bg-sky-500/10 border border-sky-500/25 text-sky-400 hover:bg-sky-500/25 transition text-[10px]"
                              title="Gérer Stop-Loss et Take-Profit"
                            >
                              <SlidersHorizontal className="w-3 h-3" />
                            </button>
                            <button
                              onClick={() => onBuy(pos.symbol, pos.lastPrice)}
                              className="px-2 py-1 rounded-md bg-emerald-500/10 border border-emerald-500/25 text-emerald-400 hover:bg-emerald-500/25 transition text-[10px] font-bold"
                              title="Renforcer"
                            >
                              +
                            </button>
                            <button
                              onClick={() => onSell(pos.symbol, pos.lastPrice, Number(pos.quantity))}
                              className="px-2 py-1 rounded-md bg-rose-500/10 border border-rose-500/25 text-rose-400 hover:bg-rose-500/25 transition text-[10px] font-bold"
                              title="Alléger / Vendre"
                            >
                              −
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )
            ) : tab === 'pending' ? (
              <PendingLimitOrdersList
                orders={pending.orders}
                loading={pending.loading}
                cancellingId={pending.cancellingId}
                error={pending.error}
                variant="table"
                onCancel={pending.cancelOrder}
                onRefresh={() => void pending.refresh(false)}
              />
            ) : trades.length === 0 ? (
              <EmptyState
                compact
                icon={Activity}
                title="Aucun trade exécuté"
                description="Vos exécutions BUY et SELL s'afficheront ici en temps réel."
              />
            ) : (
              <table className="w-full text-xs font-mono tabular-nums">
                <thead className="sticky top-0 bg-[#0B1220] border-b border-subtle z-10">
                  <tr className="text-slate-400 uppercase text-[10px] tracking-wider">
                    <th className="px-4 py-2.5 text-left font-medium">Heure</th>
                    <th className="px-3 py-2.5 text-left font-medium">Actif</th>
                    <th className="px-3 py-2.5 text-center font-medium">Côté</th>
                    <th className="px-3 py-2.5 text-center font-medium">Déclencheur</th>
                    <th className="px-3 py-2.5 text-right font-medium">Quantité</th>
                    <th className="px-3 py-2.5 text-right font-medium">Prix</th>
                    <th className="px-4 py-2.5 text-right font-medium">PnL Réalisé</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/40">
                  {trades.slice(0, 50).map((t) => (
                    <tr key={t.id} className="hover:bg-[#142035]/60 transition">
                      <td className="px-4 py-2.5 text-slate-400">
                        {new Date(t.ts).toLocaleTimeString('fr-FR')}
                      </td>
                      <td className="px-3 py-2.5 text-white font-semibold">
                        <div className="flex items-center gap-2">
                          <AssetLogo symbol={t.symbol} size="xs" />
                          <div className="min-w-0">
                            <span className="font-sans font-bold text-white">
                              {getAssetDisplay(t.symbol).shortName}
                            </span>
                            <span className="ml-1.5 text-[10px] font-mono text-slate-400">
                              {getAssetDisplay(t.symbol).displaySymbol}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            t.side === 'BUY'
                              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/25'
                              : 'bg-rose-500/15 text-rose-300 border border-rose-500/25'
                          }`}
                        >
                          {t.side}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        {t.tradeReason === 'STOP_LOSS' ? (
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-rose-500/20 text-rose-300 border border-rose-500/30">
                            🛑 Stop-Loss
                          </span>
                        ) : t.tradeReason === 'TAKE_PROFIT' ? (
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                            🎯 Take-Profit
                          </span>
                        ) : t.tradeReason === 'STRATEGY' ? (
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-mono bg-violet-500/20 text-violet-300 border border-violet-500/30">
                            🤖 Auto Bot
                          </span>
                        ) : (
                          <span className="text-[10px] text-slate-500 font-mono">Manuel</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right text-slate-300">
                        {Number(t.quantity).toFixed(4)}
                      </td>
                      <td className="px-3 py-2.5 text-right text-white">
                        ${Number(t.price).toFixed(4)}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        {t.realizedPnl != null ? (
                          <PnLBadge value={t.realizedPnl} />
                        ) : (
                          <span className="text-slate-600">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </>
    )}

      {/* Modal de configuration SL/TP */}
      <SlTpConfigModal
        isOpen={isSlTpOpen}
        position={selectedSlTpPos}
        currentPrice={selectedSlTpPos?.lastPrice ?? null}
        onClose={() => setIsSlTpOpen(false)}
        onUpdated={handleSlTpUpdated}
      />

      {/* Modal de configuration des Limites de Risque Pré-Trade */}
      <RiskLimitsModal
        isOpen={isLimitsOpen}
        onClose={() => setIsLimitsOpen(false)}
        onLimitsUpdated={handleSlTpUpdated}
      />
    </div>
  );
};
