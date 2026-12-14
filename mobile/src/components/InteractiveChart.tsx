import React, { useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  LayoutChangeEvent,
  PanResponder,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Svg, {
  Circle,
  Defs,
  Line,
  LinearGradient as SvgGradient,
  Path,
  Rect,
  Stop,
} from 'react-native-svg';
import { useTheme } from '../context/ThemeContext';
import { hapticTap } from '../services/haptics';
import { Radii, type ThemePalette } from '../theme/tokens';
import type { CandleItem } from '../types/models';
import { formatPrice, formatShortDateTime } from '../utils/format';

interface InteractiveChartProps {
  candles: CandleItem[];
  mode: 'candles' | 'line';
  loading?: boolean;
  livePrice?: number | null;
  stopLoss?: number | null;
  takeProfit?: number | null;
  height?: number;
}

export const InteractiveChart: React.FC<InteractiveChartProps> = ({
  candles,
  mode,
  loading = false,
  livePrice,
  stopLoss,
  takeProfit,
  height = 220,
}) => {
  const { colors: Colors } = useTheme();
  const styles = useMemo(() => createStyles(Colors), [Colors]);
  const [chartWidth, setChartWidth] = useState(320);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const lastHapticIdx = useRef<number | null>(null);

  const visibleCandles = useMemo(() => {
    if (!candles.length) return [];
    const maxBars = mode === 'candles' ? 42 : 70;
    return candles.slice(-maxBars);
  }, [candles, mode]);

  const padLeft = 8;
  const padRight = 56;
  const padTop = 14;
  const padBottom = 16;
  const plotW = Math.max(80, chartWidth - padLeft - padRight);
  const plotH = Math.max(80, height - padTop - padBottom);

  const { minPrice, maxPrice, isUpTrend } = useMemo(() => {
    if (!visibleCandles.length) {
      const p = livePrice || 100;
      return { minPrice: p * 0.99, maxPrice: p * 1.01, isUpTrend: true };
    }
    let lo = Infinity;
    let hi = -Infinity;
    for (const c of visibleCandles) {
      if (c.low < lo) lo = c.low;
      if (c.high > hi) hi = c.high;
    }
    if (livePrice && livePrice > 0) {
      lo = Math.min(lo, livePrice);
      hi = Math.max(hi, livePrice);
    }
    if (stopLoss && stopLoss > 0 && Math.abs(stopLoss - lo) / (hi || 1) < 0.25) {
      lo = Math.min(lo, stopLoss);
    }
    if (takeProfit && takeProfit > 0 && Math.abs(takeProfit - hi) / (hi || 1) < 0.25) {
      hi = Math.max(hi, takeProfit);
    }
    const span = hi - lo || hi * 0.01 || 1;
    const first = visibleCandles[0].open;
    const last = livePrice || visibleCandles[visibleCandles.length - 1].close;
    return {
      minPrice: lo - span * 0.06,
      maxPrice: hi + span * 0.06,
      isUpTrend: last >= first,
    };
  }, [visibleCandles, livePrice, stopLoss, takeProfit]);

  const toY = (price: number): number => {
    const span = maxPrice - minPrice || 1;
    return padTop + ((maxPrice - price) / span) * plotH;
  };

  const toX = (index: number): number => {
    if (visibleCandles.length <= 1) return padLeft + plotW / 2;
    return padLeft + (index / (visibleCandles.length - 1)) * plotW;
  };

  const updateScrubFromX = (locationX: number) => {
    if (!visibleCandles.length) return;
    const ratio = Math.max(0, Math.min(1, (locationX - padLeft) / plotW));
    const idx = Math.round(ratio * (visibleCandles.length - 1));
    setActiveIndex(idx);
    if (lastHapticIdx.current !== idx) {
      lastHapticIdx.current = idx;
      void hapticTap();
    }
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => visibleCandles.length > 0,
        onMoveShouldSetPanResponder: () => visibleCandles.length > 0,
        onPanResponderGrant: (evt) => updateScrubFromX(evt.nativeEvent.locationX),
        onPanResponderMove: (evt) => updateScrubFromX(evt.nativeEvent.locationX),
        onPanResponderRelease: () => {
          setActiveIndex(null);
          lastHapticIdx.current = null;
        },
        onPanResponderTerminate: () => {
          setActiveIndex(null);
          lastHapticIdx.current = null;
        },
      }),
    [visibleCandles.length, plotW]
  );

  const onLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0 && Math.abs(w - chartWidth) > 2) {
      setChartWidth(w);
    }
  };

  const activeCandle = activeIndex !== null ? visibleCandles[activeIndex] : null;
  const lineColor = isUpTrend ? Colors.bull : Colors.bear;

  const { linePath, areaPath } = useMemo(() => {
    if (!visibleCandles.length) return { linePath: '', areaPath: '' };
    const pts = visibleCandles.map((c, i) => ({ x: toX(i), y: toY(c.close) }));
    const lp = pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(' ');
    const baseY = padTop + plotH;
    const ap = `${lp} L ${pts[pts.length - 1].x.toFixed(1)} ${baseY.toFixed(1)} L ${pts[0].x.toFixed(1)} ${baseY.toFixed(1)} Z`;
    return { linePath: lp, areaPath: ap };
  }, [visibleCandles, minPrice, maxPrice, plotW, plotH]);

  const gridLevels = [0, 0.33, 0.66, 1].map((t) => maxPrice - t * (maxPrice - minPrice));
  const barWidth = Math.max(
    3,
    Math.min(10, (plotW / Math.max(visibleCandles.length, 1)) * 0.62)
  );

  return (
    <View style={styles.wrapper} onLayout={onLayout}>
      {/* HUD flottant lors du scrub tactile au doigt */}
      {activeCandle ? (
        <View style={styles.scrubHud}>
          <Text style={styles.scrubTime}>{formatShortDateTime(activeCandle.ts)}</Text>
          <View style={styles.scrubRow}>
            <Text style={styles.scrubStat}>O {formatPrice(activeCandle.open)}</Text>
            <Text style={[styles.scrubStat, { color: Colors.bull }]}>
              H {formatPrice(activeCandle.high)}
            </Text>
            <Text style={[styles.scrubStat, { color: Colors.bear }]}>
              L {formatPrice(activeCandle.low)}
            </Text>
            <Text style={[styles.scrubStat, { color: Colors.textPrimary, fontWeight: '700' }]}>
              C {formatPrice(activeCandle.close)}
            </Text>
          </View>
        </View>
      ) : (
        <View style={styles.hintRow}>
          <Text style={styles.hintText}>Glissez le doigt sur le graphique pour inspecter</Text>
        </View>
      )}

      {loading && !visibleCandles.length ? (
        <View style={[styles.centerBox, { height }]}>
          <ActivityIndicator color={Colors.accent} />
          <Text style={styles.emptyText}>Chargement des bougies...</Text>
        </View>
      ) : !visibleCandles.length ? (
        <View style={[styles.centerBox, { height }]}>
          <Text style={styles.emptyText}>Aucune donnée historique pour ce timeframe.</Text>
        </View>
      ) : (
        <View style={{ height }} {...panResponder.panHandlers}>
          <Svg width={chartWidth} height={height}>
            <Defs>
              <SvgGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0%" stopColor={lineColor} stopOpacity="0.32" />
                <Stop offset="100%" stopColor={lineColor} stopOpacity="0.01" />
              </SvgGradient>
            </Defs>

            {/* Grille horizontale */}
            {gridLevels.map((lvl, i) => {
              const y = toY(lvl);
              return (
                <Line
                  key={i}
                  x1={padLeft}
                  y1={y}
                  x2={padLeft + plotW}
                  y2={y}
                  stroke={Colors.borderSubtle}
                  strokeWidth={1}
                  strokeDasharray="3,4"
                />
              );
            })}

            {/* Lignes Stop-Loss / Take-Profit si saisis */}
            {stopLoss && stopLoss >= minPrice && stopLoss <= maxPrice ? (
              <Line
                x1={padLeft}
                y1={toY(stopLoss)}
                x2={padLeft + plotW}
                y2={toY(stopLoss)}
                stroke={Colors.bear}
                strokeWidth={1.2}
                strokeDasharray="5,4"
              />
            ) : null}

            {takeProfit && takeProfit >= minPrice && takeProfit <= maxPrice ? (
              <Line
                x1={padLeft}
                y1={toY(takeProfit)}
                x2={padLeft + plotW}
                y2={toY(takeProfit)}
                stroke={Colors.bull}
                strokeWidth={1.2}
                strokeDasharray="5,4"
              />
            ) : null}

            {/* Rendu Courbe + Dégradé OU Chandeliers OHLC */}
            {mode === 'line' ? (
              <>
                <Path d={areaPath} fill="url(#areaGrad)" />
                <Path
                  d={linePath}
                  fill="none"
                  stroke={lineColor}
                  strokeWidth={2.2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </>
            ) : (
              visibleCandles.map((c, idx) => {
                const cx = toX(idx);
                const isBull = c.close >= c.open;
                const color = isBull ? Colors.bull : Colors.bear;
                const highY = toY(c.high);
                const lowY = toY(c.low);
                const openY = toY(c.open);
                const closeY = toY(c.close);
                const bodyTop = Math.min(openY, closeY);
                const bodyH = Math.max(1.8, Math.abs(closeY - openY));

                return (
                  <React.Fragment key={`${c.ts}-${idx}`}>
                    <Line
                      x1={cx}
                      y1={highY}
                      x2={cx}
                      y2={lowY}
                      stroke={color}
                      strokeWidth={1.2}
                    />
                    <Rect
                      x={cx - barWidth / 2}
                      y={bodyTop}
                      width={barWidth}
                      height={bodyH}
                      rx={1}
                      fill={color}
                    />
                  </React.Fragment>
                );
              })
            )}

            {/* Ligne cours live */}
            {livePrice && livePrice >= minPrice && livePrice <= maxPrice ? (
              <Line
                x1={padLeft}
                y1={toY(livePrice)}
                x2={padLeft + plotW}
                y2={toY(livePrice)}
                stroke={Colors.accent}
                strokeWidth={1}
                strokeDasharray="2,3"
                opacity={0.75}
              />
            ) : null}

            {/* Réticule tactile actif */}
            {activeCandle && activeIndex !== null ? (
              <>
                <Line
                  x1={toX(activeIndex)}
                  y1={padTop}
                  x2={toX(activeIndex)}
                  y2={padTop + plotH}
                  stroke={Colors.accent}
                  strokeWidth={1}
                  strokeDasharray="3,3"
                />
                <Circle
                  cx={toX(activeIndex)}
                  cy={toY(activeCandle.close)}
                  r={4.5}
                  fill={Colors.accent}
                  stroke={Colors.surface0}
                  strokeWidth={2}
                />
              </>
            ) : null}
          </Svg>

          {/* Étiquettes de prix sur l'axe droit */}
          <View style={[styles.yAxisOverlay, { height }]} pointerEvents="none">
            {gridLevels.map((lvl, i) => (
              <Text key={i} style={styles.yLabel}>
                {formatPrice(lvl)}
              </Text>
            ))}
          </View>
        </View>
      )}
    </View>
  );
};

const createStyles = (Colors: ThemePalette) => StyleSheet.create({
  wrapper: {
    width: '100%',
  },
  hintRow: {
    height: 24,
    justifyContent: 'center',
    alignItems: 'flex-end',
    paddingRight: 4,
  },
  hintText: {
    fontSize: 10,
    color: Colors.textMuted,
  },
  scrubHud: {
    minHeight: 24,
    backgroundColor: Colors.surface3,
    borderRadius: Radii.sm,
    borderWidth: 1,
    borderColor: Colors.accentBorder,
    paddingHorizontal: 10,
    paddingVertical: 5,
    marginBottom: 4,
  },
  scrubTime: {
    fontSize: 10,
    color: Colors.accent,
    fontWeight: '700',
    marginBottom: 2,
  },
  scrubRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 6,
  },
  scrubStat: {
    fontSize: 10,
    color: Colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  centerBox: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  emptyText: {
    color: Colors.textTertiary,
    fontSize: 12,
  },
  yAxisOverlay: {
    position: 'absolute',
    right: 0,
    top: 0,
    width: 54,
    paddingVertical: 10,
    justifyContent: 'space-between',
    alignItems: 'flex-end',
  },
  yLabel: {
    fontSize: 9.5,
    color: Colors.textMuted,
    fontVariant: ['tabular-nums'],
  },
});
