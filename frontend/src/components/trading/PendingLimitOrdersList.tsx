import React from 'react';
import { Clock, RefreshCw, Shield, XCircle } from 'lucide-react';
import { LimitOrder } from '../../api/trading';
import { useTheme } from '../../context/ThemeContext';
import { AssetLogo, EmptyState, StatusAlert } from '../ui';

export interface PendingLimitOrdersListProps {
  orders: LimitOrder[];
  loading?: boolean;
  cancellingId?: number | null;
  error?: string | null;
  variant?: 'table' | 'cards' | 'compact';
  maxCompactItems?: number;
  onCancel: (order: LimitOrder) => Promise<boolean> | void;
  onRefresh?: () => void;
  onViewAll?: () => void;
  compactHeaderTitle?: string;
}

const fmtPrice = (val: number): string => {
  const n = Number(val);
  const abs = Math.abs(n);
  if (abs === 0) return '0.00';
  if (abs < 2) return n.toFixed(4);
  if (abs < 100) return n.toFixed(3);
  return n.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
};

const fmtUsd = (val: number): string =>
  Number(val).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const fmtTime = (iso: string): string => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay
    ? d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    : d.toLocaleString('fr-FR', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      });
};

export const PendingLimitOrdersList: React.FC<PendingLimitOrdersListProps> = ({
  orders,
  loading = false,
  cancellingId = null,
  error = null,
  variant = 'table',
  maxCompactItems,
  onCancel,
  onRefresh,
  onViewAll,
  compactHeaderTitle,
}) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const renderCancelButton = (order: LimitOrder, compactLabel = false) => {
    const busy = cancellingId === order.id;
    return (
      <button
        type="button"
        disabled={busy}
        onClick={() => void onCancel(order)}
        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-300 disabled:opacity-50 text-[10px] font-mono font-bold transition-colors"
        title={`Annuler l'ordre limite #${order.id} sur ${order.symbol}`}
      >
        {busy ? (
          <RefreshCw className="w-3 h-3 animate-spin" />
        ) : (
          <XCircle className="w-3 h-3" />
        )}
        <span>{busy ? 'Annulation…' : compactLabel ? 'Annuler' : "Annuler l'ordre"}</span>
      </button>
    );
  };

  if (variant === 'compact') {
    if (orders.length === 0) return null;
    const visibleOrders =
      maxCompactItems && maxCompactItems > 0 ? orders.slice(0, maxCompactItems) : orders;

    return (
      <div
        className={`rounded-2xl border p-3.5 ${
          isDark
            ? 'bg-amber-500/[0.06] border-amber-400/30'
            : 'bg-amber-50 border-amber-300'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
          <div className="flex items-center gap-2">
            <Clock className="w-3.5 h-3.5 text-amber-400" />
            <span className={`text-[11px] font-mono font-bold uppercase tracking-wider ${isDark ? 'text-amber-300' : 'text-amber-900'}`}>
              {compactHeaderTitle || `Ordres Limites en Attente — Carnet L2 (${orders.length})`}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/5 transition-colors"
                title="Actualiser les ordres en attente"
              >
                <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
              </button>
            )}
            {onViewAll && (
              <button
                type="button"
                onClick={onViewAll}
                className="text-[10px] font-mono font-semibold text-amber-300 hover:text-amber-200 underline underline-offset-2"
              >
                Gérer tout ({orders.length})
              </button>
            )}
          </div>
        </div>

        <p className={`text-[10px] font-mono mb-2.5 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
          Ordres positionnés dans le carnet mais pas encore exécutés au portefeuille : annulables à tout instant sans frais.
        </p>

        <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
          {visibleOrders.map((order) => {
            const isBuy = order.side === 'BUY';
            const notional = Number(order.quantity) * Number(order.limitPrice);
            return (
              <div
                key={order.id}
                className={`rounded-xl border px-3 py-2 flex flex-wrap items-center justify-between gap-2 ${
                  isDark
                    ? 'bg-[#0B1220]/90 border-white/10'
                    : 'bg-white border-amber-200'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <AssetLogo symbol={order.symbol} size="xs" />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className={`text-xs font-bold font-mono ${isDark ? 'text-white' : 'text-slate-900'}`}>
                        {order.symbol}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold border ${
                          isBuy
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                            : 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                        }`}
                      >
                        {isBuy ? 'BID ACHAT' : 'ASK VENTE'}
                      </span>
                      <span className="text-[10px] font-mono text-amber-300 bg-amber-500/10 border border-amber-400/25 px-1.5 py-0.5 rounded">
                        LIMIT ${fmtPrice(order.limitPrice)}
                      </span>
                    </div>
                    <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                      Qté {Number(order.quantity).toFixed(4)} · Engagé ${fmtUsd(notional)} · Placé {fmtTime(order.createdAt)}
                    </div>
                  </div>
                </div>
                {renderCancelButton(order, true)}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (variant === 'cards') {
    return (
      <div className="space-y-3">
        <div
          className={`rounded-xl border p-3 flex flex-wrap items-center justify-between gap-2 ${
            isDark
              ? 'bg-amber-500/[0.06] border-amber-400/25 text-slate-300'
              : 'bg-amber-50 border-amber-300 text-slate-700'
          }`}
        >
          <div className="flex items-center gap-2 text-xs">
            <Clock className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              Vos ordres <strong className="font-mono text-amber-300">LIMIT</strong> restent dans le{' '}
              <strong>Carnet d&apos;Ordres L2</strong> jusqu&apos;à exécution au prix fixé ou annulation manuelle.
            </span>
          </div>
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#0B1220] border border-white/10 text-[11px] font-mono text-slate-300 hover:text-white transition-colors"
            >
              <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
              Actualiser
            </button>
          )}
        </div>

        {error && (
          <StatusAlert variant="error" title="Erreur ordres limites" message={error} compact />
        )}

        {orders.length === 0 ? (
          <div className="py-10 text-center rounded-2xl border border-dashed border-white/15">
            <Clock className="w-8 h-8 text-amber-400 mx-auto mb-2 opacity-80" />
            <p className={`text-sm font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
              Aucun ordre limite en attente
            </p>
            <p className="text-xs text-slate-400 mt-1 max-w-md mx-auto">
              Cliquez sur un prix Bid (vert) ou Ask (rouge) dans le Carnet d&apos;Ordres L2 pour placer un ordre limite et le suivre ici.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[380px] overflow-y-auto pr-1">
            {orders.map((order) => {
              const isBuy = order.side === 'BUY';
              const notional = Number(order.quantity) * Number(order.limitPrice);
              return (
                <div
                  key={order.id}
                  className={`rounded-xl border border-dashed p-3.5 ${
                    isDark
                      ? 'bg-[#0C1322] border-amber-400/25'
                      : 'bg-amber-50/40 border-amber-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-dashed border-white/10">
                    <div className="flex items-center gap-2 min-w-0">
                      <AssetLogo symbol={order.symbol} size="xs" />
                      <span className={`text-xs font-bold font-mono truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>
                        {order.symbol}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold border ${
                          isBuy
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                            : 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                        }`}
                      >
                        {isBuy ? 'BID · BUY' : 'ASK · SELL'}
                      </span>
                    </div>
                    <span className="text-[10px] font-mono text-amber-300 bg-amber-500/10 border border-amber-400/25 px-1.5 py-0.5 rounded">
                      EN ATTENTE L2
                    </span>
                  </div>

                  <div className="pt-2.5 grid grid-cols-2 gap-y-1 text-[11px] font-mono">
                    <span className="text-slate-400">Prix limite</span>
                    <span className={`text-right font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                      ${fmtPrice(order.limitPrice)}
                    </span>
                    <span className="text-slate-400">Quantité</span>
                    <span className="text-right text-slate-300">
                      {Number(order.quantity).toFixed(4)}
                    </span>
                    <span className="text-slate-400">Montant estimé</span>
                    <span className="text-right text-sky-300 font-semibold">
                      ${fmtUsd(notional)}
                    </span>
                  </div>

                  {(order.stopLoss != null || order.takeProfit != null) && (
                    <div className="mt-2 flex items-center gap-1.5 flex-wrap text-[10px] font-mono">
                      <Shield className="w-3 h-3 text-slate-400" />
                      {order.stopLoss != null && (
                        <span className="px-1.5 py-0.5 rounded bg-rose-500/10 text-rose-300 border border-rose-500/25">
                          SL ${fmtPrice(order.stopLoss)}
                        </span>
                      )}
                      {order.takeProfit != null && (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-300 border border-emerald-500/25">
                          TP ${fmtPrice(order.takeProfit)}
                        </span>
                      )}
                    </div>
                  )}

                  <div className="mt-3 pt-2 border-t border-white/10 flex items-center justify-between gap-2">
                    <span className="text-[10px] font-mono text-slate-500">
                      #{order.id} · {fmtTime(order.createdAt)}
                    </span>
                    {renderCancelButton(order)}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // Default variant: 'table'
  return (
    <div className="space-y-2">
      {error && (
        <div className="px-4 pt-3">
          <StatusAlert variant="error" title="Erreur ordres limites" message={error} compact />
        </div>
      )}

      {orders.length === 0 ? (
        <EmptyState
          compact
          icon={Clock}
          title="Aucun ordre limite en attente"
          description="Cliquez sur une ligne Bid/Ask dans le Carnet d'Ordres L2 pour placer un ordre limite. Il apparaîtra ici tant qu'il n'est pas exécuté."
        />
      ) : (
        <table className="w-full text-xs font-mono tabular-nums">
          <thead className="sticky top-0 bg-[#0B1220] border-b border-subtle z-10">
            <tr className="text-slate-400 uppercase text-[10px] tracking-wider">
              <th className="px-4 py-2.5 text-left font-medium">Placé le</th>
              <th className="px-3 py-2.5 text-left font-medium">Symbole</th>
              <th className="px-3 py-2.5 text-center font-medium">Côté</th>
              <th className="px-3 py-2.5 text-right font-medium">Quantité</th>
              <th className="px-3 py-2.5 text-right font-medium">Prix Limite</th>
              <th className="px-3 py-2.5 text-right font-medium">Montant</th>
              <th className="px-3 py-2.5 text-center font-medium">SL / TP</th>
              <th className="px-3 py-2.5 text-center font-medium">Statut</th>
              <th className="px-4 py-2.5 text-center font-medium">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/40">
            {orders.map((order) => {
              const isBuy = order.side === 'BUY';
              const notional = Number(order.quantity) * Number(order.limitPrice);
              return (
                <tr key={order.id} className="hover:bg-[#142035]/60 transition">
                  <td className="px-4 py-2.5 text-slate-400 whitespace-nowrap">
                    {fmtTime(order.createdAt)}
                  </td>
                  <td className="px-3 py-2.5 text-white font-semibold">
                    <div className="flex items-center gap-1.5">
                      <AssetLogo symbol={order.symbol} size="xs" />
                      <span>{order.symbol}</span>
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-center">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                        isBuy
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/25'
                          : 'bg-rose-500/15 text-rose-300 border-rose-500/25'
                      }`}
                    >
                      {isBuy ? 'BID BUY' : 'ASK SELL'}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-right text-slate-300">
                    {Number(order.quantity).toFixed(4)}
                  </td>
                  <td className="px-3 py-2.5 text-right text-amber-300 font-bold">
                    ${fmtPrice(order.limitPrice)}
                  </td>
                  <td className="px-3 py-2.5 text-right text-slate-200">
                    ${fmtUsd(notional)}
                  </td>
                  <td className="px-3 py-2.5 text-center">
                    {order.stopLoss != null || order.takeProfit != null ? (
                      <div className="inline-flex items-center gap-1 text-[10px]">
                        {order.stopLoss != null && (
                          <span className="px-1.5 py-0.5 rounded bg-rose-500/10 text-rose-300 border border-rose-500/25">
                            SL ${fmtPrice(order.stopLoss)}
                          </span>
                        )}
                        {order.takeProfit != null && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-300 border border-emerald-500/25">
                            TP ${fmtPrice(order.takeProfit)}
                          </span>
                        )}
                      </div>
                    ) : (
                      <span className="text-slate-600">—</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-center">
                    <span className="px-2 py-0.5 rounded text-[9px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30 whitespace-nowrap">
                      EN ATTENTE · L2
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-center">
                    {renderCancelButton(order, true)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
};
