import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { getCandles, CandleItem } from '../api/market';
import { PositionItem } from '../api/trading';
import { LiveQuote, PricePoint } from '../hooks/useMarketWebSocket';
import { getAssetDisplay } from '../utils/assetCatalog';
import { useTheme } from '../context/ThemeContext';
import { ChartSkeleton, LivePulseDot, AssetLogo } from './ui';
import {
  computeSMA,
  computeEMA,
  computeBollingerBands,
  computeLatestRSI,
  resolveTimeToX,
  DrawTool,
  PriceLevel,
  TrendLine,
  MeasureRange,
  ChartAnchor,
} from './chart/chartIndicators';
import { FullscreenOrderDock } from './chart/FullscreenOrderDock';
import {
  TrendingUp,
  TrendingDown,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  BarChart2,
  LineChart,
  Zap,
  Volume2,
  Clock,
  Maximize2,
  Minimize2,
  MousePointer2,
  Minus,
  PenLine,
  Ruler,
  Trash2,
  PanelRight,
  X,
  FileSpreadsheet,
} from 'lucide-react';

const FOREX_FIAT_SET = new Set(['EUR', 'USD', 'GBP', 'JPY', 'CHF', 'AUD', 'CAD', 'NZD']);
const MULTI_ASSET_NON_EQUITY_SET = new Set([
  'GLD', 'SLV', 'USO', 'BNO', 'UNG', 'CPER', 'DBA',
  'IEF', 'TLT', 'SHY', 'BND', 'LQD', 'HYG', 'TIP',
]);

function isForexPairSymbol(sym: string): boolean {
  const parts = sym.trim().toUpperCase().split('/');
  return parts.length === 2 && FOREX_FIAT_SET.has(parts[0]) && FOREX_FIAT_SET.has(parts[1]);
}

function isCryptoAssetSymbol(sym: string): boolean {
  const clean = sym.trim().toUpperCase();
  return (
    clean.startsWith('BINANCE:') ||
    clean.startsWith('COINBASE:') ||
    clean.endsWith('USDT') ||
    clean.endsWith('BUSD')
  );
}

function mapSymbolToBinanceWsStream(
  sym: string,
  res: string
): { pair: string; interval: string } | null {
  if (!isCryptoAssetSymbol(sym)) return null;
  let pair = sym.trim().toUpperCase().replace('BINANCE:', '').replace('COINBASE:', '');
  if (!pair.endsWith('USDT') && !pair.endsWith('BUSD') && !pair.endsWith('USDC')) {
    pair = `${pair}USDT`;
  }
  if (pair === 'MATICUSDT' || pair === 'MATICBUSD') {
    pair = 'POLUSDT';
  }
  const intervalMap: Record<string, string> = {
    '1': '1m',
    '3': '3m',
    '5': '5m',
    '15': '15m',
    '30': '30m',
    '60': '1h',
    D: '1d',
  };
  return {
    pair: pair.toLowerCase(),
    interval: intervalMap[res] || '15m',
  };
}

function isQuoteFreshForCandle(
  quote: LiveQuote | undefined,
  lastCandleTsMs: number,
  bucketDurationMs: number
): boolean {
  if (!quote || !quote.price || quote.price <= 0) return false;
  if (quote.source && quote.source.toUpperCase() === 'DB_CLOSE') return false;
  if (quote.ts && Number.isFinite(lastCandleTsMs)) {
    const qMs = Date.parse(quote.ts);
    if (Number.isFinite(qMs) && qMs < lastCandleTsMs - Math.max(bucketDurationMs, 60_000)) {
      return false;
    }
  }
  return true;
}

interface TradingViewChartProps {
  symbol: string;
  currentQuote?: LiveQuote;
  points?: PricePoint[];
  onBuy?: () => void;
  onSell?: () => void;
  watchlist?: string[];
  onSelectSymbol?: (symbol: string) => void;
  portfolioCash?: number | null;
  positions?: PositionItem[];
  onOrderExecuted?: () => void;
  feedLabel?: string;
}

type TimeframeOption = {
  id: string;
  label: string;
  intervalSec: number;
};

const TIMEFRAMES: TimeframeOption[] = [
  { id: '1', label: '1m', intervalSec: 60 },
  { id: '3', label: '3m', intervalSec: 180 },
  { id: '5', label: '5m', intervalSec: 300 },
  { id: '15', label: '15m', intervalSec: 900 },
  { id: '30', label: '30m', intervalSec: 1800 },
  { id: '60', label: '1h', intervalSec: 3600 },
  { id: 'D', label: '1D', intervalSec: 86400 },
];

function hashSymbolSeed(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

function createMulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates an organic, asset-unique multi-regime OHLCV history anchored to targetEndPrice
 * so fallback charts NEVER render identical straight-line slopes across different symbols.
 */
function buildDistinctSymbolCandles(
  symbol: string,
  resolution: string,
  targetEndPrice: number,
  barCount: number,
  nowMs: number,
  bucketDurationMs: number
): CandleItem[] {
  const seed = hashSymbolSeed(`${symbol.toUpperCase()}::${resolution}`);
  const rng = createMulberry32(seed);
  const endPrice = targetEndPrice > 0 ? targetEndPrice : 100.0;
  const isCryptoAsset = symbol.includes(':') || symbol.endsWith('USDT');
  const isFxAsset = isForexPairSymbol(symbol);
  const baseVol = isCryptoAsset ? 0.0095 : isFxAsset ? 0.0014 : 0.0048;

  // Unique cyclical regime frequencies & phase shifts per symbol
  const freq1 = 0.14 + rng() * 0.22;
  const freq2 = 0.35 + rng() * 0.38;
  const phase1 = rng() * Math.PI * 2;
  const phase2 = rng() * Math.PI * 2;
  const regimeBias = (rng() - 0.5) * 0.0008;

  // Build normalized random walk backward-adjusted so the final close lands at endPrice
  const rawCloses: number[] = new Array(barCount);
  let cur = 1.0;
  for (let i = 0; i < barCount; i++) {
    const wave =
      Math.sin(i * freq1 + phase1) * baseVol * 0.55 +
      Math.cos(i * freq2 + phase2) * baseVol * 0.35;
    const shock = (rng() - 0.5) * 2.1 * baseVol;
    const ret = regimeBias + wave + shock;
    cur = Math.max(0.25, cur * (1 + ret));
    rawCloses[i] = cur;
  }

  const scale = endPrice / rawCloses[barCount - 1];
  const closes = rawCloses.map((v) => v * scale);
  const list: CandleItem[] = [];

  for (let i = 0; i < barCount; i++) {
    const barTs = new Date(nowMs - (barCount - 1 - i) * bucketDurationMs).toISOString();
    const close = i === barCount - 1 ? endPrice : closes[i];
    const open = i === 0 ? close * (1 + (rng() - 0.5) * baseVol) : closes[i - 1];
    const spread = Math.abs(close - open);
    const wickUp = (0.25 + rng() * 0.9) * Math.max(spread, close * baseVol * 0.45);
    const wickDown = (0.25 + rng() * 0.9) * Math.max(spread, close * baseVol * 0.45);
    const high = Math.max(open, close) + wickUp;
    const low = Math.max(1e-6, Math.min(open, close) - wickDown);
    const vol = Math.floor((2500 + rng() * 28000) * (1 + spread / Math.max(close * baseVol, 1e-6)));

    list.push({
      symbol,
      resolution,
      ts: barTs,
      open,
      high,
      low,
      close,
      volume: vol,
    });
  }
  return list;
}

export const TradingViewChart: React.FC<TradingViewChartProps> = ({
  symbol,
  currentQuote,
  points = [],
  onBuy,
  onSell,
  watchlist = [],
  onSelectSymbol,
  portfolioCash,
  positions = [],
  onOrderExecuted,
  feedLabel = 'FLUX LIVE',
}) => {
  const { isDark } = useTheme();
  const [resolution, setResolution] = useState<string>('15');
  const [chartMode, setChartMode] = useState<'candles' | 'line'>('candles');
  const [showSma, setShowSma] = useState<boolean>(true);
  const [showEma, setShowEma] = useState<boolean>(false);
  const [showBb, setShowBb] = useState<boolean>(false);
  const [showVolume, setShowVolume] = useState<boolean>(true);
  const [candles, setCandles] = useState<CandleItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [tickAnim, setTickAnim] = useState<boolean>(false);
  const [liveSourceTag, setLiveSourceTag] = useState<string>(feedLabel);
  const [binanceLivePrice, setBinanceLivePrice] = useState<{
    symbol: string;
    price: number;
    ts: string;
  } | null>(null);

  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [showOrderDock, setShowOrderDock] = useState<boolean>(true);
  const [drawTool, setDrawTool] = useState<DrawTool>('cursor');
  const [priceLevelsBySymbol, setPriceLevelsBySymbol] = useState<Record<string, PriceLevel[]>>({});
  const [trendLinesBySymbol, setTrendLinesBySymbol] = useState<Record<string, TrendLine[]>>({});
  const [pendingTrendStart, setPendingTrendStart] = useState<ChartAnchor | null>(null);
  const [measureStart, setMeasureStart] = useState<ChartAnchor | null>(null);
  const [measureRangeBySymbol, setMeasureRangeBySymbol] = useState<Record<string, MeasureRange | null>>({});

  const [visibleCount, setVisibleCount] = useState<number>(48);
  const [panOffset, setPanOffset] = useState<number>(0);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [hoverY, setHoverY] = useState<number | null>(null);
  const [hoverAnchor, setHoverAnchor] = useState<ChartAnchor | null>(null);
  const [canvasWidth, setCanvasWidth] = useState<number>(820);
  const [canvasHeight, setCanvasHeight] = useState<number>(336);

  const plotContainerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const isDraggingRef = useRef<boolean>(false);
  const dragStartXRef = useRef<number>(0);
  const dragStartPanRef = useRef<number>(0);
  const activeSymbolRef = useRef<string>(symbol);
  const fetchIdRef = useRef<number>(0);
  const loadingRef = useRef<boolean>(true);
  const livePriceRef = useRef<number>(0);
  const liveQuoteRef = useRef<LiveQuote | undefined>(currentQuote);

  activeSymbolRef.current = symbol;
  loadingRef.current = loading;
  liveQuoteRef.current = currentQuote;
  livePriceRef.current =
    currentQuote?.price || (points.length > 0 ? points[points.length - 1].price : 0);

  // Measure actual pixel dimensions for crisp, unstretched SVG coordinates
  useEffect(() => {
    const el = plotContainerRef.current;
    if (!el) return;
    const updateSize = () => {
      if (el.clientWidth > 0) setCanvasWidth(el.clientWidth);
      if (el.clientHeight > 0) setCanvasHeight(el.clientHeight);
    };
    updateSize();
    const raf = requestAnimationFrame(updateSize);
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [isFullscreen, showOrderDock, loading]);

  // Escape key exits fullscreen & body scroll lock
  useEffect(() => {
    if (!isFullscreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (pendingTrendStart || measureStart) {
          setPendingTrendStart(null);
          setMeasureStart(null);
        } else {
          setIsFullscreen(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isFullscreen, pendingTrendStart, measureStart]);

  // Reset transient drawing anchors on symbol/timeframe change
  useEffect(() => {
    setPendingTrendStart(null);
    setMeasureStart(null);
  }, [symbol, resolution]);

  const currentPosition = useMemo(
    () => positions.find((p) => p.symbol.toUpperCase() === symbol.toUpperCase()),
    [positions, symbol]
  );

  const loadCandles = useCallback(
    async (res: string, silent: boolean = false, signal?: AbortSignal) => {
      const reqSymbol = symbol;
      const fetchId = ++fetchIdRef.current;
      if (!silent) {
        setLoading(true);
        setCandles([]);
        setHoverIndex(null);
        setHoverY(null);
        setBinanceLivePrice(null);
        setLiveSourceTag(
          isCryptoAssetSymbol(reqSymbol)
            ? 'BINANCE KLINES 24/7'
            : isForexPairSymbol(reqSymbol)
              ? 'FX INTERBANK 24/5'
              : feedLabel
        );
      }

      try {
        const data = await getCandles(reqSymbol, res, undefined, undefined, true, signal);
        if (
          signal?.aborted ||
          fetchId !== fetchIdRef.current ||
          activeSymbolRef.current !== reqSymbol
        ) {
          return;
        }

        const tfSec = TIMEFRAMES.find((t) => t.id === res)?.intervalSec || 900;
        const bucketDurationMs = tfSec * 1000;
        const nowMs = Date.now();
        const activeQ = liveQuoteRef.current;
        const currentLivePrice =
          activeQ && activeQ.price > 0 ? activeQ.price : livePriceRef.current;

        // Sanitize backend candles & guard against stale cross-symbol scale mismatches or DB 0-volume artifacts
        const rawValid = (data || []).filter((d) => {
          if (!d || d.close <= 0 || d.high <= 0 || d.low <= 0 || d.high < d.low) return false;
          if (d.symbol && d.symbol.toUpperCase() !== reqSymbol.toUpperCase()) return false;
          if (currentLivePrice > 0) {
            const ratio = d.close / currentLivePrice;
            if (ratio > 4.0 || ratio < 0.25) return false;
          }
          return true;
        });

        // Sort strictly ascending & deduplicate timestamps
        const dedupMap = new Map<number, CandleItem>();
        for (const item of rawValid) {
          const tsMs = new Date(item.ts).getTime();
          if (Number.isFinite(tsMs)) {
            dedupMap.set(tsMs, item);
          }
        }
        const cleanData = Array.from(dedupMap.entries())
          .sort((a, b) => a[0] - b[0])
          .map((e) => e[1]);

        let candlesList: CandleItem[] = [];

        if (cleanData.length >= 12) {
          candlesList = [...cleanData];
          setLiveSourceTag(
            isCryptoAssetSymbol(reqSymbol)
              ? 'BINANCE LIVE 24/7'
              : isForexPairSymbol(reqSymbol)
                ? 'FX INTERBANK 24/5'
                : 'YAHOO / FINNHUB LIVE'
          );

          const last = candlesList[candlesList.length - 1];
          const lastTsMs = new Date(last.ts).getTime();

          // N'injecter le quote en cours que s'il est plus récent que la dernière bougie (jamais DB_CLOSE périmé)
          if (isQuoteFreshForCandle(activeQ, lastTsMs, bucketDurationMs) && currentLivePrice > 0) {
            const relDiff = Math.abs(currentLivePrice - last.close) / Math.max(last.close, 1e-8);
            const qTsMs = activeQ?.ts ? Date.parse(activeQ.ts) : nowMs;
            const quoteBucket = Math.floor(qTsMs / bucketDurationMs) * bucketDurationMs;
            const lastBucket = Math.floor(lastTsMs / bucketDurationMs) * bucketDurationMs;

            if (quoteBucket <= lastBucket) {
              candlesList[candlesList.length - 1] = {
                ...last,
                high: Math.max(last.high, currentLivePrice),
                low: Math.min(last.low, currentLivePrice),
                close: currentLivePrice,
              };
            } else if (relDiff > 0.00015 && relDiff < 0.25) {
              candlesList.push({
                symbol: reqSymbol,
                resolution: res,
                ts: new Date(quoteBucket).toISOString(),
                open: last.close,
                high: Math.max(last.close, currentLivePrice),
                low: Math.min(last.close, currentLivePrice),
                close: currentLivePrice,
                volume: Math.max(1, Math.floor(last.volume * 0.2)),
              });
            }
          }
        } else if (cleanData.length > 0) {
          candlesList = cleanData;
          setLiveSourceTag('HISTORIQUE PARTIEL');
        } else {
          setLiveSourceTag('REPLI HISTORIQUE');
          const fallbackEnd = currentLivePrice > 0 ? currentLivePrice : 100.0;
          candlesList = buildDistinctSymbolCandles(
            reqSymbol,
            res,
            fallbackEnd,
            48,
            nowMs,
            bucketDurationMs
          );
        }

        if (fetchId === fetchIdRef.current && activeSymbolRef.current === reqSymbol) {
          setCandles(candlesList);
        }
      } catch (e: any) {
        if (e?.name === 'CanceledError' || e?.code === 'ERR_CANCELED' || signal?.aborted) {
          return;
        }
        if (fetchId === fetchIdRef.current && activeSymbolRef.current === reqSymbol && !silent) {
          console.warn('[TradingViewChart] Erreur fetch bougies:', e);
          setLiveSourceTag('REPLI HORS-LIGNE');
          const tfSec = TIMEFRAMES.find((t) => t.id === res)?.intervalSec || 900;
          const bucketDurationMs = tfSec * 1000;
          const fallbackEnd = livePriceRef.current > 0 ? livePriceRef.current : 100.0;
          setCandles(
            buildDistinctSymbolCandles(reqSymbol, res, fallbackEnd, 48, Date.now(), bucketDurationMs)
          );
        }
      } finally {
        if (!silent && fetchId === fetchIdRef.current) {
          setLoading(false);
          setPanOffset(0);
        }
      }
    },
    [symbol, feedLabel]
  );

  // Chargement initial + auto-rafraîchissement temps réel silencieux (toutes les 5s sur non-crypto)
  useEffect(() => {
    const controller = new AbortController();
    loadCandles(resolution, false, controller.signal);

    const pollMs = isCryptoAssetSymbol(symbol) ? 15000 : 5000;
    const intervalId = window.setInterval(() => {
      if (activeSymbolRef.current === symbol) {
        loadCandles(resolution, true, controller.signal);
      }
    }, pollMs);

    return () => {
      controller.abort();
      window.clearInterval(intervalId);
    };
  }, [symbol, resolution, loadCandles]);

  // Flux WebSocket Binance @kline lissé (cadence max 1.5s) pour des bougies fluides sans clignotement sub-seconde
  useEffect(() => {
    const streamSpec = mapSymbolToBinanceWsStream(symbol, resolution);
    if (!streamSpec) return;

    const reqSymbol = symbol;
    const reqRes = resolution;
    const wsCandidates = [
      `wss://data-stream.binance.vision/ws/${streamSpec.pair}@kline_${streamSpec.interval}`,
      `wss://stream.binance.com:9443/ws/${streamSpec.pair}@kline_${streamSpec.interval}`,
    ];
    let ws: WebSocket | null = null;
    let closedByCleanup = false;
    let openedOnce = false;
    let hasPaintedFirstFrame = false;
    let pendingFrame: {
      open: number;
      high: number;
      low: number;
      close: number;
      vol: number;
      startMs: number;
    } | null = null;
    let tickAnimTimer: number | null = null;

    const applyPendingFrame = () => {
      if (closedByCleanup || activeSymbolRef.current !== reqSymbol || !pendingFrame) return;
      const frame = pendingFrame;
      pendingFrame = null;

      const tsIso = new Date(frame.startMs).toISOString();
      setLiveSourceTag('BINANCE WS LIVE');
      setBinanceLivePrice({ symbol: reqSymbol, price: frame.close, ts: tsIso });
      setTickAnim(true);
      if (tickAnimTimer != null) window.clearTimeout(tickAnimTimer);
      tickAnimTimer = window.setTimeout(() => {
        tickAnimTimer = null;
        setTickAnim(false);
      }, 220);

      setCandles((prev) => {
        if (loadingRef.current || !prev || prev.length === 0) return prev;
        const last = prev[prev.length - 1];
        const lastMs = new Date(last.ts).getTime();

        if (frame.startMs < lastMs) return prev;
        if (Math.abs(frame.startMs - lastMs) < 1000 || frame.startMs === lastMs) {
          const updated: CandleItem = {
            ...last,
            ts: tsIso,
            open: frame.open,
            high: Math.max(frame.high, last.high),
            low: Math.min(frame.low, last.low),
            close: frame.close,
            volume: Number.isFinite(frame.vol) ? frame.vol : last.volume,
          };
          return [...prev.slice(0, -1), updated];
        }
        const nextCandle: CandleItem = {
          symbol: reqSymbol,
          resolution: reqRes,
          ts: tsIso,
          open: frame.open,
          high: frame.high,
          low: frame.low,
          close: frame.close,
          volume: Number.isFinite(frame.vol) ? frame.vol : 0,
        };
        return [...prev.slice(-150), nextCandle];
      });
    };

    const flushTimer = window.setInterval(applyPendingFrame, 1500);

    const openSocket = (idx: number) => {
      if (closedByCleanup || idx >= wsCandidates.length) return;
      try {
        const sock = new WebSocket(wsCandidates[idx]);
        ws = sock;
        sock.onopen = () => {
          openedOnce = true;
          if (!closedByCleanup && activeSymbolRef.current === reqSymbol) {
            setLiveSourceTag('BINANCE WS LIVE');
          }
        };
        sock.onmessage = (evt) => {
          if (closedByCleanup || activeSymbolRef.current !== reqSymbol) return;
          try {
            const payload = JSON.parse(evt.data);
            const k = payload?.k;
            if (!k) return;

            const open = parseFloat(k.o);
            const high = parseFloat(k.h);
            const low = parseFloat(k.l);
            const close = parseFloat(k.c);
            const vol = parseFloat(k.v);
            const startMs = Number(k.t);
            if (!Number.isFinite(close) || close <= 0 || !Number.isFinite(startMs)) return;

            pendingFrame = { open, high, low, close, vol, startMs };
            if (!hasPaintedFirstFrame) {
              hasPaintedFirstFrame = true;
              applyPendingFrame();
            }
          } catch {
            // ignore malformed WS frame
          }
        };
        sock.onerror = () => {
          if (!closedByCleanup && !openedOnce && idx + 1 < wsCandidates.length) {
            try {
              sock.close();
            } catch {
              // ignore
            }
            openSocket(idx + 1);
          }
        };
      } catch {
        if (!closedByCleanup && idx + 1 < wsCandidates.length) {
          openSocket(idx + 1);
        }
      }
    };

    openSocket(0);

    return () => {
      closedByCleanup = true;
      window.clearInterval(flushTimer);
      if (tickAnimTimer != null) window.clearTimeout(tickAnimTimer);
      try {
        ws?.close();
      } catch {
        // ignore close error
      }
    };
  }, [symbol, resolution]);

  const activeBinancePrice =
    binanceLivePrice && binanceLivePrice.symbol === symbol ? binanceLivePrice.price : 0;
  const latestPrice =
    activeBinancePrice ||
    currentQuote?.price ||
    (points.length > 0 ? points[points.length - 1].price : 0);
  const latestTs = currentQuote?.ts;

  useEffect(() => {
    if (!latestPrice || latestPrice <= 0) return;

    setTickAnim(true);
    const timer = setTimeout(() => setTickAnim(false), 260);

    const nowMs = Date.now();
    const tfSec = TIMEFRAMES.find((t) => t.id === resolution)?.intervalSec || 900;
    const bucketDurationMs = tfSec * 1000;

    setCandles((prev) => {
      if (loadingRef.current || !prev || prev.length === 0) {
        return prev;
      }

      const last = prev[prev.length - 1];
      if (last.symbol && last.symbol.toUpperCase() !== symbol.toUpperCase()) {
        return prev;
      }

      const lastCandleMs = new Date(last.ts).getTime();
      const qObj = liveQuoteRef.current;
      // Bloquer tout quote périmé (DB_CLOSE ou antérieur à la dernière bougie réelle)
      if (qObj && !isQuoteFreshForCandle(qObj, lastCandleMs, bucketDurationMs) && !activeBinancePrice) {
        return prev;
      }

      const scaleRatio = latestPrice / Math.max(last.close, 1e-9);
      if (scaleRatio > 4.0 || scaleRatio < 0.25) {
        return prev;
      }

      const qTsMs =
        qObj?.ts && Number.isFinite(Date.parse(qObj.ts)) ? Date.parse(qObj.ts) : nowMs;
      const targetBucket = Math.floor(qTsMs / bucketDurationMs) * bucketDurationMs;
      const lastCandleBucket = Math.floor(lastCandleMs / bucketDurationMs) * bucketDurationMs;

      if (targetBucket <= lastCandleBucket) {
        const updated: CandleItem = {
          ...last,
          high: Math.max(last.high, latestPrice),
          low: Math.min(last.low, latestPrice),
          close: latestPrice,
          volume: (last.volume || 0) + 1,
        };
        return [...prev.slice(0, -1), updated];
      } else {
        const newCandle: CandleItem = {
          symbol,
          resolution,
          ts: new Date(targetBucket).toISOString(),
          open: last.close,
          high: Math.max(last.close, latestPrice),
          low: Math.min(last.close, latestPrice),
          close: latestPrice,
          volume: 1,
        };
        return [...prev.slice(-150), newCandle];
      }
    });

    return () => clearTimeout(timer);
  }, [latestPrice, latestTs, resolution, symbol, activeBinancePrice]);

  const switchTimeframe = (dir: 'in' | 'out') => {
    const currentIndex = TIMEFRAMES.findIndex((t) => t.id === resolution);
    if (dir === 'in' && currentIndex > 0) {
      setResolution(TIMEFRAMES[currentIndex - 1].id);
      setVisibleCount(40);
    } else if (dir === 'out' && currentIndex < TIMEFRAMES.length - 1) {
      setResolution(TIMEFRAMES[currentIndex + 1].id);
      setVisibleCount(48);
    }
  };

  const handleZoom = (delta: number) => {
    setVisibleCount((prev) => {
      const next = prev + delta;
      if (next < 18) {
        switchTimeframe('in');
        return 35;
      }
      if (next > 90) {
        switchTimeframe('out');
        return 48;
      }
      return Math.max(18, Math.min(100, next));
    });
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    handleZoom(e.deltaY < 0 ? -4 : 4);
  };

  const priceAxisWidth = 74;
  const timeAxisHeight = 26;
  const chartHeight = isFullscreen ? Math.max(340, canvasHeight - timeAxisHeight) : 310;
  const plotW = Math.max(200, canvasWidth - priceAxisWidth);
  const currentIntervalSec = TIMEFRAMES.find((t) => t.id === resolution)?.intervalSec || 900;

  const { visibleCandles, startIndex } = useMemo(() => {
    if (!candles || candles.length === 0) return { visibleCandles: [], startIndex: 0 };
    const count = Math.min(candles.length, visibleCount);
    const end = candles.length - panOffset;
    const start = Math.max(0, end - count);
    return {
      visibleCandles: candles.slice(start, end),
      startIndex: start,
    };
  }, [candles, visibleCount, panOffset]);

  const { minPrice, priceRange, maxVol } = useMemo(() => {
    if (visibleCandles.length === 0) return { minPrice: 0, priceRange: 1, maxVol: 1 };
    let min = Infinity;
    let max = -Infinity;
    let mv = 0;
    for (const c of visibleCandles) {
      if (c.low < min) min = c.low;
      if (c.high > max) max = c.high;
      if (c.volume > mv) mv = c.volume;
    }
    if (min === max) {
      const pad = Math.max(Math.abs(min) * 0.002, 0.0005);
      min -= pad;
      max += pad;
    }
    const pRange = max - min;
    const paddedMin = min - pRange * 0.06;
    const paddedMax = max + pRange * 0.06;
    return {
      minPrice: paddedMin,
      priceRange: paddedMax - paddedMin || 1,
      maxVol: mv || 1,
    };
  }, [visibleCandles]);

  const priceToY = (price: number) =>
    10 + (chartHeight - 20) - ((price - minPrice) / priceRange) * (chartHeight - 20);

  const yToPrice = (y: number) =>
    minPrice + ((10 + (chartHeight - 20) - y) / Math.max(1, chartHeight - 20)) * priceRange;

  const getChartAnchorFromEvent = (e: React.MouseEvent): { anchor: ChartAnchor; y: number } | null => {
    if (!svgRef.current || visibleCandles.length === 0) return null;
    const rect = svgRef.current.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;
    if (mouseX < 0 || mouseX > plotW || mouseY < 0 || mouseY > chartHeight) return null;
    const slotWidth = plotW / visibleCandles.length;
    const idx = Math.min(visibleCandles.length - 1, Math.max(0, Math.floor(mouseX / slotWidth)));
    const candle = visibleCandles[idx];
    return {
      anchor: {
        time: Date.parse(candle.ts),
        price: yToPrice(mouseY),
      },
      y: mouseY,
    };
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (drawTool === 'cursor') {
      isDraggingRef.current = true;
      dragStartXRef.current = e.clientX;
      dragStartPanRef.current = panOffset;
      return;
    }

    const hit = getChartAnchorFromEvent(e);
    if (!hit) return;

    if (drawTool === 'hline') {
      const id = `lvl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setPriceLevelsBySymbol((prev) => ({
        ...prev,
        [symbol]: [...(prev[symbol] || []), { id, price: hit.anchor.price }],
      }));
      setDrawTool('cursor');
    } else if (drawTool === 'trendline') {
      if (!pendingTrendStart) {
        setPendingTrendStart(hit.anchor);
      } else {
        const id = `tl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        setTrendLinesBySymbol((prev) => ({
          ...prev,
          [symbol]: [...(prev[symbol] || []), { id, p1: pendingTrendStart, p2: hit.anchor }],
        }));
        setPendingTrendStart(null);
        setDrawTool('cursor');
      }
    } else if (drawTool === 'measure') {
      if (!measureStart) {
        setMeasureStart(hit.anchor);
        setMeasureRangeBySymbol((prev) => ({ ...prev, [symbol]: null }));
      } else {
        setMeasureRangeBySymbol((prev) => ({
          ...prev,
          [symbol]: { p1: measureStart, p2: hit.anchor },
        }));
        setMeasureStart(null);
      }
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (drawTool === 'cursor' && isDraggingRef.current) {
      const diffX = e.clientX - dragStartXRef.current;
      const newPan = Math.max(
        0,
        Math.min(candles.length - visibleCount, Math.round(dragStartPanRef.current + diffX * 0.25))
      );
      setPanOffset(newPan);
    }

    if (svgRef.current && visibleCandles.length > 0) {
      const rect = svgRef.current.getBoundingClientRect();
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;
      if (mouseX >= 0 && mouseX <= plotW) {
        const slotWidth = plotW / visibleCandles.length;
        const index = Math.min(visibleCandles.length - 1, Math.max(0, Math.floor(mouseX / slotWidth)));
        setHoverIndex(index);
        if (mouseY >= 0 && mouseY <= chartHeight) {
          setHoverY(mouseY);
          setHoverAnchor({
            time: Date.parse(visibleCandles[index].ts),
            price: yToPrice(mouseY),
          });
        } else {
          setHoverY(null);
          setHoverAnchor(null);
        }
      } else {
        setHoverIndex(null);
        setHoverY(null);
        setHoverAnchor(null);
      }
    }
  };

  const handleMouseUp = () => {
    isDraggingRef.current = false;
  };

  const handleMouseLeave = () => {
    isDraggingRef.current = false;
    setHoverIndex(null);
    setHoverY(null);
    setHoverAnchor(null);
  };

  const smaValues = useMemo(() => {
    if (!showSma || candles.length === 0) return [];
    return computeSMA(candles, 20).slice(startIndex, startIndex + visibleCandles.length);
  }, [candles, showSma, startIndex, visibleCandles.length]);

  const emaValues = useMemo(() => {
    if (!showEma || candles.length === 0) return [];
    return computeEMA(candles, 12).slice(startIndex, startIndex + visibleCandles.length);
  }, [candles, showEma, startIndex, visibleCandles.length]);

  const bbValues = useMemo(() => {
    if (!showBb || candles.length === 0) return [];
    return computeBollingerBands(candles, 20, 2).slice(startIndex, startIndex + visibleCandles.length);
  }, [candles, showBb, startIndex, visibleCandles.length]);

  const rsi14 = useMemo(() => computeLatestRSI(candles, 14), [candles]);

  const symbolLevels = priceLevelsBySymbol[symbol] || [];
  const symbolTrendLines = trendLinesBySymbol[symbol] || [];
  const symbolMeasure = measureRangeBySymbol[symbol] || null;
  const activeMeasure: MeasureRange | null =
    measureStart && hoverAnchor ? { p1: measureStart, p2: hoverAnchor } : symbolMeasure;

  const removePriceLevel = (id: string) => {
    setPriceLevelsBySymbol((prev) => ({
      ...prev,
      [symbol]: (prev[symbol] || []).filter((lvl) => lvl.id !== id),
    }));
  };

  const removeTrendLine = (id: string) => {
    setTrendLinesBySymbol((prev) => ({
      ...prev,
      [symbol]: (prev[symbol] || []).filter((tl) => tl.id !== id),
    }));
  };

  const clearAllDrawings = () => {
    setPriceLevelsBySymbol((prev) => ({ ...prev, [symbol]: [] }));
    setTrendLinesBySymbol((prev) => ({ ...prev, [symbol]: [] }));
    setMeasureRangeBySymbol((prev) => ({ ...prev, [symbol]: null }));
    setPendingTrendStart(null);
    setMeasureStart(null);
    setDrawTool('cursor');
  };

  const drawingsCount =
    symbolLevels.length + symbolTrendLines.length + (symbolMeasure ? 1 : 0);

  const activeCandle =
    hoverIndex !== null && visibleCandles[hoverIndex]
      ? visibleCandles[hoverIndex]
      : visibleCandles[visibleCandles.length - 1];

  const lastVisibleCandle = visibleCandles[visibleCandles.length - 1];
  const lastCandleMs = lastVisibleCandle ? new Date(lastVisibleCandle.ts).getTime() : 0;
  const quoteIsFresh = isQuoteFreshForCandle(
    currentQuote,
    lastCandleMs,
    currentIntervalSec * 1000
  );
  const currentDisplayPrice =
    activeBinancePrice > 0
      ? activeBinancePrice
      : quoteIsFresh && currentQuote?.price
        ? currentQuote.price
        : lastVisibleCandle?.close || latestPrice || 0;
  const hasMarketChangePct =
    hoverIndex === null &&
    currentQuote?.change24hPct !== undefined &&
    currentQuote?.change24hPct !== null;
  const refPrevClose =
    hasMarketChangePct && currentQuote?.previousClose && currentQuote.previousClose > 0
      ? currentQuote.previousClose
      : hasMarketChangePct && currentDisplayPrice > 0
        ? currentDisplayPrice / (1 + (currentQuote!.change24hPct! / 100))
        : 0;
  const isUpSession = hasMarketChangePct
    ? currentQuote!.change24hPct! >= 0
    : activeCandle
      ? activeCandle.close >= activeCandle.open
      : true;
  const priceChange =
    hasMarketChangePct && refPrevClose > 0
      ? currentDisplayPrice - refPrevClose
      : activeCandle
        ? activeCandle.close - activeCandle.open
        : 0;
  const priceChangePct = hasMarketChangePct
    ? currentQuote!.change24hPct!
    : activeCandle && activeCandle.open > 0
      ? (priceChange / activeCandle.open) * 100
      : 0;

  const gridTicks = isFullscreen ? 7 : 5;
  const gridPrices = useMemo(() => {
    const list: number[] = [];
    const step = priceRange / gridTicks;
    for (let i = 0; i <= gridTicks; i++) {
      list.push(minPrice + i * step);
    }
    return list;
  }, [minPrice, priceRange, gridTicks]);

  const isFx = isForexPairSymbol(symbol);
  const isJpyFx = isFx && symbol.toUpperCase().includes('JPY');
  const pricePrefix = isFx ? '' : '$';

  const fmtAxisPrice = (p: number) =>
    isFx
      ? p.toFixed(isJpyFx ? 3 : 4)
      : p >= 1000
      ? p.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
      : p.toFixed(p < 2 ? 4 : p < 10 ? 3 : 2);

  const fmtDisplayPrice = (p: number) =>
    isFx
      ? p.toFixed(isJpyFx ? 3 : 5)
      : p >= 1000
      ? p.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
      : p.toFixed(p < 2 ? 4 : p < 10 ? 3 : 2);

  const symbolPosition = useMemo(
    () => positions.find((p) => p.symbol === symbol),
    [positions, symbol]
  );

  if (loading && candles.length === 0) {
    return <ChartSkeleton height={isFullscreen ? 640 : 440} />;
  }

  const activeToolHint =
    drawTool === 'hline'
      ? 'Cliquez sur le graphique pour tracer un support / résistance'
      : drawTool === 'trendline'
        ? pendingTrendStart
          ? 'Cliquez le point B pour finaliser la ligne de tendance (Esc pour annuler)'
          : 'Cliquez le point A pour démarrer la ligne de tendance'
        : drawTool === 'measure'
          ? measureStart
            ? 'Cliquez le point final pour verrouiller la mesure'
            : 'Cliquez le point de départ pour mesurer Δ$ / Δ%'
          : null;

  const chartContent = (
    <div
      className={
        isFullscreen
          ? `fixed inset-0 w-screen h-screen z-[110] ${
              isDark ? 'bg-[#070B14] text-slate-100' : 'bg-slate-50 text-slate-900'
            } select-none flex flex-col overflow-hidden`
          : 'workstation-panel rounded-xl p-4 select-none flex flex-col'
      }
    >
      {/* Header Toolbar */}
      <div
        className={`flex flex-wrap items-center justify-between gap-3 border-b border-subtle ${
          isFullscreen
            ? `px-4 py-2.5 shrink-0 ${isDark ? 'bg-[#0B1120]' : 'bg-white/95'}`
            : 'pb-3'
        }`}
      >
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            <LivePulseDot color={currentQuote ? (isUpSession ? 'emerald' : 'rose') : 'cyan'} active={Boolean(currentQuote)} size="sm" />
            <AssetLogo symbol={symbol} size="md" />
            <div className="flex items-baseline gap-2 min-w-0">
              <h2 className="text-base font-bold text-white tracking-tight truncate">
                {getAssetDisplay(symbol).realName}
              </h2>
              <span className="text-xs font-mono font-semibold text-sky-300 shrink-0">
                {getAssetDisplay(symbol).displaySymbol}
              </span>
            </div>
            <span className="text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/25">
              {TIMEFRAMES.find((t) => t.id === resolution)?.label}
            </span>
            {isFullscreen && rsi14 != null && (
              <span
                className={`text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded border ${
                  rsi14 >= 70
                    ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                    : rsi14 <= 30
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                      : 'bg-violet-500/15 text-violet-300 border-violet-500/30'
                }`}
              >
                RSI {rsi14.toFixed(1)}
              </span>
            )}
          </div>

          <div className="flex items-baseline gap-2 font-mono tabular-nums">
            <span
              className={`text-lg sm:text-xl font-bold transition-colors duration-200 ${
                tickAnim ? (isUpSession ? 'text-emerald-300' : 'text-rose-300') : 'text-white'
              }`}
            >
              {pricePrefix}
              {fmtDisplayPrice(currentDisplayPrice)}
            </span>
            <span
              className={`text-[11px] font-semibold px-1.5 py-0.5 rounded flex items-center gap-1 ${
                isUpSession
                  ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                  : 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
              }`}
            >
              {isUpSession ? (
                <TrendingUp className="w-3 h-3" />
              ) : (
                <TrendingDown className="w-3 h-3" />
              )}
              {priceChange >= 0 ? '+' : ''}
              {priceChange.toFixed(isFx ? (isJpyFx ? 3 : 4) : 2)} ({priceChangePct >= 0 ? '+' : ''}
              {priceChangePct.toFixed(2)}%)
            </span>
          </div>
        </div>

        {/* Timeframes & Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-0.5 bg-[#070B14] p-1 rounded-lg border border-subtle">
            {TIMEFRAMES.map((tf) => (
              <button
                key={tf.id}
                onClick={() => {
                  setResolution(tf.id);
                  setPanOffset(0);
                }}
                className={`px-2 py-1 text-[11px] font-semibold font-mono rounded-md transition ${
                  resolution === tf.id
                    ? 'bg-sky-500/20 text-sky-300 border border-sky-500/30'
                    : 'text-slate-400 hover:text-white hover:bg-[#142035] border border-transparent'
                }`}
              >
                {tf.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <div className="flex bg-[#070B14] p-0.5 rounded-lg border border-subtle">
              <button
                onClick={() => setChartMode('candles')}
                className={`p-1.5 rounded-md transition ${
                  chartMode === 'candles'
                    ? 'bg-[#192841] text-sky-300'
                    : 'text-slate-400 hover:text-white'
                }`}
                title="Chandeliers Japonais"
              >
                <BarChart2 className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => setChartMode('line')}
                className={`p-1.5 rounded-md transition ${
                  chartMode === 'line'
                    ? 'bg-[#192841] text-sky-300'
                    : 'text-slate-400 hover:text-white'
                }`}
                title="Courbe Aire"
              >
                <LineChart className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              onClick={() => setShowSma((s) => !s)}
              className={`px-2 py-1 text-[11px] font-mono font-semibold rounded-lg border transition ${
                showSma
                  ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                  : 'bg-[#070B14] border-subtle text-slate-500 hover:text-slate-300'
              }`}
              title="Moyenne Mobile SMA 20"
            >
              SMA20
            </button>

            {isFullscreen && (
              <>
                <button
                  onClick={() => setShowEma((s) => !s)}
                  className={`px-2 py-1 text-[11px] font-mono font-semibold rounded-lg border transition ${
                    showEma
                      ? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                      : 'bg-[#070B14] border-subtle text-slate-500 hover:text-slate-300'
                  }`}
                  title="Moyenne Mobile Exponentielle EMA 12"
                >
                  EMA12
                </button>
                <button
                  onClick={() => setShowBb((s) => !s)}
                  className={`px-2 py-1 text-[11px] font-mono font-semibold rounded-lg border transition ${
                    showBb
                      ? 'bg-violet-500/15 text-violet-300 border-violet-500/30'
                      : 'bg-[#070B14] border-subtle text-slate-500 hover:text-slate-300'
                  }`}
                  title="Bandes de Bollinger (20, 2)"
                >
                  BB20
                </button>
              </>
            )}

            <button
              onClick={() => setShowVolume((v) => !v)}
              className={`p-1.5 rounded-lg border transition ${
                showVolume
                  ? 'bg-[#192841] text-slate-200 border-strong'
                  : 'bg-[#070B14] text-slate-500 border-subtle'
              }`}
              title="Volumes"
            >
              <Volume2 className="w-3.5 h-3.5" />
            </button>

            <div className="flex items-center bg-[#070B14] rounded-lg border border-subtle p-0.5">
              <button
                onClick={() => handleZoom(-5)}
                className="p-1 text-slate-400 hover:text-white transition"
                title="Zoom +"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => handleZoom(5)}
                className="p-1 text-slate-400 hover:text-white transition"
                title="Zoom -"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => {
                  setPanOffset(0);
                  setVisibleCount(48);
                }}
                className="p-1 text-slate-400 hover:text-white transition"
                title="Réinitialiser"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>

            {isFullscreen && (
              <button
                onClick={() => setShowOrderDock((v) => !v)}
                className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 transition ${
                  showOrderDock
                    ? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                    : 'bg-[#070B14] text-slate-400 border-subtle hover:text-white'
                }`}
                title="Afficher / Masquer le ticket d'ordre"
              >
                <PanelRight className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Trading Dock</span>
              </button>
            )}

            {!symbol.includes(':') && !isFx && !MULTI_ASSET_NON_EQUITY_SET.has(symbol.trim().toUpperCase()) && (
              <a
                href={`/app/fundamentals?symbol=${encodeURIComponent(symbol)}`}
                className="px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 transition bg-emerald-500/10 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/20"
                title="Consulter l'analyse fondamentale (bilans, ratios, 10-K)"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Fondamentaux</span>
              </a>
            )}

            <button
              onClick={() => setIsFullscreen((v) => !v)}
              className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 transition ${
                isFullscreen
                  ? 'bg-rose-500/15 text-rose-300 border-rose-500/30 hover:bg-rose-500/25'
                  : 'bg-sky-500/15 text-sky-300 border-sky-500/30 hover:bg-sky-500/25'
              }`}
              title={isFullscreen ? 'Quitter le plein écran (Esc)' : 'Ouvrir le graphique en plein écran'}
            >
              {isFullscreen ? (
                <>
                  <Minimize2 className="w-3.5 h-3.5" />
                  <span>Quitter (Esc)</span>
                </>
              ) : (
                <>
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Plein écran</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Main Content Area (Fullscreen adds Left Drawing Bar + Right Order Dock) */}
      <div className={isFullscreen ? 'flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden' : 'flex flex-col'}>
        {isFullscreen && (
          <aside className="w-full lg:w-12 shrink-0 bg-[#0B1120] border-b lg:border-b-0 lg:border-r border-subtle flex lg:flex-col items-center justify-between lg:justify-start gap-1.5 p-2">
            <div className="flex lg:flex-col items-center gap-1.5">
              <button
                onClick={() => {
                  setDrawTool('cursor');
                  setPendingTrendStart(null);
                  setMeasureStart(null);
                }}
                className={`p-2 rounded-lg border transition ${
                  drawTool === 'cursor'
                    ? 'bg-sky-500/20 text-sky-300 border-sky-500/40'
                    : 'bg-[#070B14] text-slate-400 border-subtle hover:text-white'
                }`}
                title="Curseur / Pan"
              >
                <MousePointer2 className="w-4 h-4" />
              </button>

              <button
                onClick={() => {
                  setDrawTool('hline');
                  setPendingTrendStart(null);
                  setMeasureStart(null);
                }}
                className={`p-2 rounded-lg border transition ${
                  drawTool === 'hline'
                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                    : 'bg-[#070B14] text-slate-400 border-subtle hover:text-white'
                }`}
                title="Ligne horizontale (Support / Résistance)"
              >
                <Minus className="w-4 h-4" />
              </button>

              <button
                onClick={() => {
                  setDrawTool('trendline');
                  setPendingTrendStart(null);
                  setMeasureStart(null);
                }}
                className={`p-2 rounded-lg border transition ${
                  drawTool === 'trendline'
                    ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                    : 'bg-[#070B14] text-slate-400 border-subtle hover:text-white'
                }`}
                title="Ligne de tendance (2 points)"
              >
                <PenLine className="w-4 h-4" />
              </button>

              <button
                onClick={() => {
                  setDrawTool('measure');
                  setPendingTrendStart(null);
                  setMeasureStart(null);
                }}
                className={`p-2 rounded-lg border transition ${
                  drawTool === 'measure'
                    ? 'bg-violet-500/20 text-violet-300 border-violet-500/40'
                    : 'bg-[#070B14] text-slate-400 border-subtle hover:text-white'
                }`}
                title="Mesure de prix & pourcentage"
              >
                <Ruler className="w-4 h-4" />
              </button>
            </div>

            <div className="lg:mt-auto flex lg:flex-col items-center gap-1.5">
              {drawingsCount > 0 && (
                <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30">
                  {drawingsCount}
                </span>
              )}
              <button
                onClick={clearAllDrawings}
                disabled={drawingsCount === 0 && !pendingTrendStart && !measureStart}
                className="p-2 rounded-lg border border-subtle bg-[#070B14] text-slate-400 hover:text-rose-400 hover:border-rose-500/30 transition disabled:opacity-35"
                title="Effacer tous les tracés de cet actif"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </aside>
        )}

        <div className={isFullscreen ? 'flex-1 min-w-0 min-h-0 flex flex-col p-3' : 'flex flex-col'}>
          {/* OHLC Telemetry Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums py-2 text-slate-400 border-b border-subtle">
            <div className="flex flex-wrap items-center gap-3">
              {activeCandle ? (
                <>
                  <span className="text-slate-300 font-medium flex items-center gap-1.5">
                    <Clock className="w-3 h-3 text-sky-400" />
                    {new Date(activeCandle.ts).toLocaleDateString('fr-FR', {
                      day: '2-digit',
                      month: 'short',
                    })}{' '}
                    {new Date(activeCandle.ts).toLocaleTimeString('fr-FR', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                  <span>
                    O{' '}
                    <strong className={isUpSession ? 'text-emerald-400' : 'text-rose-400'}>
                      {pricePrefix}{fmtDisplayPrice(activeCandle.open)}
                    </strong>
                  </span>
                  <span>
                    H{' '}
                    <strong className={isUpSession ? 'text-emerald-400' : 'text-rose-400'}>
                      {pricePrefix}{fmtDisplayPrice(activeCandle.high)}
                    </strong>
                  </span>
                  <span>
                    L{' '}
                    <strong className={isUpSession ? 'text-emerald-400' : 'text-rose-400'}>
                      {pricePrefix}{fmtDisplayPrice(activeCandle.low)}
                    </strong>
                  </span>
                  <span>
                    C{' '}
                    <strong className={isUpSession ? 'text-emerald-400' : 'text-rose-400'}>
                      {pricePrefix}{fmtDisplayPrice(activeCandle.close)}
                    </strong>
                  </span>
                  {showVolume && (
                    <span>
                      VOL <strong className="text-slate-200">{activeCandle.volume.toLocaleString()}</strong>
                    </span>
                  )}
                </>
              ) : (
                <span>En attente de données OHLC…</span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-500">
              {activeToolHint && (
                <span className="px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30 font-semibold">
                  {activeToolHint}
                </span>
              )}
              {isFullscreen &&
                symbolLevels.map((lvl) => (
                  <span
                    key={lvl.id}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-300 border border-amber-500/30"
                  >
                    {pricePrefix}{fmtAxisPrice(lvl.price)}
                    <button
                      type="button"
                      onClick={() => removePriceLevel(lvl.id)}
                      className="hover:text-white"
                      title="Supprimer ce niveau"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  </span>
                ))}
              {isFullscreen &&
                symbolTrendLines.map((tl, idx) => (
                  <span
                    key={tl.id}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-cyan-500/10 text-cyan-300 border border-cyan-500/30"
                  >
                    T{idx + 1}
                    <button
                      type="button"
                      onClick={() => removeTrendLine(tl.id)}
                      className="hover:text-white"
                      title="Supprimer cette ligne"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  </span>
                ))}
              {currentPosition && currentPosition.quantity > 0 && (
                <>
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-300 border border-sky-500/30 text-[10px] font-mono">
                    PRU: {pricePrefix}{fmtAxisPrice(currentPosition.avgPrice)}
                  </span>
                  {currentPosition.stopLoss != null && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-300 border border-rose-500/30 text-[10px] font-mono">
                      SL: {pricePrefix}{fmtAxisPrice(currentPosition.stopLoss)}
                    </span>
                  )}
                  {currentPosition.takeProfit != null && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[10px] font-mono">
                      TP: {pricePrefix}{fmtAxisPrice(currentPosition.takeProfit)}
                    </span>
                  )}
                </>
              )}
              <span className={`flex items-center gap-1.5 font-semibold ${
                !isCryptoAssetSymbol(symbol) &&
                !isForexPairSymbol(symbol) &&
                (currentQuote?.source === 'MARKET_CLOSE' || (lastCandleMs > 0 && Date.now() - lastCandleMs > 25 * 60_000))
                  ? 'text-amber-300'
                  : 'text-emerald-400'
              }`}>
                <span className={`w-1.5 h-1.5 rounded-full ${
                  !isCryptoAssetSymbol(symbol) &&
                  !isForexPairSymbol(symbol) &&
                  (currentQuote?.source === 'MARKET_CLOSE' || (lastCandleMs > 0 && Date.now() - lastCandleMs > 25 * 60_000))
                    ? 'bg-amber-400'
                    : 'bg-emerald-400 animate-pulse'
                }`} />
                {!isCryptoAssetSymbol(symbol) &&
                !isForexPairSymbol(symbol) &&
                (currentQuote?.source === 'MARKET_CLOSE' || (lastCandleMs > 0 && Date.now() - lastCandleMs > 25 * 60_000))
                  ? 'CLÔTURE SÉANCE'
                  : liveSourceTag}
              </span>
              <span>·</span>
              <span>{visibleCandles.length} bars</span>
            </div>
          </div>

          {/* SVG Chart Plot (1:1 pixel ratio via ResizeObserver) */}
          <div
            ref={plotContainerRef}
            className={`relative w-full rounded-lg border border-subtle mt-2.5 overflow-hidden transition-colors ${
              isDark ? 'bg-[#070B14]/75' : 'bg-slate-50/90'
            } ${
              isFullscreen ? 'flex-1 min-h-[340px]' : 'h-[336px]'
            } ${drawTool === 'cursor' ? 'cursor-crosshair' : 'cursor-cell'}`}
            onWheel={handleWheel}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onMouseLeave={handleMouseLeave}
          >
        <svg
          ref={svgRef}
          width={canvasWidth}
          height={chartHeight + timeAxisHeight}
          viewBox={`0 0 ${canvasWidth} ${chartHeight + timeAxisHeight}`}
          className="w-full h-full select-none block"
        >
          {/* Vertical right axis separator */}
          <line
            x1={plotW}
            y1={0}
            x2={plotW}
            y2={chartHeight}
            stroke="rgba(148,163,184,0.12)"
            strokeWidth="1"
          />

          {/* Horizontal Grid Lines & Price Labels */}
          {gridPrices.map((p, idx) => {
            const y = priceToY(p);
            return (
              <g key={idx}>
                <line
                  x1="0"
                  y1={y}
                  x2={plotW}
                  y2={y}
                  stroke="rgba(148,163,184,0.08)"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                />
                <text
                  x={plotW + 8}
                  y={y + 3.5}
                  fill="#64748b"
                  fontSize="10"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {pricePrefix}{fmtAxisPrice(p)}
                </text>
              </g>
            );
          })}

          {/* Volume Histogram */}
          {showVolume &&
            visibleCandles.map((c, i) => {
              const slotW = plotW / Math.max(visibleCandles.length, 1);
              const xCenter = (i + 0.5) * slotW;
              const barW = Math.max(1.5, slotW * 0.68);
              const volHeight = (c.volume / maxVol) * 44;
              const isGreen = c.close >= c.open;

              return (
                <rect
                  key={`vol-${i}`}
                  x={xCenter - barW / 2}
                  y={chartHeight - volHeight}
                  width={barW}
                  height={volHeight}
                  fill={isGreen ? '#22C55E' : '#EF4444'}
                  opacity={hoverIndex === i ? 0.6 : 0.22}
                  className="transition-opacity duration-150"
                />
              );
            })}

          {/* Candlesticks or Line Mode */}
          {chartMode === 'candles'
            ? visibleCandles.map((c, i) => {
                const slotW = plotW / Math.max(visibleCandles.length, 1);
                const xCenter = (i + 0.5) * slotW;
                const candleWidth = Math.max(2, Math.min(14, slotW * 0.7));

                const yHigh = priceToY(c.high);
                const yLow = priceToY(c.low);
                const yOpen = priceToY(c.open);
                const yClose = priceToY(c.close);

                const topY = Math.min(yOpen, yClose);
                const bodyH = Math.max(1.5, Math.abs(yClose - yOpen));
                const isGreen = c.close >= c.open;
                const candleColor = isGreen ? '#22C55E' : '#EF4444';
                const isHovered = hoverIndex === i;

                return (
                  <g
                    key={`candle-${i}`}
                    style={
                      isHovered
                        ? { filter: `drop-shadow(0 0 8px ${candleColor}88)` }
                        : undefined
                    }
                  >
                    {isHovered && (
                      <rect
                        x={xCenter - slotW / 2}
                        y={0}
                        width={slotW}
                        height={chartHeight}
                        fill="rgba(56, 189, 248, 0.06)"
                      />
                    )}
                    <line
                      x1={xCenter}
                      y1={yHigh}
                      x2={xCenter}
                      y2={yLow}
                      stroke={candleColor}
                      strokeWidth={isHovered ? 1.9 : 1.15}
                    />
                    <rect
                      x={xCenter - candleWidth / 2}
                      y={topY}
                      width={candleWidth}
                      height={bodyH}
                      fill={candleColor}
                      stroke={candleColor}
                      strokeWidth={isHovered ? 1.4 : 0.4}
                      rx={1}
                    />
                  </g>
                );
              })
            : (() => {
                if (visibleCandles.length === 0) return null;
                const slotW = plotW / visibleCandles.length;
                const pts = visibleCandles
                  .map((c, i) => {
                    const x = (i + 0.5) * slotW;
                    const y = priceToY(c.close);
                    return `${x.toFixed(1)},${y.toFixed(1)}`;
                  })
                  .join(' ');

                const firstX = 0.5 * slotW;
                const lastX = (visibleCandles.length - 0.5) * slotW;
                const areaPath = `M ${firstX},${chartHeight} L ${pts.replace(/ /g, ' L ')} L ${lastX},${chartHeight} Z`;

                const lastCandle = visibleCandles[visibleCandles.length - 1];
                const lastY = priceToY(lastCandle.close);
                const isLineUp = lastCandle.close >= visibleCandles[0].close;
                const lineColor = isLineUp ? '#22C55E' : '#EF4444';

                return (
                  <g>
                    <defs>
                      <linearGradient id="tvLineAreaGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={lineColor} stopOpacity="0.24" />
                        <stop offset="100%" stopColor={lineColor} stopOpacity="0.0" />
                      </linearGradient>
                    </defs>
                    <path d={areaPath} fill="url(#tvLineAreaGrad)" />
                    <polyline
                      points={pts}
                      fill="none"
                      stroke={lineColor}
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      pathLength={100}
                      className="animate-draw-line"
                      style={{ filter: `drop-shadow(0 0 6px ${lineColor}55)` }}
                    />
                    <circle cx={lastX} cy={lastY} r="8" fill={lineColor} opacity={0.18} />
                    <circle cx={lastX} cy={lastY} r="3.8" fill={lineColor} stroke="#070B14" strokeWidth="1.5" />
                  </g>
                );
              })()}

          {/* SMA 20 Overlay */}
          {showSma &&
            (() => {
              const slotW = plotW / Math.max(visibleCandles.length, 1);
              const smaPts: string[] = [];
              visibleCandles.forEach((_, i) => {
                const sma = smaValues[i];
                if (sma !== null && sma !== undefined) {
                  const x = (i + 0.5) * slotW;
                  const y = priceToY(sma);
                  smaPts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
                }
              });

              if (smaPts.length < 2) return null;
              return (
                <polyline
                  points={smaPts.join(' ')}
                  fill="none"
                  stroke="#F59E0B"
                  strokeWidth="1.5"
                  strokeDasharray="4 2"
                  opacity={0.85}
                />
              );
            })()}

          {/* Bollinger Bands (20, 2) Overlay */}
          {showBb &&
            (() => {
              const slotW = plotW / Math.max(visibleCandles.length, 1);
              const upperPts: { x: number; y: number }[] = [];
              const lowerPts: { x: number; y: number }[] = [];
              visibleCandles.forEach((_, i) => {
                const pt = bbValues[i];
                if (pt && pt.upper !== null && pt.lower !== null) {
                  const x = (i + 0.5) * slotW;
                  upperPts.push({ x, y: priceToY(pt.upper) });
                  lowerPts.push({ x, y: priceToY(pt.lower) });
                }
              });

              if (upperPts.length < 2) return null;
              const upperStr = upperPts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
              const lowerStr = lowerPts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
              const bandPolygon = [
                ...upperPts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`),
                ...[...lowerPts].reverse().map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`),
              ].join(' ');

              return (
                <g className="pointer-events-none">
                  <polygon points={bandPolygon} fill="rgba(139, 92, 246, 0.08)" />
                  <polyline
                    points={upperStr}
                    fill="none"
                    stroke="#A78BFA"
                    strokeWidth="1.2"
                    strokeDasharray="3 3"
                    opacity={0.75}
                  />
                  <polyline
                    points={lowerStr}
                    fill="none"
                    stroke="#A78BFA"
                    strokeWidth="1.2"
                    strokeDasharray="3 3"
                    opacity={0.75}
                  />
                </g>
              );
            })()}

          {/* EMA 12 Overlay */}
          {showEma &&
            (() => {
              const slotW = plotW / Math.max(visibleCandles.length, 1);
              const emaPts: string[] = [];
              visibleCandles.forEach((_, i) => {
                const ema = emaValues[i];
                if (ema !== null && ema !== undefined) {
                  const x = (i + 0.5) * slotW;
                  const y = priceToY(ema);
                  emaPts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
                }
              });

              if (emaPts.length < 2) return null;
              return (
                <polyline
                  points={emaPts.join(' ')}
                  fill="none"
                  stroke="#38BDF8"
                  strokeWidth="1.6"
                  opacity={0.9}
                />
              );
            })()}

          {/* User Horizontal Price Levels (Support / Resistance) */}
          {symbolLevels.map((lvl) => {
            const y = priceToY(lvl.price);
            if (y < 0 || y > chartHeight) return null;
            return (
              <g key={lvl.id}>
                <line
                  x1="0"
                  y1={y}
                  x2={plotW}
                  y2={y}
                  stroke="#F59E0B"
                  strokeWidth="1.25"
                  strokeDasharray="5 3"
                  opacity={0.9}
                />
                <rect
                  x={plotW + 4}
                  y={y - 9}
                  width={priceAxisWidth - 8}
                  height="18"
                  rx="4"
                  fill="#F59E0B"
                />
                <text
                  x={plotW + 8}
                  y={y + 3.5}
                  fill="#070B14"
                  fontSize="10"
                  fontWeight="700"
                  fontFamily="JetBrains Mono, monospace"
                >
                  ${fmtAxisPrice(lvl.price)}
                </text>
              </g>
            );
          })}

          {/* Position PRU, Stop-Loss and Take-Profit Lines */}
          {currentPosition && currentPosition.quantity > 0 && (() => {
            const elements = [];

            // 1. Position Entry (PRU) Line
            const yPru = priceToY(currentPosition.avgPrice);
            if (yPru >= 0 && yPru <= chartHeight) {
              elements.push(
                <g key="pos-pru-line" className="pointer-events-none">
                  <line
                    x1="0"
                    y1={yPru}
                    x2={plotW}
                    y2={yPru}
                    stroke="#38BDF8"
                    strokeWidth="1.25"
                    strokeDasharray="4 4"
                    opacity={0.85}
                  />
                  <text
                    x="8"
                    y={yPru - 4}
                    fill="#38BDF8"
                    fontSize="9"
                    fontWeight="700"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    PRU ENTRY
                  </text>
                  <rect
                    x={plotW + 4}
                    y={yPru - 9}
                    width={priceAxisWidth - 8}
                    height="18"
                    rx="4"
                    fill="#0284C7"
                  />
                  <text
                    x={plotW + 8}
                    y={yPru + 3.5}
                    fill="#FFFFFF"
                    fontSize="10"
                    fontWeight="700"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {pricePrefix}{fmtAxisPrice(currentPosition.avgPrice)}
                  </text>
                </g>
              );
            }

            // 2. Stop-Loss Line
            if (currentPosition.stopLoss != null) {
              const ySl = priceToY(currentPosition.stopLoss);
              if (ySl >= 0 && ySl <= chartHeight) {
                elements.push(
                  <g key="pos-sl-line" className="pointer-events-none">
                    <line
                      x1="0"
                      y1={ySl}
                      x2={plotW}
                      y2={ySl}
                      stroke="#EF4444"
                      strokeWidth="1.5"
                      strokeDasharray="5 3"
                      opacity={0.95}
                    />
                    <text
                      x="8"
                      y={ySl - 4}
                      fill="#EF4444"
                      fontSize="9"
                      fontWeight="700"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      STOP-LOSS
                    </text>
                    <rect
                      x={plotW + 4}
                      y={ySl - 9}
                      width={priceAxisWidth - 8}
                      height="18"
                      rx="4"
                      fill="#EF4444"
                    />
                    <text
                      x={plotW + 8}
                      y={ySl + 3.5}
                      fill="#FFFFFF"
                      fontSize="10"
                      fontWeight="700"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      SL {pricePrefix}{fmtAxisPrice(currentPosition.stopLoss)}
                    </text>
                  </g>
                );
              }
            }

            // 3. Take-Profit Line
            if (currentPosition.takeProfit != null) {
              const yTp = priceToY(currentPosition.takeProfit);
              if (yTp >= 0 && yTp <= chartHeight) {
                elements.push(
                  <g key="pos-tp-line" className="pointer-events-none">
                    <line
                      x1="0"
                      y1={yTp}
                      x2={plotW}
                      y2={yTp}
                      stroke="#10B981"
                      strokeWidth="1.5"
                      strokeDasharray="5 3"
                      opacity={0.95}
                    />
                    <text
                      x="8"
                      y={yTp - 4}
                      fill="#10B981"
                      fontSize="9"
                      fontWeight="700"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      TAKE-PROFIT
                    </text>
                    <rect
                      x={plotW + 4}
                      y={yTp - 9}
                      width={priceAxisWidth - 8}
                      height="18"
                      rx="4"
                      fill="#10B981"
                    />
                    <text
                      x={plotW + 8}
                      y={yTp + 3.5}
                      fill="#070B14"
                      fontSize="10"
                      fontWeight="700"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      TP {pricePrefix}{fmtAxisPrice(currentPosition.takeProfit)}
                    </text>
                  </g>
                );
              }
            }

            return elements;
          })()}

          {/* Horizontal Line Placement Preview */}
          {drawTool === 'hline' && hoverY !== null && hoverY >= 0 && hoverY <= chartHeight && (
            <g className="pointer-events-none">
              <line
                x1="0"
                y1={hoverY}
                x2={plotW}
                y2={hoverY}
                stroke="#FBBF24"
                strokeWidth="1"
                strokeDasharray="2 3"
                opacity={0.7}
              />
            </g>
          )}

          {/* User Trendlines + Live Preview */}
          {(() => {
            const slotW = plotW / Math.max(visibleCandles.length, 1);
            const allLines: { id: string; p1: ChartAnchor; p2: ChartAnchor; preview?: boolean }[] = [
              ...symbolTrendLines,
              ...(drawTool === 'trendline' && pendingTrendStart && hoverAnchor
                ? [{ id: 'preview-tl', p1: pendingTrendStart, p2: hoverAnchor, preview: true }]
                : []),
            ];

            return allLines.map((tl) => {
              const x1 = resolveTimeToX(tl.p1.time, candles, startIndex, slotW, currentIntervalSec);
              const x2 = resolveTimeToX(tl.p2.time, candles, startIndex, slotW, currentIntervalSec);
              if (x1 === null || x2 === null) return null;
              const y1 = priceToY(tl.p1.price);
              const y2 = priceToY(tl.p2.price);

              return (
                <g key={tl.id} className="pointer-events-none">
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke="#22D3EE"
                    strokeWidth={tl.preview ? '1.4' : '1.9'}
                    strokeDasharray={tl.preview ? '4 3' : undefined}
                    opacity={tl.preview ? 0.8 : 0.95}
                  />
                  <circle cx={x1} cy={y1} r="3.5" fill="#070B14" stroke="#22D3EE" strokeWidth="1.5" />
                  <circle cx={x2} cy={y2} r="3.5" fill="#070B14" stroke="#22D3EE" strokeWidth="1.5" />
                </g>
              );
            });
          })()}

          {/* Price Measurement Range Overlay */}
          {activeMeasure &&
            (() => {
              const slotW = plotW / Math.max(visibleCandles.length, 1);
              const x1 = resolveTimeToX(activeMeasure.p1.time, candles, startIndex, slotW, currentIntervalSec);
              const x2 = resolveTimeToX(activeMeasure.p2.time, candles, startIndex, slotW, currentIntervalSec);
              if (x1 === null || x2 === null) return null;
              const y1 = priceToY(activeMeasure.p1.price);
              const y2 = priceToY(activeMeasure.p2.price);

              const minX = Math.min(x1, x2);
              const width = Math.max(2, Math.abs(x2 - x1));
              const minY = Math.min(y1, y2);
              const height = Math.max(2, Math.abs(y2 - y1));

              const diffPrice = activeMeasure.p2.price - activeMeasure.p1.price;
              const diffPct =
                activeMeasure.p1.price !== 0 ? (diffPrice / activeMeasure.p1.price) * 100 : 0;
              const isGain = diffPrice >= 0;
              const barsCount = Math.max(
                1,
                Math.round(Math.abs(activeMeasure.p2.time - activeMeasure.p1.time) / Math.max(1000, currentIntervalSec * 1000))
              );
              const labelText = `${isGain ? '+' : ''}${pricePrefix}${diffPrice.toFixed(isFx ? (isJpyFx ? 3 : 4) : 2)} (${
                isGain ? '+' : ''
              }${diffPct.toFixed(2)}%) · ${barsCount} bars`;
              const boxCenterX = Math.min(plotW - 115, Math.max(115, minX + width / 2));
              const boxLabelY = Math.max(28, minY - 10);

              return (
                <g className="pointer-events-none">
                  <rect
                    x={minX}
                    y={minY}
                    width={width}
                    height={height}
                    fill={isGain ? 'rgba(34,197,94,0.14)' : 'rgba(239,68,68,0.14)'}
                    stroke={isGain ? 'rgba(34,197,94,0.75)' : 'rgba(239,68,68,0.75)'}
                    strokeWidth="1.2"
                    strokeDasharray="4 2"
                  />
                  <g transform={`translate(${boxCenterX - 105}, ${boxLabelY - 12})`}>
                    <rect
                      x="0"
                      y="0"
                      width="210"
                      height="22"
                      rx="5"
                      fill="#0B1120"
                      stroke={isGain ? '#22C55E' : '#EF4444'}
                      strokeWidth="1"
                    />
                    <text
                      x="105"
                      y="14.5"
                      textAnchor="middle"
                      fill={isGain ? '#4ADE80' : '#FB7185'}
                      fontSize="10"
                      fontWeight="700"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {labelText}
                    </text>
                  </g>
                </g>
              );
            })()}

          {/* Live Price Tag */}
          {currentDisplayPrice > 0 &&
            (() => {
              const yCurrent = Math.max(12, Math.min(chartHeight - 12, priceToY(currentDisplayPrice)));
              const accent = isUpSession ? '#22C55E' : '#EF4444';

              return (
                <g>
                  <line
                    x1="0"
                    y1={yCurrent}
                    x2={plotW}
                    y2={yCurrent}
                    stroke={accent}
                    strokeWidth="1"
                    strokeDasharray="3 3"
                    opacity={0.75}
                  />
                  <rect
                    x={plotW + 4}
                    y={yCurrent - 10}
                    width={priceAxisWidth - 8}
                    height="20"
                    rx="5"
                    fill={accent}
                    style={{ filter: `drop-shadow(0 2px 6px ${accent}55)` }}
                  />
                  <text
                    x={plotW + 8}
                    y={yCurrent + 3.5}
                    fill="#070B14"
                    fontSize="10"
                    fontWeight="700"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {pricePrefix}{fmtAxisPrice(currentDisplayPrice)}
                  </text>
                </g>
              );
            })()}

          {/* Crosshair & Hover Candle HUD */}
          {hoverIndex !== null &&
            visibleCandles[hoverIndex] &&
            (() => {
              const hovered = visibleCandles[hoverIndex];
              const slotW = plotW / visibleCandles.length;
              const xHover = (hoverIndex + 0.5) * slotW;
              const yHover = priceToY(hovered.close);
              const isUpHover = hovered.close >= hovered.open;

              return (
                <g className="pointer-events-none">
                  <line
                    x1={xHover}
                    y1="0"
                    x2={xHover}
                    y2={chartHeight}
                    stroke="rgba(56,189,248,0.4)"
                    strokeWidth="1"
                    strokeDasharray="3 3"
                  />
                  <line
                    x1="0"
                    y1={yHover}
                    x2={plotW}
                    y2={yHover}
                    stroke="rgba(56,189,248,0.4)"
                    strokeWidth="1"
                    strokeDasharray="3 3"
                  />
                  <circle cx={xHover} cy={yHover} r="7" fill="rgba(56,189,248,0.18)" />
                  <circle
                    cx={xHover}
                    cy={yHover}
                    r="3.5"
                    fill={isDark ? '#070B14' : '#FFFFFF'}
                    stroke="#38BDF8"
                    strokeWidth="2"
                  />
                  <g transform="translate(10, 10)">
                    <rect
                      x="0"
                      y="0"
                      width="336"
                      height="24"
                      rx="6"
                      fill={isDark ? 'rgba(7, 11, 20, 0.88)' : 'rgba(255, 255, 255, 0.94)'}
                      stroke={isUpHover ? 'rgba(34,197,94,0.45)' : 'rgba(239,68,68,0.45)'}
                    />
                    <text
                      x="10"
                      y="15.5"
                      fill={isDark ? '#CBD5E1' : '#334155'}
                      fontSize="10"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      O {fmtAxisPrice(hovered.open)} · H {fmtAxisPrice(hovered.high)} · L{' '}
                      {fmtAxisPrice(hovered.low)} · C{' '}
                      <tspan fill={isUpHover ? (isDark ? '#4ADE80' : '#059669') : (isDark ? '#FB7185' : '#E11D48')} fontWeight="700">
                        {fmtAxisPrice(hovered.close)}
                      </tspan>
                    </text>
                  </g>
                </g>
              );
            })()}

          {/* Live Cursor Price Readout on Right Axis (Fullscreen / Drawing Modes) */}
          {hoverY !== null &&
            hoverY >= 0 &&
            hoverY <= chartHeight &&
            (isFullscreen || drawTool !== 'cursor') && (
              <g className="pointer-events-none">
                <line
                  x1="0"
                  y1={hoverY}
                  x2={plotW}
                  y2={hoverY}
                  stroke="rgba(148,163,184,0.28)"
                  strokeWidth="1"
                  strokeDasharray="2 3"
                />
                <rect
                  x={plotW + 4}
                  y={Math.max(2, Math.min(chartHeight - 18, hoverY - 9))}
                  width={priceAxisWidth - 8}
                  height="18"
                  rx="4"
                  fill="#1E293B"
                  stroke="#38BDF8"
                  strokeWidth="0.75"
                />
                <text
                  x={plotW + 8}
                  y={Math.max(14, Math.min(chartHeight - 5, hoverY + 3.5))}
                  fill="#E2E8F0"
                  fontSize="10"
                  fontWeight="600"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {pricePrefix}{fmtAxisPrice(yToPrice(hoverY))}
                </text>
              </g>
            )}

          {/* Time Axis Bar */}
          <line
            x1="0"
            y1={chartHeight}
            x2={canvasWidth}
            y2={chartHeight}
            stroke="rgba(148,163,184,0.12)"
            strokeWidth="1"
          />
          {visibleCandles.map((c, i) => {
            const labelBudget = Math.max(3, Math.floor(plotW / 120));
            const step = Math.max(1, Math.floor(visibleCandles.length / labelBudget));
            const slotW = plotW / visibleCandles.length;
            const rightmostX = Math.min(
              plotW - 28,
              Math.max(28, (visibleCandles.length - 0.5) * slotW)
            );
            const x = (i + 0.5) * slotW;
            const clampedX = Math.min(plotW - 28, Math.max(28, x));
            const isRightmost = i === visibleCandles.length - 1;

            if (i % step !== 0 && !isRightmost) return null;
            // Éviter la superposition entre l'avant-dernier horodatage et le tick temps réel le plus à droite
            if (!isRightmost && Math.abs(rightmostX - clampedX) < 82) return null;

            const d = new Date(c.ts);
            const isToday = d.toDateString() === new Date().toDateString();
            const isSessionStale = lastCandleMs > 0 && Date.now() - lastCandleMs > 25 * 60_000;
            const shortDate = d.toLocaleDateString('fr-FR', {
              day: '2-digit',
              month: 'short',
            });
            const shortTime = d.toLocaleTimeString('fr-FR', {
              hour: '2-digit',
              minute: '2-digit',
            });

            let label: string;
            if (isRightmost) {
              label = !isToday || isSessionStale ? `${shortDate} ${shortTime}` : shortTime;
            } else if (resolution === 'D') {
              label = shortDate;
            } else if (isToday && !isSessionStale) {
              label = shortTime;
            } else {
              label = `${shortDate} ${shortTime}`;
            }

            return (
              <text
                key={`time-${i}`}
                x={clampedX}
                y={chartHeight + 17}
                fill={isRightmost ? '#38BDF8' : '#64748b'}
                fontWeight={isRightmost ? '600' : '400'}
                fontSize="10"
                fontFamily="JetBrains Mono, monospace"
                textAnchor="middle"
              >
                {label}
              </text>
            );
          })}
        </svg>
      </div>

      {/* Footer Actions */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 pt-3 mt-2.5 border-t border-subtle text-[11px] text-slate-400">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-[#070B14] border border-subtle text-slate-300">
            <Zap className="w-3 h-3 text-amber-400" />
            {isFullscreen
              ? 'Molette pour zoomer · Glisser en mode Curseur · Esc pour quitter'
              : "Molette pour zoomer · Glisser pour parcourir l'historique"}
          </span>
        </div>

        {(onBuy || onSell) && (!isFullscreen || !showOrderDock) && (
          <div className="flex items-center gap-2">
            {onBuy && (
              <button
                onClick={onBuy}
                className="px-3.5 py-1.5 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 rounded-lg font-semibold text-xs transition"
              >
                Buy {symbol.split(':')[1] || symbol}
              </button>
            )}
            {onSell && (
              <button
                onClick={onSell}
                className="px-3.5 py-1.5 bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 rounded-lg font-semibold text-xs transition"
              >
                Sell {symbol.split(':')[1] || symbol}
              </button>
            )}
          </div>
        )}
      </div>
        </div>

        {/* Fullscreen Right-Hand Live Order Ticket & Position Dock */}
        {isFullscreen && showOrderDock && (
          <FullscreenOrderDock
            symbol={symbol}
            watchlist={watchlist}
            onSelectSymbol={onSelectSymbol}
            lastPrice={currentDisplayPrice > 0 ? currentDisplayPrice : null}
            currentQuote={currentQuote}
            rsi14={rsi14}
            portfolioCash={portfolioCash}
            position={symbolPosition}
            onOrderExecuted={onOrderExecuted}
          />
        )}
      </div>
    </div>
  );

  if (isFullscreen && typeof document !== 'undefined') {
    return createPortal(chartContent, document.body);
  }
  return chartContent;
};
