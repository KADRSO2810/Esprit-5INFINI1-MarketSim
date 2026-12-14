import { useCallback, useEffect, useRef, useState } from 'react';
import { cancelPendingOrder, getPendingOrders, LimitOrder } from '../api/trading';
import { useToast } from '../components/ui/ToastContext';

export const PENDING_ORDERS_UPDATED_EVENT = 'marketsim:pending-orders-updated';

/**
 * Notifies all mounted trading/portfolio views that open limit orders changed
 * (placed from OrderModal / Carnet L2 or cancelled by the user).
 */
export function notifyPendingOrdersUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(PENDING_ORDERS_UPDATED_EVENT));
  }
}

export function normalizeOrderSymbol(raw: string): string {
  const s = (raw || '').trim().toUpperCase();
  const colon = s.indexOf(':');
  return colon >= 0 ? s.slice(colon + 1) : s;
}

export function symbolsMatch(a: string, b: string): boolean {
  const ua = (a || '').trim().toUpperCase();
  const ub = (b || '').trim().toUpperCase();
  return ua === ub || normalizeOrderSymbol(ua) === normalizeOrderSymbol(ub);
}

/**
 * Shared hook to list and cancel open PENDING limit orders stored in the L2 book.
 */
export function usePendingLimitOrders(
  sessionId = 0,
  pollIntervalMs = 25000,
  enabled = true
) {
  const [orders, setOrders] = useState<LimitOrder[]>([]);
  const [loading, setLoading] = useState<boolean>(enabled);
  const [cancellingId, setCancellingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const refresh = useCallback(
    async (silent = false) => {
      if (!enabled) return;
      if (!silent) {
        setLoading(true);
      }
      try {
        const list = await getPendingOrders(sessionId);
        if (!mountedRef.current) return;
        const sorted = [...(list ?? [])].sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
        setOrders(sorted);
        setError(null);
      } catch (err: unknown) {
        if (!mountedRef.current) return;
        const msg =
          (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
          'Impossible de charger les ordres limites en attente.';
        setError(msg);
      } finally {
        if (mountedRef.current) {
          setLoading(false);
        }
      }
    },
    [enabled, sessionId]
  );

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    void refresh(false);
    const onUpdated = () => {
      void refresh(true);
    };
    window.addEventListener(PENDING_ORDERS_UPDATED_EVENT, onUpdated);

    const timer =
      pollIntervalMs > 0
        ? window.setInterval(() => {
            if (!document.hidden) {
              void refresh(true);
            }
          }, pollIntervalMs)
        : null;

    return () => {
      window.removeEventListener(PENDING_ORDERS_UPDATED_EVENT, onUpdated);
      if (timer !== null) {
        window.clearInterval(timer);
      }
    };
  }, [enabled, refresh, pollIntervalMs]);

  const cancelOrder = useCallback(
    async (order: LimitOrder): Promise<boolean> => {
      setCancellingId(order.id);
      setError(null);
      try {
        await cancelPendingOrder(order.id);
        if (mountedRef.current) {
          setOrders((prev) => prev.filter((item) => item.id !== order.id));
        }
        notifyPendingOrdersUpdated();
        toast.info(
          'Ordre Limite annulé',
          `${order.side === 'BUY' ? 'Achat (Bid)' : 'Vente (Ask)'} ${Number(order.quantity).toFixed(4)} ${order.symbol} @ $${Number(order.limitPrice).toFixed(4)} retiré du carnet L2.`
        );
        return true;
      } catch (err: unknown) {
        const msg =
          (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
          "Échec de l'annulation de l'ordre limite.";
        if (mountedRef.current) {
          setError(msg);
        }
        toast.error('Annulation impossible', msg);
        return false;
      } finally {
        if (mountedRef.current) {
          setCancellingId(null);
        }
      }
    },
    [toast]
  );

  return {
    orders,
    loading,
    cancellingId,
    error,
    refresh,
    cancelOrder,
  };
}
