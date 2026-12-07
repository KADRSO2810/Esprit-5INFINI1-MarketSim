import React, { useMemo, useRef, useState, useEffect } from 'react';
import {
  CandlestickChart,
  TrendingUp,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Clock,
  Activity,
  Database,
} from 'lucide-react';
import {
  ARENA_TIMEFRAMES,
  ArenaCandle,
  ArenaFutureContract,
  ArenaSeriesResponse,
  ArenaTimeframe,
} from '../../api/arena';
import { computeSMA, computeEMA, computeBollingerBands } from '../chart/chartIndicators';

interface HistoricalArenaChartProps {
  series: ArenaSeriesResponse | null;
  loading?: boolean;
  viewTimeframe: ArenaTimeframe;
  onTimeframeChange: (tf: ArenaTimeframe) => void;
  openFutures?: ArenaFutureContract[];
  roomColor?: string;
}

export const HistoricalArenaChart: React.FC<HistoricalArenaChartProps> = ({
  series,
  loading = false,
  viewTimeframe,
  onTimeframeChange,
  openFutures = [],
  roomColor = '#38bdf8',
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 820, height: 380 });
  const [chartMode, setChartMode] = useState<'candles' | 'area'>('candles');
  const [showSma, setShowSma] = useState(true);
  const [showEma, setShowEma] = useState(false);
  const [showBb, setShowBb] = useState(false);
  const [zoomBars, setZoomBars] = useState<number>(110);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(320, Math.floor(entry.contentRect.width));
        const h = Math.max(300, Math.min(430, Math.floor(entry.contentRect.height || 380)));
        setSize({ width: w, height: h });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const visibleCandles: ArenaCandle[] = useMemo(() => {
    const all = series?.candles ?? [];
    if (all.length <= zoomBars) return all;
    return all.slice(all.length - zoomBars);
  }, [series, zoomBars]);

  // Adapt ArenaCandle to CandleItem shape expected by shared indicators
  const indicatorItems = useMemo(
    () =>
      visibleCandles.map((c) => ({
        symbol: series?.symbol || 'ARENA',
        resolution: viewTimeframe,
        ts: new Date(c.epochSec * 1000).toISOString(),
        time: c.epochSec * 1000,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
        volume: c.volume,
      })),
    [visibleCandles, series?.symbol, viewTimeframe]
  );

  const sma20 = useMemo(() => (showSma ? computeSMA(indicatorItems, 20) : []), [indicatorItems, showSma]);
  const ema12 = useMemo(() => (showEma ? computeEMA(indicatorItems, 12) : []), [indicatorItems, showEma]);
  const bb = useMemo(() => (showBb ? computeBollingerBands(indicatorItems, 20, 2) : []), [indicatorItems, showBb]);

  const pad = { top: 20, right: 68, bottom: 32, left: 14 };
  const plotW = Math.max(100, size.width - pad.left - pad.right);
  const volH = 44;
  const priceH = Math.max(150, size.height - pad.top - pad.bottom - volH - 12);

  const bounds = useMemo(() => {
    if (visibleCandles.length === 0) {
      return { min: 0, max: 100, maxVol: 1 };
    }
    let min = Infinity;
    let max = -Infinity;
    let maxVol = 1;
    visibleCandles.forEach((c, idx) => {
      min = Math.min(min, c.low);
      max = Math.max(max, c.high);
      maxVol = Math.max(maxVol, c.volume || 0);
      if (showBb && bb[idx]?.upper != null) {
        max = Math.max(max, bb[idx].upper!);
        min = Math.min(min, bb[idx].lower!);
      }
    });
    const span = Math.max(max - min, max * 0.008 || 1);
    return {
      min: Math.max(0, min - span * 0.08),
      max: max + span * 0.08,
      maxVol: maxVol || 1,
    };
  }, [visibleCandles, showBb, bb]);

  const toX = (idx: number) => {
    if (visibleCandles.length <= 1) return pad.left + plotW / 2;
    const step = plotW / visibleCandles.length;
    return pad.left + idx * step + step / 2;
  };

  const toY = (price: number) => {
    const ratio = (price - bounds.min) / Math.max(1e-9, bounds.max - bounds.min);
    return pad.top + priceH - ratio * priceH;
  };

  const activeCandle =
    hoverIdx != null && visibleCandles[hoverIdx]
      ? visibleCandles[hoverIdx]
      : visibleCandles[visibleCandles.length - 1] ?? null;

  const isUp = (series?.changePct ?? 0) >= 0;
  const candleWidth = Math.max(2.5, Math.min(13, (plotW / Math.max(1, visibleCandles.length)) * 0.66));

  const linePath = (vals: (number | null)[]) => {
    let d = '';
    vals.forEach((v, i) => {
      if (v == null || !Number.isFinite(v)) return;
      const x = toX(i);
      const y = toY(v);
      d += d === '' ? `M ${x.toFixed(1)} ${y.toFixed(1)}` : ` L ${x.toFixed(1)} ${y.toFixed(1)}`;
    });
    return d;
  };

  const areaPath = useMemo(() => {
    if (visibleCandles.length === 0) return { line: '', fill: '' };
    const pts = visibleCandles.map((c, i) => `${toX(i).toFixed(1)},${toY(c.close).toFixed(1)}`);
    const line = `M ${pts.join(' L ')}`;
    const baseY = pad.top + priceH;
    const firstX = toX(0).toFixed(1);
    const lastX = toX(visibleCandles.length - 1).toFixed(1);
    return { line, fill: `${line} L ${lastX},${baseY} L ${firstX},${baseY} Z` };
  }, [visibleCandles, bounds, plotW, priceH]);

  const formatPrice = (p?: number | null) => {
    if (p == null || !Number.isFinite(p)) return '—';
    return p < 2 ? `$${p.toFixed(4)}` : `$${p.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  return (
    <div className="rounded-2xl border border-slate-800/80 bg-slate-950/85 backdrop-blur-xl shadow-2xl overflow-hidden">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-800/80 bg-slate-900/60">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className="w-3 h-3 rounded-full shrink-0 shadow-[0_0_12px_currentColor]"
            style={{ backgroundColor: roomColor, color: roomColor }}
          />
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono font-bold text-base text-white">{series?.symbol || '—'}</span>
              <span className="text-xs text-slate-400 truncate max-w-[180px]">{series?.assetName}</span>
              <span className="text-lg font-mono font-bold text-white ml-1">
                {formatPrice(series?.currentPrice)}
              </span>
              <span
                className={`text-xs font-mono font-semibold px-2 py-0.5 rounded-full ${
                  isUp ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30' : 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
                }`}
              >
                {isUp ? '+' : ''}
                {(series?.changePct ?? 0).toFixed(2)}%
              </span>
            </div>
            <div className="flex items-center gap-2 mt-0.5 text-[11px] text-slate-400">
              <Database className="w-3 h-3 text-cyan-400 shrink-0" />
              <span className="truncate">{series?.sourceLabel || 'Données historiques 1970–2023'}</span>
            </div>
          </div>
        </div>

        {/* Timeframes 1m -> 1M */}
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex items-center bg-slate-900 border border-slate-800 rounded-xl p-0.5">
            {ARENA_TIMEFRAMES.map((tf) => {
              const active = viewTimeframe === tf;
              return (
                <button
                  key={tf}
                  type="button"
                  onClick={() => onTimeframeChange(tf)}
                  className={`px-2 py-1 text-[11px] font-mono font-semibold rounded-lg transition-all ${
                    active
                      ? 'bg-cyan-500 text-slate-950 shadow-sm shadow-cyan-500/30'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800'
                  }`}
                >
                  {tf}
                </button>
              );
            })}
          </div>

          <div className="flex items-center bg-slate-900 border border-slate-800 rounded-xl p-0.5">
            <button
              type="button"
              onClick={() => setChartMode('candles')}
              title="Chandeliers Japonais"
              className={`p-1.5 rounded-lg transition ${
                chartMode === 'candles' ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              <CandlestickChart className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setChartMode('area')}
              title="Courbe Continue"
              className={`p-1.5 rounded-lg transition ${
                chartMode === 'area' ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setShowSma((s) => !s)}
              className={`px-2 py-1 rounded-lg text-[10px] font-mono border transition ${
                showSma
                  ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                  : 'border-slate-800 text-slate-500 hover:text-slate-300'
              }`}
            >
              SMA20
            </button>
            <button
              type="button"
              onClick={() => setShowEma((s) => !s)}
              className={`px-2 py-1 rounded-lg text-[10px] font-mono border transition ${
                showEma
                  ? 'bg-fuchsia-500/15 border-fuchsia-500/40 text-fuchsia-300'
                  : 'border-slate-800 text-slate-500 hover:text-slate-300'
              }`}
            >
              EMA12
            </button>
            <button
              type="button"
              onClick={() => setShowBb((s) => !s)}
              className={`px-2 py-1 rounded-lg text-[10px] font-mono border transition ${
                showBb
                  ? 'bg-sky-500/15 border-sky-500/40 text-sky-300'
                  : 'border-slate-800 text-slate-500 hover:text-slate-300'
              }`}
            >
              BB
            </button>
          </div>

          <div className="flex items-center bg-slate-900 border border-slate-800 rounded-xl p-0.5">
            <button
              type="button"
              onClick={() => setZoomBars((z) => Math.max(30, z - 25))}
              className="p-1.5 text-slate-400 hover:text-white"
              title="Zoom avant"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoomBars((z) => Math.min(260, z + 25))}
              className="p-1.5 text-slate-400 hover:text-white"
              title="Zoom arrière"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoomBars(110)}
              className="p-1.5 text-slate-400 hover:text-white"
              title="Réinitialiser zoom"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* OHLC Hover Inspection Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-1.5 bg-slate-950 border-b border-slate-900 text-[11px] font-mono">
        <div className="flex flex-wrap items-center gap-4 text-slate-300">
          <span className="inline-flex items-center gap-1.5 text-cyan-400">
            <Clock className="w-3 h-3" />
            {activeCandle?.dateLabel || series?.currentDateLabel || '—'}
          </span>
          <span>
            O <strong className="text-white">{formatPrice(activeCandle?.open)}</strong>
          </span>
          <span>
            H <strong className="text-emerald-400">{formatPrice(activeCandle?.high)}</strong>
          </span>
          <span>
            L <strong className="text-rose-400">{formatPrice(activeCandle?.low)}</strong>
          </span>
          <span>
            C <strong className="text-white">{formatPrice(activeCandle?.close)}</strong>
          </span>
          <span>
            VOL{' '}
            <strong className="text-slate-400">
              {activeCandle?.volume ? Math.round(activeCandle.volume).toLocaleString('fr-FR') : '—'}
            </strong>
          </span>
        </div>
        <div className="flex items-center gap-2 text-slate-500">
          <Activity className="w-3 h-3 text-emerald-400" />
          <span>{visibleCandles.length} bougies affichées · Zéro fuite future</span>
        </div>
      </div>

      {/* Interactive SVG Canvas */}
      <div ref={containerRef} className="relative h-[370px] w-full select-none bg-[#060a13]">
        {loading && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-950/60 backdrop-blur-[2px]">
            <div className="px-4 py-2 rounded-xl bg-slate-900 border border-cyan-500/30 text-xs font-mono text-cyan-300 animate-pulse">
              Chargement des données historiques {series?.symbol} ({viewTimeframe})...
            </div>
          </div>
        )}

        <svg
          width={size.width}
          height={size.height}
          className="block w-full h-full cursor-crosshair"
          onMouseMove={(e) => {
            if (visibleCandles.length === 0) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const mx = e.clientX - rect.left - pad.left;
            const idx = Math.max(
              0,
              Math.min(visibleCandles.length - 1, Math.floor((mx / plotW) * visibleCandles.length))
            );
            setHoverIdx(idx);
          }}
          onMouseLeave={() => setHoverIdx(null)}
        >
          <defs>
            <linearGradient id="arenaAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={roomColor} stopOpacity="0.34" />
              <stop offset="100%" stopColor={roomColor} stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {/* Horizontal price grid */}
          {[0, 0.25, 0.5, 0.75, 1].map((t, i) => {
            const val = bounds.min + (bounds.max - bounds.min) * t;
            const y = toY(val);
            return (
              <g key={i}>
                <line
                  x1={pad.left}
                  y1={y}
                  x2={pad.left + plotW}
                  y2={y}
                  stroke="#1e293b"
                  strokeDasharray="3 4"
                  strokeWidth={1}
                />
                <text
                  x={pad.left + plotW + 6}
                  y={y + 3}
                  fill="#64748b"
                  fontSize="10"
                  fontFamily="monospace"
                >
                  {val < 2 ? val.toFixed(4) : val.toFixed(2)}
                </text>
              </g>
            );
          })}

          {/* Open Future Contract Entry Reference Lines */}
          {openFutures
            .filter((f) => f.symbol === series?.symbol && f.status === 'OPEN' && f.entryPrice > 0)
            .slice(0, 4)
            .map((f) => {
              if (f.entryPrice < bounds.min || f.entryPrice > bounds.max) return null;
              const y = toY(f.entryPrice);
              const color = f.contractType === 'LONG_FUTURE' ? '#10b981' : '#f43f5e';
              return (
                <g key={f.id}>
                  <line
                    x1={pad.left}
                    y1={y}
                    x2={pad.left + plotW}
                    y2={y}
                    stroke={color}
                    strokeDasharray="5 3"
                    strokeWidth={1.2}
                    opacity={0.85}
                  />
                  <rect x={pad.left + 4} y={y - 10} width={118} height={14} rx={3} fill={color} opacity={0.9} />
                  <text x={pad.left + 8} y={y} fill="#020617" fontSize="9" fontWeight="bold" fontFamily="monospace">
                    {f.contractType === 'LONG_FUTURE' ? 'FUT LONG' : 'FUT SHORT'} {f.leverage}x
                  </text>
                </g>
              );
            })}

          {/* Bollinger Bands */}
          {showBb && (
            <>
              <path d={linePath(bb.map((b) => b.upper))} fill="none" stroke="#38bdf8" strokeWidth={1} opacity={0.5} />
              <path d={linePath(bb.map((b) => b.lower))} fill="none" stroke="#38bdf8" strokeWidth={1} opacity={0.5} />
            </>
          )}

          {/* Area or Candlestick series */}
          {chartMode === 'area' ? (
            <>
              <path d={areaPath.fill} fill="url(#arenaAreaGrad)" />
              <path d={areaPath.line} fill="none" stroke={roomColor} strokeWidth={2} />
            </>
          ) : (
            visibleCandles.map((c, idx) => {
              const cx = toX(idx);
              const bull = c.close >= c.open;
              const color = bull ? '#10b981' : '#f43f5e';
              const yHigh = toY(c.high);
              const yLow = toY(c.low);
              const yOpen = toY(c.open);
              const yClose = toY(c.close);
              const bodyTop = Math.min(yOpen, yClose);
              const bodyH = Math.max(1.5, Math.abs(yClose - yOpen));
              return (
                <g key={c.epochSec + '_' + idx}>
                  <line x1={cx} y1={yHigh} x2={cx} y2={yLow} stroke={color} strokeWidth={1.2} />
                  <rect
                    x={cx - candleWidth / 2}
                    y={bodyTop}
                    width={candleWidth}
                    height={bodyH}
                    rx={1}
                    fill={color}
                    opacity={bull ? 0.92 : 0.95}
                  />
                </g>
              );
            })
          )}

          {/* Moving Averages */}
          {showSma && (
            <path d={linePath(sma20)} fill="none" stroke="#f59e0b" strokeDasharray="3 2" strokeWidth={1.5} />
          )}
          {showEma && (
            <path d={linePath(ema12)} fill="none" stroke="#e879f9" strokeWidth={1.5} />
          )}

          {/* Volume histogram at bottom */}
          {visibleCandles.map((c, idx) => {
            const cx = toX(idx);
            const h = Math.max(2, ((c.volume || 0) / bounds.maxVol) * volH);
            const yBase = pad.top + priceH + volH + 8;
            const bull = c.close >= c.open;
            return (
              <rect
                key={'v_' + idx}
                x={cx - candleWidth / 2}
                y={yBase - h}
                width={candleWidth}
                height={h}
                fill={bull ? '#10b981' : '#f43f5e'}
                opacity={0.25}
              />
            );
          })}

          {/* Current live historical mark line + pill */}
          {visibleCandles.length > 0 && (
            <>
              {(() => {
                const last = visibleCandles[visibleCandles.length - 1];
                const ly = toY(last.close);
                return (
                  <g>
                    <line
                      x1={pad.left}
                      y1={ly}
                      x2={pad.left + plotW}
                      y2={ly}
                      stroke={isUp ? '#10b981' : '#f43f5e'}
                      strokeDasharray="2 3"
                      strokeWidth={1}
                    />
                    <rect
                      x={pad.left + plotW + 2}
                      y={ly - 9}
                      width={62}
                      height={18}
                      rx={4}
                      fill={isUp ? '#10b981' : '#f43f5e'}
                    />
                    <text
                      x={pad.left + plotW + 6}
                      y={ly + 3}
                      fill="#020617"
                      fontSize="10"
                      fontWeight="bold"
                      fontFamily="monospace"
                    >
                      {last.close < 2 ? last.close.toFixed(3) : last.close.toFixed(2)}
                    </text>
                  </g>
                );
              })()}
            </>
          )}

          {/* Hover crosshair */}
          {hoverIdx != null && visibleCandles[hoverIdx] && (
            <g>
              <line
                x1={toX(hoverIdx)}
                y1={pad.top}
                x2={toX(hoverIdx)}
                y2={pad.top + priceH + volH + 8}
                stroke="#38bdf8"
                strokeDasharray="3 3"
                strokeWidth={1}
                opacity={0.65}
              />
              <line
                x1={pad.left}
                y1={toY(visibleCandles[hoverIdx].close)}
                x2={pad.left + plotW}
                y2={toY(visibleCandles[hoverIdx].close)}
                stroke="#38bdf8"
                strokeDasharray="3 3"
                strokeWidth={1}
                opacity={0.45}
              />
            </g>
          )}

          {/* Sparse X-axis dates */}
          {visibleCandles.length > 0 &&
            [0, 0.25, 0.5, 0.75, 0.99].map((ratio, i) => {
              const idx = Math.min(visibleCandles.length - 1, Math.floor(ratio * (visibleCandles.length - 1)));
              const label = visibleCandles[idx].dateLabel;
              return (
                <text
                  key={i}
                  x={toX(idx)}
                  y={size.height - 8}
                  textAnchor="middle"
                  fill="#64748b"
                  fontSize="10"
                  fontFamily="monospace"
                >
                  {label}
                </text>
              );
            })}
        </svg>
      </div>
    </div>
  );
};
