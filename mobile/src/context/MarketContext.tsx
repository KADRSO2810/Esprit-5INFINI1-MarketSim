import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState, AppStateStatus } from 'react-native';
import { Client, IMessage } from '@stomp/stompjs';
import {
  getLastQuotes,
  getPortfolioSummary,
  getPositions,
  getWatchlist,
  updateWatchlist,
} from '../api/endpoints';
import { getDailyJournal, getWalletDeck } from '../api/extendedEndpoints';
import { getCachedAsync } from '../services/apiCache';
import { WS_URL } from '../config/env';
import { hapticSuccess, hapticTap, hapticWarning } from '../services/haptics';
import {
  ensureNotificationPermissions,
  sendPriceAlertNotification,
  sendTradeNotification,
} from '../services/notifications';
import {
  loadCachedQuotes,
  loadCachedSummary,
  loadCachedWatchlist,
  loadPriceAlerts,
  saveCachedQuotes,
  saveCachedSummary,
  saveCachedWatchlist,
  savePriceAlerts,
} from '../services/secureStorage';
import type {
  LiveQuote,
  MarketQuote,
  PortfolioSummary,
  PriceAlert,
  SlTpTriggerEvent,
  TradeTicketPreset,
} from '../types/models';
import { formatCurrency, formatDisplaySymbol } from '../utils/format';
import { ensureTextEncodingPolyfill } from '../utils/textPolyfill';
import { useAuth } from './AuthContext';

interface MarketContextValue {
  quotes: Record<string, LiveQuote>;
  sparklines: Record<string, number[]>;
  watchlist: string[];
  summary: PortfolioSummary | null;
  wsConnected: boolean;
  usingCache: boolean;
  refreshing: boolean;
  priceAlerts: PriceAlert[];
  tradePreset: TradeTicketPreset | null;
  refreshMarketAndPortfolio: () => Promise<void>;
  toggleWatchlistSymbol: (symbol: string) => Promise<void>;
  addPriceAlert: (symbol: string, targetPrice: number, direction: 'ABOVE' | 'BELOW') => Promise<void>;
  removePriceAlert: (id: string) => Promise<void>;
  setTradePreset: (preset: TradeTicketPreset | null) => void;
  consumeTradePreset: () => TradeTicketPreset | null;
}

const MarketContext = createContext<MarketContextValue | null>(null);

export const MarketProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, token } = useAuth();

  const [quotes, setQuotes] = useState<Record<string, LiveQuote>>({});
  const [sparklines, setSparklines] = useState<Record<string, number[]>>({});
  const [watchlist, setWatchlist] = useState<string[]>([]);
  const [summary, setSummary] = useState<PortfolioSummary | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [usingCache, setUsingCache] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [priceAlerts, setPriceAlerts] = useState<PriceAlert[]>([]);
  const [tradePreset, setTradePresetState] = useState<TradeTicketPreset | null>(null);

  const alertsRef = useRef<PriceAlert[]>([]);
  const presetRef = useRef<TradeTicketPreset | null>(null);
  const clientRef = useRef<Client | null>(null);
  const summaryRef = useRef<PortfolioSummary | null>(null);
  const wsConnectedRef = useRef(false);
  const userIdRef = useRef<number | null>(null);
  // Tampon 1 Hz pour éviter 20-30 re-rendus React/seconde sur Expo Go Android
  const pendingTicksRef = useRef<Map<string, MarketQuote>>(new Map());
  const appStateRef = useRef<AppStateStatus>(
    (AppState.currentState as AppStateStatus) || 'active'
  );

  useEffect(() => {
    userIdRef.current = user?.id ?? null;
  }, [user?.id]);

  useEffect(() => {
    alertsRef.current = priceAlerts;
  }, [priceAlerts]);

  useEffect(() => {
    summaryRef.current = summary;
  }, [summary]);

  const setTradePreset = useCallback((preset: TradeTicketPreset | null) => {
    presetRef.current = preset;
    setTradePresetState(preset);
  }, []);

  const consumeTradePreset = useCallback((): TradeTicketPreset | null => {
    const current = presetRef.current;
    presetRef.current = null;
    setTradePresetState(null);
    return current;
  }, []);

  const evaluatePriceAlerts = useCallback((symbol: string, price: number) => {
    const active = alertsRef.current.filter(
      (a) => a.active && a.symbol.toUpperCase() === symbol.toUpperCase()
    );
    if (active.length === 0) return;

    const triggeredIds = new Set<string>();
    for (const alert of active) {
      const hit =
        (alert.direction === 'ABOVE' && price >= alert.targetPrice) ||
        (alert.direction === 'BELOW' && price <= alert.targetPrice);
      if (hit) {
        triggeredIds.add(alert.id);
        void hapticWarning();
        void sendPriceAlertNotification(symbol, alert.direction, alert.targetPrice, price);
      }
    }

    if (triggeredIds.size > 0) {
      const nowIso = new Date().toISOString();
      const updated = alertsRef.current.map((a) =>
        triggeredIds.has(a.id) ? { ...a, active: false, triggeredAt: nowIso } : a
      );
      alertsRef.current = updated;
      setPriceAlerts(updated);
      void savePriceAlerts(updated);
    }
  }, []);

  const mergeQuotesBatch = useCallback((incoming: MarketQuote[]) => {
    if (!incoming.length) return;

    setQuotes((prev) => {
      const next = { ...prev };
      for (const q of incoming) {
        const cur = prev[q.symbol];
        const previousClose = q.previousClose ?? cur?.previousClose;
        let change = cur?.change ?? 0;
        let changePercent =
          q.change24hPct !== undefined && q.change24hPct !== null
            ? q.change24hPct
            : cur?.change24hPct ?? cur?.changePercent ?? 0;
        let flash: 'up' | 'down' | null = null;

        if (previousClose && previousClose > 0) {
          change = q.price - previousClose;
          if (q.change24hPct === undefined || q.change24hPct === null) {
            changePercent = (change / previousClose) * 100;
          }
        }
        if (cur && cur.price > 0) {
          const diff = q.price - cur.price;
          if (diff > 0) flash = 'up';
          else if (diff < 0) flash = 'down';
        }

        next[q.symbol] = {
          ...q,
          previousClose,
          change24hPct: q.change24hPct ?? cur?.change24hPct,
          change,
          changePercent,
          flash,
        };
      }
      return next;
    });

    setSparklines((prev) => {
      const next = { ...prev };
      for (const q of incoming) {
        const existing = prev[q.symbol];
        if (existing && existing[existing.length - 1] === q.price) continue;
        const list = existing ? [...existing, q.price] : [q.price];
        if (list.length > 20) list.shift();
        next[q.symbol] = list;
      }
      return next;
    });
  }, []);

  // Flush du tampon WebSocket au maximum 1 fois par seconde (1 Hz = UI 60 FPS fluide)
  useEffect(() => {
    if (!token || !user) return;
    const flushTimer = setInterval(() => {
      if (pendingTicksRef.current.size === 0) return;
      const batch = Array.from(pendingTicksRef.current.values());
      pendingTicksRef.current.clear();
      mergeQuotesBatch(batch);
    }, 1000);
    return () => clearInterval(flushTimer);
  }, [token, user?.id, mergeQuotesBatch]);

  const refreshMarketAndPortfolio = useCallback(async () => {
    setRefreshing(true);
    try {
      const [latestQuotes, wl, sum] = await Promise.all([
        getLastQuotes(),
        token ? getWatchlist().catch(() => null) : Promise.resolve(null),
        token ? getPortfolioSummary(0).catch(() => null) : Promise.resolve(null),
      ]);
      mergeQuotesBatch(latestQuotes);
      for (const q of latestQuotes) evaluatePriceAlerts(q.symbol, q.price);
      setUsingCache(false);
      void saveCachedQuotes(latestQuotes);

      if (wl) {
        setWatchlist(wl);
        void saveCachedWatchlist(wl);
      }
      if (sum) {
        setSummary(sum);
        void saveCachedSummary(sum);
      }
    } catch {
      const [cachedQ, cachedS] = await Promise.all([
        loadCachedQuotes(),
        loadCachedSummary(),
      ]);
      if (cachedQ?.quotes?.length) {
        mergeQuotesBatch(cachedQ.quotes);
        setUsingCache(true);
      }
      if (cachedS?.summary && !summaryRef.current) {
        setSummary(cachedS.summary);
      }
    } finally {
      setRefreshing(false);
    }
  }, [token, mergeQuotesBatch, evaluatePriceAlerts]);

  // Hydratation locale immédiate (0 latence réseau) + rafraîchissement réseau en arrière-plan
  useEffect(() => {
    if (!token || !user) return;
    let cancelled = false;
    const init = async () => {
      const [storedAlerts, cachedQ, cachedS, cachedWl] = await Promise.all([
        loadPriceAlerts(),
        loadCachedQuotes(),
        loadCachedSummary(),
        loadCachedWatchlist(),
      ]);
      if (cancelled) return;
      setPriceAlerts(storedAlerts);
      if (cachedWl) setWatchlist(cachedWl);
      if (cachedQ?.quotes?.length) mergeQuotesBatch(cachedQ.quotes);
      if (cachedS?.summary) setSummary(cachedS.summary);
      void refreshMarketAndPortfolio();
    };
    void init();
    return () => {
      cancelled = true;
    };
  }, [token, Boolean(user), mergeQuotesBatch, refreshMarketAndPortfolio]);

  // Préchargement doux & séquentiel (3.5s après ouverture) : Journal, Cartes & Positions prêts en 0 ms
  useEffect(() => {
    if (!token || !user) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      void (async () => {
        try {
          if (cancelled) return;
          await getPositions(0).catch(() => {});
          if (cancelled) return;
          await getWalletDeck().catch(() => {});
          if (cancelled) return;
          const cachedJournal = await getCachedAsync('journal:fr', 4 * 60 * 60 * 1000);
          if (!cachedJournal && !cancelled) {
            await getDailyJournal('fr', false).catch(() => {});
          }
        } catch {
          // préchargement silencieux non-bloquant
        }
      })();
    }, 3500);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [token, Boolean(user)]);

  // Flux WebSocket STOMP temps réel — backoff exponentiel (2s → 4s → 8s → 16s → 30s) & gestion AppState sans fuite
  useEffect(() => {
    if (!token || !user) return;

    let disposed = false;
    let reconnectAttempt = 0;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const clearReconnectTimer = () => {
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
    };

    const scheduleReconnect = () => {
      if (disposed || appStateRef.current !== 'active') return;
      clearReconnectTimer();
      const delay = Math.min(30_000, 2000 * Math.pow(2, reconnectAttempt));
      reconnectAttempt = Math.min(reconnectAttempt + 1, 5);
      reconnectTimer = setTimeout(() => {
        if (!disposed && appStateRef.current === 'active') {
          connectClient();
        }
      }, delay);
    };

    const disconnectClient = () => {
      clearReconnectTimer();
      const cur = clientRef.current;
      clientRef.current = null;
      if (cur) {
        void cur.deactivate();
      }
      wsConnectedRef.current = false;
      setWsConnected(false);
    };

    const connectClient = () => {
      if (disposed || clientRef.current?.active) return;

      ensureTextEncodingPolyfill();
      const client = new Client({
        brokerURL: WS_URL,
        reconnectDelay: 0, // géré manuellement avec backoff exponentiel
        heartbeatIncoming: 15000,
        heartbeatOutgoing: 15000,
        debug: () => {},
        onConnect: () => {
          reconnectAttempt = 0;
          clearReconnectTimer();
          wsConnectedRef.current = true;
          setWsConnected(true);
          setUsingCache(false);

          client.subscribe('/topic/quotes', (message: IMessage) => {
            try {
              const quote = JSON.parse(message.body) as MarketQuote;
              pendingTicksRef.current.set(quote.symbol, quote);
              evaluatePriceAlerts(quote.symbol, quote.price);
            } catch {
              // ignore malformed tick
            }
          });

          client.subscribe('/topic/sl-tp-triggers', (message: IMessage) => {
            try {
              const ev = JSON.parse(message.body) as SlTpTriggerEvent;
              if (userIdRef.current && ev.userId === userIdRef.current) {
                const label =
                  ev.triggerType === 'TAKE_PROFIT'
                    ? 'Take-Profit atteint'
                    : 'Stop-Loss déclenché';
                void hapticSuccess();
                void sendTradeNotification(
                  `${label} · ${formatDisplaySymbol(ev.symbol)}`,
                  `Clôture auto à ${formatCurrency(ev.executionPrice)} · PnL ${formatCurrency(ev.realizedPnl, true)}`
                );
                void refreshMarketAndPortfolio();
              }
            } catch {
              // ignore
            }
          });
        },
        onDisconnect: () => {
          wsConnectedRef.current = false;
          setWsConnected(false);
        },
        onWebSocketClose: () => {
          wsConnectedRef.current = false;
          setWsConnected(false);
          if (clientRef.current === client) {
            clientRef.current = null;
            scheduleReconnect();
          }
        },
        onStompError: () => {
          wsConnectedRef.current = false;
          setWsConnected(false);
          if (clientRef.current === client) {
            clientRef.current = null;
            void client.deactivate();
            scheduleReconnect();
          }
        },
      });

      client.activate();
      clientRef.current = client;
    };

    const startTimer = setTimeout(connectClient, 1200);

    const appSub = AppState.addEventListener('change', (nextState) => {
      const prev = appStateRef.current;
      appStateRef.current = nextState;
      if (nextState === 'background' || nextState === 'inactive') {
        disconnectClient();
      } else if (prev !== 'active' && nextState === 'active') {
        reconnectAttempt = 0;
        connectClient();
        void refreshMarketAndPortfolio();
      }
    });

    const pollTimer = setInterval(() => {
      if (appStateRef.current === 'active' && !wsConnectedRef.current) {
        void refreshMarketAndPortfolio();
      }
    }, 25_000);

    const slowSyncTimer = setInterval(() => {
      if (appStateRef.current === 'active') {
        void refreshMarketAndPortfolio();
      }
    }, 75_000);

    return () => {
      disposed = true;
      clearTimeout(startTimer);
      clearInterval(pollTimer);
      clearInterval(slowSyncTimer);
      appSub.remove();
      disconnectClient();
    };
  }, [token, Boolean(user), evaluatePriceAlerts, refreshMarketAndPortfolio]);

  const toggleWatchlistSymbol = useCallback(
    async (symbol: string) => {
      await hapticTap();
      const exists = watchlist.includes(symbol);
      const next = exists
        ? watchlist.filter((s) => s !== symbol)
        : [...watchlist, symbol];
      setWatchlist(next);
      try {
        const updated = await updateWatchlist(next);
        setWatchlist(updated);
      } catch {
        setWatchlist(watchlist);
      }
    },
    [watchlist]
  );

  const addPriceAlert = useCallback(
    async (symbol: string, targetPrice: number, direction: 'ABOVE' | 'BELOW') => {
      await ensureNotificationPermissions();
      const item: PriceAlert = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        symbol,
        targetPrice,
        direction,
        active: true,
        triggeredAt: null,
        createdAt: new Date().toISOString(),
      };
      const updated = [item, ...alertsRef.current];
      alertsRef.current = updated;
      setPriceAlerts(updated);
      await savePriceAlerts(updated);
      await hapticSuccess();
    },
    []
  );

  const removePriceAlert = useCallback(async (id: string) => {
    await hapticTap();
    const updated = alertsRef.current.filter((a) => a.id !== id);
    alertsRef.current = updated;
    setPriceAlerts(updated);
    await savePriceAlerts(updated);
  }, []);

  return (
    <MarketContext.Provider
      value={{
        quotes,
        sparklines,
        watchlist,
        summary,
        wsConnected,
        usingCache,
        refreshing,
        priceAlerts,
        tradePreset,
        refreshMarketAndPortfolio,
        toggleWatchlistSymbol,
        addPriceAlert,
        removePriceAlert,
        setTradePreset,
        consumeTradePreset,
      }}
    >
      {children}
    </MarketContext.Provider>
  );
};

export function useMarket(): MarketContextValue {
  const ctx = useContext(MarketContext);
  if (!ctx) throw new Error('useMarket doit être utilisé dans MarketProvider');
  return ctx;
}
