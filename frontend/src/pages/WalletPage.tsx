import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Shield, SlidersHorizontal, Activity } from 'lucide-react';
import { AppShell } from '../components/layout/AppShell';
import {
  PortfolioSummary,
  PositionItem,
  TradeItem,
  getPortfolioSummary,
  getPositions,
  getTrades,
} from '../api/trading';
import { PhysicalWalletView } from '../components/wallet/PhysicalWalletView';
import { OrderModal } from '../components/OrderModal';
import { SlTpConfigModal } from '../components/SlTpConfigModal';
import { RiskLimitsModal } from '../components/risk/RiskLimitsModal';
import { PortfolioSkeleton } from '../components/ui';
import { useMarketWebSocket } from '../hooks/useMarketWebSocket';
import { notifyPendingOrdersUpdated } from '../hooks/usePendingLimitOrders';

export const WalletPage: React.FC = () => {
  const { quotes, isConnected } = useMarketWebSocket();
  const [summary, setSummary] = useState<PortfolioSummary | null>(null);
  const [positions, setPositions] = useState<PositionItem[]>([]);
  const [trades, setTrades] = useState<TradeItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [orderState, setOrderState] = useState<{
    isOpen: boolean;
    symbol: string;
    side: 'BUY' | 'SELL';
    price: number | null;
    quantity?: number | null;
  }>({ isOpen: false, symbol: 'AAPL', side: 'BUY', price: null });

  const [slTpPos, setSlTpPos] = useState<PositionItem | null>(null);
  const [isSlTpOpen, setIsSlTpOpen] = useState(false);
  const [isLimitsOpen, setIsLimitsOpen] = useState(false);
  const [deckVersion, setDeckVersion] = useState(0);

  const refreshWallet = useCallback(async () => {
    try {
      const [s, p, t] = await Promise.all([
        getPortfolioSummary(),
        getPositions(),
        getTrades(50),
      ]);
      setSummary(s);
      setPositions(p);
      setTrades(t);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshWallet();
    const timer = setInterval(() => {
      if (!document.hidden) {
        void refreshWallet();
      }
    }, 25000);
    return () => clearInterval(timer);
  }, [refreshWallet]);

  const openOrder = (symbol: string, side: 'BUY' | 'SELL', price?: number, qty?: number) => {
    setOrderState({
      isOpen: true,
      symbol,
      side,
      price: price ?? quotes[symbol]?.price ?? null,
      quantity: qty ?? null,
    });
  };

  return (
    <AppShell
      title="Mon Portefeuille Réel"
      section="Overview & Trading"
      badge="Vault 3D"
      wsStatus={{ connected: isConnected, label: isConnected ? 'LIVE' : 'OFFLINE' }}
      equityBadge={summary?.equity}
      topbarActions={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIsLimitsOpen(true)}
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#142035] hover:bg-[#192841] border border-subtle text-xs text-sky-300 font-semibold transition"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" /> Règles de Risque
          </button>
          <Link
            to="/app/structurer"
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-xs text-emerald-300 font-semibold transition"
          >
            <Shield className="w-3.5 h-3.5" /> Structureur
          </Link>
          <Link
            to="/app"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg btn-primary-cyan text-xs font-bold"
          >
            <Activity className="w-3.5 h-3.5" /> Terminal
          </Link>
        </div>
      }
    >
      <div className="max-w-6xl mx-auto">
        {loading && !summary ? (
          <PortfolioSkeleton />
        ) : (
          <PhysicalWalletView
            summary={summary}
            positions={positions}
            trades={trades}
            onBuy={(sym, p) => openOrder(sym, 'BUY', p)}
            onSell={(sym, p, q) => openOrder(sym, 'SELL', p, q)}
            onOpenSlTp={(pos) => {
              setSlTpPos(pos);
              setIsSlTpOpen(true);
            }}
            onOpenLimits={() => setIsLimitsOpen(true)}
            onRefresh={refreshWallet}
            deckVersion={deckVersion}
            fullPage
          />
        )}
      </div>

      <OrderModal
        isOpen={orderState.isOpen}
        onClose={() => setOrderState((s) => ({ ...s, isOpen: false }))}
        symbol={orderState.symbol}
        lastPrice={orderState.price}
        initialSide={orderState.side}
        initialQty={orderState.quantity}
        onFilled={(fill) => {
          if (fill?.status === 'PENDING') {
            notifyPendingOrdersUpdated();
          }
          setOrderState((s) => ({ ...s, isOpen: false }));
          refreshWallet();
        }}
      />

      <SlTpConfigModal
        isOpen={isSlTpOpen}
        position={slTpPos}
        currentPrice={slTpPos?.lastPrice ?? null}
        onClose={() => setIsSlTpOpen(false)}
        onUpdated={refreshWallet}
      />

      <RiskLimitsModal
        isOpen={isLimitsOpen}
        onClose={() => setIsLimitsOpen(false)}
        onLimitsUpdated={() => {
          setDeckVersion((v) => v + 1);
          refreshWallet();
        }}
      />
    </AppShell>
  );
};
