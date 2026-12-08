import React, { useId, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Link } from 'react-router-dom';
import { Wallet, RotateCcw, Globe2 } from 'lucide-react';
import { PortfolioSummary, PositionItem } from '../api/trading';
import { useTheme } from '../context/ThemeContext';
import { AnimatedNumber, AssetLogo } from './ui';
import { ContenuSlice, buildContenuSlices } from '../utils/portfolioClassification';

interface PortfolioDiversificationChartProps {
  summary: PortfolioSummary | null;
  positions: PositionItem[];
  onSelectSymbol?: (symbol: string, lastPrice?: number) => void;
  title?: string;
  compactHeader?: boolean;
}

interface SectorGeometry {
  slice: ContenuSlice;
  startDeg: number;
  endDeg: number;
  sweepDeg: number;
  pathD: string | null;
}

const CX = 140;
const CY = 140;
const R_INNER = 58;
const R_OUTER = 116;
const MASK_R = (R_INNER + R_OUTER) / 2;
const MASK_STROKE = R_OUTER - R_INNER + 28;
const MASK_CIRCUMFERENCE = 2 * Math.PI * MASK_R;

const fmtUsd = (val: number) =>
  `$${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const fmtPct = (val: number) => `${val.toFixed(1)}%`;

function polarToCartesian(cx: number, cy: number, radius: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + radius * Math.cos(rad),
    y: cy + radius * Math.sin(rad),
  };
}

/**
 * Generates an exact SVG annular wedge path centered at (CX, CY) with 0 deg at 12 o'clock.
 */
function describeDonutSector(
  cx: number,
  cy: number,
  rIn: number,
  rOut: number,
  startDeg: number,
  endDeg: number
): string {
  const sweep = endDeg - startDeg;
  const largeArc = sweep > 180 ? 1 : 0;

  const p1 = polarToCartesian(cx, cy, rOut, startDeg);
  const p2 = polarToCartesian(cx, cy, rOut, endDeg);
  const p3 = polarToCartesian(cx, cy, rIn, endDeg);
  const p4 = polarToCartesian(cx, cy, rIn, startDeg);

  return [
    `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`,
    `A ${rOut} ${rOut} 0 ${largeArc} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`,
    `L ${p3.x.toFixed(2)} ${p3.y.toFixed(2)}`,
    `A ${rIn} ${rIn} 0 ${largeArc} 0 ${p4.x.toFixed(2)} ${p4.y.toFixed(2)}`,
    'Z',
  ].join(' ');
}

export const PortfolioDiversificationChart: React.FC<PortfolioDiversificationChartProps> = ({
  summary,
  positions,
  onSelectSymbol,
  title = 'Contenu du portefeuille',
  compactHeader = false,
}) => {
  const uid = useId().replace(/:/g, '');
  const { isDark } = useTheme();
  const [includeCash, setIncludeCash] = useState<boolean>(true);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [lockedId, setLockedId] = useState<string | null>(null);

  const { totalValue, slices } = useMemo(
    () => buildContenuSlices(summary, positions, includeCash),
    [summary, positions, includeCash]
  );

  const sectors = useMemo<SectorGeometry[]>(() => {
    const active = slices.filter((s) => s.weightPct > 0);
    if (active.length === 0 || totalValue <= 0) return [];

    // Ensure tiny slices remain visible & hoverable even alongside large cash balances
    const minSweep = active.length > 1 ? 5.5 : 0;
    const rawSweeps = active.map((s) => Math.max((s.weightPct / 100) * 360, minSweep));
    const totalRaw = rawSweeps.reduce((acc, v) => acc + v, 0) || 360;
    const normalizedSweeps = rawSweeps.map((v) => (v / totalRaw) * 360);

    const multi = active.length > 1;
    let cursor = 0;

    return active.map((slice, i) => {
      const sweepDeg = normalizedSweeps[i];
      const gap = multi ? Math.min(1.6, sweepDeg * 0.22) : 0;
      const startDeg = cursor + gap / 2;
      const endDeg = cursor + sweepDeg - gap / 2;
      cursor += sweepDeg;

      const pathD =
        sweepDeg >= 359.5
          ? null
          : describeDonutSector(CX, CY, R_INNER, R_OUTER, startDeg, Math.max(startDeg + 0.5, endDeg));

      return {
        slice,
        startDeg,
        endDeg,
        sweepDeg,
        pathD,
      };
    });
  }, [slices, totalValue]);

  const activeId = hoveredId ?? lockedId;
  const activeSlice = useMemo(
    () => (activeId ? slices.find((s) => s.id === activeId) ?? null : null),
    [slices, activeId]
  );

  const handleToggleLock = (id: string) => {
    setLockedId((prev) => (prev === id ? null : id));
  };

  return (
    <div
      className={`rounded-2xl border overflow-hidden transition-colors duration-300 ${
        isDark
          ? 'bg-[#0B1220]/90 border-subtle shadow-[0_20px_50px_-18px_rgba(2,6,23,0.75)]'
          : 'bg-white/95 border-slate-200/90 shadow-lg'
      }`}
    >
      {/* Sleek Rounded Header Bar */}
      <div
        className={`px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 border-b ${
          isDark
            ? 'bg-gradient-to-r from-[#1A2438] via-[#202B40] to-[#172133] border-slate-700/50'
            : 'bg-gradient-to-r from-slate-800 via-slate-900 to-slate-800 border-slate-700/60'
        }`}
      >
        <div className="flex items-center gap-3">
          <motion.div
            whileHover={{ scale: 1.08, rotate: -6 }}
            transition={{ type: 'spring', stiffness: 400, damping: 22 }}
            className="w-9 h-9 rounded-xl bg-white/12 border border-white/20 flex items-center justify-center shadow-inner"
          >
            <Wallet className="w-5 h-5 text-white" />
          </motion.div>
          <div>
            <h3 className="text-sm sm:text-base font-bold text-white tracking-tight">
              {title}
            </h3>
            {!compactHeader && (
              <p className="text-[10px] font-mono text-slate-300/80">
                Liquidités, secteurs Actions &amp; classes multi-actifs en temps réel
              </p>
            )}
          </div>
        </div>

        {/* Scope Toggle */}
        <div className="flex items-center gap-2">
          <div className="inline-flex items-center p-0.5 rounded-lg bg-surface-2/90 border border-subtle">
            {[
              { id: true, label: 'Avec Liquidités' },
              { id: false, label: 'Hors Liquidités' },
            ].map((opt) => {
              const selected = includeCash === opt.id;
              return (
                <button
                  key={String(opt.id)}
                  type="button"
                  onClick={() => {
                    setIncludeCash(opt.id);
                    setLockedId(null);
                  }}
                  className={`relative px-2.5 py-1 rounded-md text-[11px] font-mono font-semibold transition-colors z-0 ${
                    selected ? 'text-white' : 'text-slate-300/75 hover:text-white'
                  }`}
                >
                  {selected && (
                    <motion.span
                      layoutId={`contenu-scope-${uid}`}
                      transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                      className="pointer-events-none absolute inset-0 rounded-md bg-sky-500/35 border border-sky-400/50 -z-10"
                    />
                  )}
                  {opt.label}
                </button>
              );
            })}
          </div>

          {lockedId && (
            <button
              type="button"
              onClick={() => setLockedId(null)}
              className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition"
              title="Réinitialiser la sélection"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Main Content Body */}
      <div className="p-6 sm:p-7 relative overflow-hidden">
        {/* Soft ambient aura tracking active slice */}
        <motion.div
          aria-hidden="true"
          animate={{
            backgroundColor: activeSlice?.color ?? '#38BDF8',
            opacity: activeSlice ? (isDark ? 0.14 : 0.1) : 0.05,
          }}
          transition={{ duration: 0.4 }}
          className="pointer-events-none absolute left-1/2 top-36 -translate-x-1/2 w-72 h-72 rounded-full blur-[80px]"
        />

        {sectors.length === 0 || totalValue <= 0 ? (
          <div className="py-12 flex flex-col items-center justify-center text-center">
            <div className="w-14 h-14 rounded-2xl bg-sky-500/10 border border-sky-500/25 flex items-center justify-center mb-3">
              <Wallet className="w-6 h-6 text-sky-400" />
            </div>
            <p className="text-sm font-bold text-white">Aucune position d’actif ouverte</p>
            <p className="text-xs text-slate-400 mt-1 max-w-sm">
              {includeCash
                ? 'Votre solde disponible apparaîtra ici dès que le portefeuille est chargé.'
                : 'Votre capital est actuellement 100% en liquidités. Passez un ordre sur Actions, Or ou Forex pour voir la répartition.'}
            </p>
            <Link
              to="/app/markets"
              className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-xs font-semibold text-sky-300 transition"
            >
              <Globe2 className="w-3.5 h-3.5" />
              Découvrir les marchés
            </Link>
          </div>
        ) : (
          <div className="relative z-10 flex flex-col items-center gap-6">
            {/* Animated Sculpted Donut Chart */}
            <div className="relative w-[270px] h-[270px] sm:w-[290px] sm:h-[290px] flex items-center justify-center">
              <svg
                viewBox="0 0 280 280"
                className="w-full h-full overflow-visible select-none"
                role="img"
                aria-label="Graphique circulaire du contenu du portefeuille"
              >
                <defs>
                  {slices.map((s) => (
                    <linearGradient
                      key={`cg-${uid}-${s.id}`}
                      id={`contenuGrad-${uid}-${s.id}`}
                      x1="0%"
                      y1="0%"
                      x2="100%"
                      y2="100%"
                    >
                      <stop offset="0%" stopColor={s.gradStart} />
                      <stop offset="100%" stopColor={s.gradEnd} />
                    </linearGradient>
                  ))}

                  {/* Clockwise radial sweep reveal mask */}
                  <mask id={`donutMask-${uid}`}>
                    <motion.circle
                      key={`mask-sweep-${includeCash}-${sectors.map((s) => s.slice.id).join('-')}`}
                      cx={CX}
                      cy={CY}
                      r={MASK_R}
                      fill="none"
                      stroke="white"
                      strokeWidth={MASK_STROKE}
                      strokeDasharray={MASK_CIRCUMFERENCE}
                      initial={{ strokeDashoffset: MASK_CIRCUMFERENCE }}
                      animate={{ strokeDashoffset: 0 }}
                      transition={{ duration: 0.78, ease: [0.16, 1, 0.3, 1] }}
                      transform={`rotate(-90 ${CX} ${CY})`}
                    />
                  </mask>
                </defs>

                <g mask={`url(#donutMask-${uid})`}>
                  {sectors.map((sec) => {
                    const isActive = activeId === sec.slice.id;
                    const dimmed = Boolean(activeId && !isActive);

                    const sharedStyle: React.CSSProperties = {
                      transformBox: 'view-box',
                      transformOrigin: `${CX}px ${CY}px`,
                      filter: isActive
                        ? `drop-shadow(0 0 14px ${sec.slice.color}99)`
                        : 'drop-shadow(0 4px 10px rgba(0,0,0,0.22))',
                    };

                    if (sec.pathD === null) {
                      return (
                        <motion.circle
                          key={`${includeCash}-${sec.slice.id}`}
                          cx={CX}
                          cy={CY}
                          r={(R_INNER + R_OUTER) / 2}
                          fill="none"
                          stroke={`url(#contenuGrad-${uid}-${sec.slice.id})`}
                          strokeWidth={R_OUTER - R_INNER}
                          animate={{
                            scale: isActive ? 1.045 : 1,
                            opacity: dimmed ? 0.38 : 1,
                          }}
                          transition={{ type: 'spring', stiffness: 360, damping: 24 }}
                          style={sharedStyle}
                          className="cursor-pointer"
                          onMouseEnter={() => setHoveredId(sec.slice.id)}
                          onMouseLeave={() => setHoveredId(null)}
                          onClick={() => handleToggleLock(sec.slice.id)}
                        />
                      );
                    }

                    return (
                      <motion.path
                        key={`${includeCash}-${sec.slice.id}`}
                        d={sec.pathD}
                        fill={`url(#contenuGrad-${uid}-${sec.slice.id})`}
                        animate={{
                          scale: isActive ? 1.055 : 1,
                          opacity: dimmed ? 0.38 : 1,
                        }}
                        transition={{ type: 'spring', stiffness: 360, damping: 24 }}
                        style={sharedStyle}
                        className="cursor-pointer"
                        onMouseEnter={() => setHoveredId(sec.slice.id)}
                        onMouseLeave={() => setHoveredId(null)}
                        onClick={() => handleToggleLock(sec.slice.id)}
                      />
                    );
                  })}
                </g>
              </svg>

              {/* Crisp Clean Center Hollow Circle Readout */}
              <div
                className={`pointer-events-none absolute inset-[88px] sm:inset-[94px] rounded-full flex flex-col items-center justify-center text-center px-2 border backdrop-blur-sm transition-colors ${
                  isDark
                    ? 'bg-[#080E1A]/95 border-slate-700/50 shadow-[inset_0_2px_14px_rgba(0,0,0,0.65)]'
                    : 'bg-white/95 border-slate-200 shadow-[inset_0_2px_10px_rgba(15,23,42,0.08)]'
                }`}
              >
                <AnimatePresence mode="wait">
                  {activeSlice ? (
                    <motion.div
                      key={activeSlice.id}
                      initial={{ opacity: 0, scale: 0.92, y: 4 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.92, y: -4 }}
                      transition={{ duration: 0.16 }}
                      className="flex flex-col items-center"
                    >
                      <span
                        className="text-[9px] font-mono font-bold uppercase tracking-wider truncate max-w-[90px]"
                        style={{ color: activeSlice.gradStart }}
                      >
                        {activeSlice.label}
                      </span>
                      <span className="text-sm sm:text-base font-extrabold font-mono text-white tabular-nums mt-0.5">
                        {fmtPct(activeSlice.weightPct)}
                      </span>
                      <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                        {fmtUsd(activeSlice.marketValue)}
                      </span>
                    </motion.div>
                  ) : (
                    <motion.div
                      key={`total-${includeCash}`}
                      initial={{ opacity: 0, scale: 0.94 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.94 }}
                      transition={{ duration: 0.18 }}
                      className="flex flex-col items-center"
                    >
                      <span className="text-[9px] font-mono uppercase tracking-wider text-slate-400 font-semibold">
                        {includeCash ? 'Portefeuille' : 'Investi'}
                      </span>
                      <span className="text-xs sm:text-sm font-extrabold font-mono text-white tabular-nums mt-0.5">
                        <AnimatedNumber value={totalValue} format={fmtUsd} />
                      </span>
                      <span className="text-[9px] font-mono text-sky-400 mt-0.5">
                        {slices.length} segment{slices.length > 1 ? 's' : ''}
                      </span>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>

            {/* Clean 2-Column Legend with Full Percentage Visibility */}
            <div className="w-full max-w-2xl grid grid-cols-1 md:grid-cols-2 gap-x-5 gap-y-2 pt-1">
              {slices.map((s, idx) => {
                const isSelected = activeId === s.id;
                return (
                  <motion.button
                    key={s.id}
                    type="button"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.08 + idx * 0.035, duration: 0.25 }}
                    onMouseEnter={() => setHoveredId(s.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() => handleToggleLock(s.id)}
                    className={`flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl border text-left transition-all ${
                      isSelected
                        ? 'bg-sky-500/12 border-sky-400/50 scale-[1.015] shadow-sm'
                        : 'border-transparent hover:bg-[#142035]/60 hover:border-subtle'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <span
                        className="w-4 h-3 rounded-[4px] shrink-0 transition-transform"
                        style={{
                          background: `linear-gradient(135deg, ${s.gradStart}, ${s.gradEnd})`,
                          boxShadow: isSelected ? `0 0 10px ${s.color}99` : 'none',
                        }}
                      />
                      <span className="text-[11px] font-semibold tracking-wide text-slate-200 truncate">
                        {s.label}
                      </span>
                      <span className="text-[11px] font-mono font-bold text-white tabular-nums shrink-0">
                        ({s.weightPct.toFixed(1)}%)
                      </span>
                    </div>

                    <span className="text-[11px] font-mono text-slate-400 tabular-nums shrink-0">
                      {fmtUsd(s.marketValue)}
                    </span>
                  </motion.button>
                );
              })}
            </div>

            {/* Compact Ticker Drawer ONLY when user clicks/locks a slice */}
            <AnimatePresence>
              {lockedId && activeSlice && activeSlice.categoryType !== 'CASH' && (
                <motion.div
                  initial={{ opacity: 0, height: 0, y: -4 }}
                  animate={{ opacity: 1, height: 'auto', y: 0 }}
                  exit={{ opacity: 0, height: 0, y: -4 }}
                  transition={{ duration: 0.22 }}
                  className="w-full max-w-2xl overflow-hidden"
                >
                  <div className="rounded-xl border border-subtle bg-[#070B14]/75 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 mr-1">
                        Actifs {activeSlice.label} :
                      </span>
                      {activeSlice.symbols.map((sym) => {
                        const pos = positions.find((p) => p.symbol === sym);
                        return (
                          <button
                            key={sym}
                            type="button"
                            onClick={() => onSelectSymbol?.(sym, pos?.lastPrice)}
                            className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-[#0B1220] hover:bg-sky-500/20 border border-subtle text-[11px] font-mono text-white transition"
                          >
                            <AssetLogo symbol={sym} size="xs" />
                            <span>{sym.replace('BINANCE:', '')}</span>
                          </button>
                        );
                      })}
                    </div>

                    <span
                      className={`text-[11px] font-mono font-semibold tabular-nums ${
                        activeSlice.unrealizedPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      PnL {activeSlice.unrealizedPnl >= 0 ? '+' : '-'}
                      {fmtUsd(Math.abs(activeSlice.unrealizedPnl))}
                    </span>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}
      </div>
    </div>
  );
};
