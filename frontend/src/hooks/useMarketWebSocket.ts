import { useEffect, useState, useRef, useCallback } from 'react';
import { Client, IMessage } from '@stomp/stompjs';
import { MarketQuote } from '../api/market';
import { resolveWsUrl } from '../utils/wsUrl';

export interface LiveQuote extends MarketQuote {
  change?: number; // différence par rapport au prix précédent
  changePercent?: number;
  flash?: 'up' | 'down' | null;
}

export interface PricePoint {
  price: number;
  time: string;
}

export interface SlTpTriggerEvent {
  userId: number;
  sessionId: number;
  symbol: string;
  triggerType: 'STOP_LOSS' | 'TAKE_PROFIT';
  triggerPrice: number;
  executionPrice: number;
  quantity: number;
  realizedPnl: number;
  cashAfter: number;
  message: string;
  timestamp: string;
}

interface UseMarketWebSocketOptions {
  onSlTpTrigger?: (event: SlTpTriggerEvent) => void;
}

const UI_FLUSH_INTERVAL_MS = 1500;
const FLASH_DURATION_MS = 550;

export const useMarketWebSocket = (options?: UseMarketWebSocketOptions) => {
  const [quotes, setQuotes] = useState<Record<string, LiveQuote>>({});
  const [history, setHistory] = useState<Record<string, PricePoint[]>>({});
  const [isConnected, setIsConnected] = useState<boolean>(false);
  const [tickCount, setTickCount] = useState<number>(0);
  const clientRef = useRef<Client | null>(null);
  const onSlTpTriggerRef = useRef(options?.onSlTpTrigger);

  // Tampons de régulation (empêche les re-rendus et clignotements sub-seconde sur les cryptos/actions actives)
  const pendingQuotesRef = useRef<Record<string, MarketQuote>>({});
  const pendingTicksRef = useRef<number>(0);
  const knownSymbolsRef = useRef<Set<string>>(new Set());
  const flashTimerRef = useRef<number | null>(null);

  useEffect(() => {
    onSlTpTriggerRef.current = options?.onSlTpTrigger;
  }, [options?.onSlTpTrigger]);

  // Initialisation initiale avec les derniers quotes connus reçus via REST
  const initializeQuotes = useCallback((initialQuotes: MarketQuote[]) => {
    initialQuotes.forEach((q) => {
      if (q?.symbol) knownSymbolsRef.current.add(q.symbol);
    });

    setQuotes((prev) => {
      const next = { ...prev };
      initialQuotes.forEach((q) => {
        if (
          !next[q.symbol] ||
          next[q.symbol].source === 'DB_CLOSE' ||
          (q.change24hPct !== undefined && next[q.symbol].change24hPct === undefined)
        ) {
          next[q.symbol] = {
            ...q,
            changePercent: q.change24hPct ?? next[q.symbol]?.changePercent,
            flash: null,
          };
        }
      });
      return next;
    });

    setHistory((prev) => {
      const next = { ...prev };
      initialQuotes.forEach((q) => {
        if (!next[q.symbol] || next[q.symbol].length === 0) {
          next[q.symbol] = [{ price: q.price, time: new Date(q.ts).toLocaleTimeString() }];
        }
      });
      return next;
    });
  }, []);

  const flushPendingQuotes = useCallback(() => {
    const batch = pendingQuotesRef.current;
    const symbols = Object.keys(batch);
    const ticksDelta = pendingTicksRef.current;

    if (symbols.length === 0 && ticksDelta === 0) {
      return;
    }

    pendingQuotesRef.current = {};
    pendingTicksRef.current = 0;

    if (ticksDelta > 0) {
      setTickCount((c) => c + ticksDelta);
    }

    if (symbols.length === 0) {
      return;
    }

    let anyFlash = false;

    setQuotes((prev) => {
      let changed = false;
      const next = { ...prev };

      for (const sym of symbols) {
        const quote = batch[sym];
        const current = prev[sym];

        // Ignorer un tick plus ancien que le cours déjà affiché (sauf remplacement de DB_CLOSE)
        if (current && current.source !== 'DB_CLOSE' && current.ts && quote.ts) {
          const curTs = Date.parse(current.ts);
          const incTs = Date.parse(quote.ts);
          if (Number.isFinite(curTs) && Number.isFinite(incTs) && incTs < curTs - 100) {
            continue;
          }
        }

        const previousClose = quote.previousClose ?? current?.previousClose;
        let change = current?.change ?? 0;
        let changePercent =
          quote.change24hPct !== undefined && quote.change24hPct !== null
            ? quote.change24hPct
            : current?.change24hPct ?? current?.changePercent ?? 0;
        let flash: 'up' | 'down' | null = null;

        if (previousClose && previousClose > 0) {
          change = quote.price - previousClose;
          if (quote.change24hPct === undefined || quote.change24hPct === null) {
            changePercent = (change / previousClose) * 100;
          }
        }

        if (current && current.price > 0) {
          const tickDiff = quote.price - current.price;
          if (!previousClose && tickDiff !== 0) {
            change = tickDiff;
            changePercent = (tickDiff / current.price) * 100;
          }
          if (tickDiff > 0) {
            flash = 'up';
            anyFlash = true;
          } else if (tickDiff < 0) {
            flash = 'down';
            anyFlash = true;
          }
        }

        next[sym] = {
          ...quote,
          previousClose,
          change24hPct:
            quote.change24hPct !== undefined && quote.change24hPct !== null
              ? quote.change24hPct
              : current?.change24hPct,
          change,
          changePercent,
          flash,
        };
        changed = true;
      }

      return changed ? next : prev;
    });

    setHistory((prev) => {
      let changed = false;
      const next = { ...prev };

      for (const sym of symbols) {
        const quote = batch[sym];
        const symbolHistory = prev[sym] || [];
        const lastPt = symbolHistory[symbolHistory.length - 1];
        // Ne dupliquer l'historique que si le prix a évolué ou si c'est le premier point
        if (lastPt && lastPt.price === quote.price && symbolHistory.length >= 2) {
          continue;
        }
        const timeStr = new Date(quote.ts).toLocaleTimeString();
        const updatedHistory = [...symbolHistory, { price: quote.price, time: timeStr }];
        if (updatedHistory.length > 50) {
          updatedHistory.shift();
        }
        next[sym] = updatedHistory;
        changed = true;
      }

      return changed ? next : prev;
    });

    // Effacer proprement l'état de flash après une courte impulsion visuelle
    if (anyFlash) {
      if (flashTimerRef.current != null) {
        window.clearTimeout(flashTimerRef.current);
      }
      flashTimerRef.current = window.setTimeout(() => {
        flashTimerRef.current = null;
        setQuotes((prev) => {
          let hasActiveFlash = false;
          for (const k of Object.keys(prev)) {
            if (prev[k].flash) {
              hasActiveFlash = true;
              break;
            }
          }
          if (!hasActiveFlash) return prev;
          const cleared: Record<string, LiveQuote> = {};
          for (const k of Object.keys(prev)) {
            cleared[k] = prev[k].flash ? { ...prev[k], flash: null } : prev[k];
          }
          return cleared;
        });
      }, FLASH_DURATION_MS);
    }
  }, []);

  useEffect(() => {
    const wsUrl = resolveWsUrl();
    const flushInterval = window.setInterval(flushPendingQuotes, UI_FLUSH_INTERVAL_MS);

    const client = new Client({
      brokerURL: wsUrl,
      reconnectDelay: 3000,
      heartbeatIncoming: 4000,
      heartbeatOutgoing: 4000,
      debug: () => {},
      onConnect: () => {
        setIsConnected(true);

        client.subscribe('/topic/quotes', (message: IMessage) => {
          try {
            const quote: MarketQuote = JSON.parse(message.body);
            if (!quote || !quote.symbol || !(quote.price > 0)) return;

            pendingTicksRef.current += 1;
            const prevBuffered = pendingQuotesRef.current[quote.symbol];
            if (prevBuffered && prevBuffered.ts && quote.ts) {
              const prevTs = Date.parse(prevBuffered.ts);
              const incTs = Date.parse(quote.ts);
              if (Number.isFinite(prevTs) && Number.isFinite(incTs) && incTs < prevTs) {
                return;
              }
            }
            pendingQuotesRef.current[quote.symbol] = quote;

            // Affichage immédiat pour le tout premier cours d'un symbole encore absent de l'écran
            if (!knownSymbolsRef.current.has(quote.symbol)) {
              knownSymbolsRef.current.add(quote.symbol);
              flushPendingQuotes();
            }
          } catch (err) {
            console.error('Erreur parsing quote STOMP:', err);
          }
        });

        // 2. Écoute des déclenchements automatiques Stop-Loss & Take-Profit
        client.subscribe('/topic/sl-tp-triggers', (message: IMessage) => {
          try {
            const triggerEvent: SlTpTriggerEvent = JSON.parse(message.body);
            onSlTpTriggerRef.current?.(triggerEvent);
          } catch (err) {
            console.error('Erreur parsing SL/TP trigger STOMP:', err);
          }
        });
      },
      onDisconnect: () => {
        setIsConnected(false);
      },
      onStompError: () => {
        setIsConnected(false);
      },
    });

    client.activate();
    clientRef.current = client;

    return () => {
      window.clearInterval(flushInterval);
      if (flashTimerRef.current != null) {
        window.clearTimeout(flashTimerRef.current);
        flashTimerRef.current = null;
      }
      client.deactivate();
    };
  }, [flushPendingQuotes]);

  return {
    quotes,
    history,
    isConnected,
    tickCount,
    initializeQuotes,
  };
};
