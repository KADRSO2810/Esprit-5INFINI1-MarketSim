import React, { useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Gauge,
  Info,
  Sparkles,
} from 'lucide-react';
import { SignalFactor } from '../../types/signal';

export interface SignalFactorsPanelProps {
  setupType?: string;
  rationale?: string;
  factors?: SignalFactor[];
  warnings?: string[];
  expectancyPct?: number;
  rsi14?: number;
  atrPct?: number;
  empiricalTpHitRate?: number;
  backtestSampleSize?: number;
  compact?: boolean;
  defaultExpanded?: boolean;
  accent?: 'amber' | 'cyan';
}

const IMPACT_STYLE: Record<
  string,
  { badge: string; bar: string; text: string; label: string }
> = {
  FAVORABLE: {
    badge: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
    bar: 'bg-emerald-400',
    text: 'text-emerald-300',
    label: 'Favorable',
  },
  NEUTRE: {
    badge: 'bg-sky-500/15 text-sky-300 border-sky-500/35',
    bar: 'bg-sky-400',
    text: 'text-sky-300',
    label: 'Neutre',
  },
  PRUDENCE: {
    badge: 'bg-rose-500/15 text-rose-300 border-rose-500/35',
    bar: 'bg-rose-400',
    text: 'text-rose-300',
    label: 'Prudence',
  },
};

export const SignalFactorsPanel: React.FC<SignalFactorsPanelProps> = ({
  setupType,
  rationale,
  factors = [],
  warnings = [],
  expectancyPct,
  rsi14,
  atrPct,
  empiricalTpHitRate,
  backtestSampleSize,
  compact = false,
  defaultExpanded = false,
  accent = 'amber',
}) => {
  const [expanded, setExpanded] = useState(defaultExpanded);

  const favorableCount = factors.filter((f) => f.impact === 'FAVORABLE').length;
  const cautionCount = factors.filter((f) => f.impact === 'PRUDENCE').length;
  const hasWarnings = warnings.length > 0;
  const isPositiveEv = expectancyPct != null && expectancyPct > 0;

  const containerBorder =
    accent === 'amber'
      ? 'border-amber-500/30 bg-amber-950/15'
      : 'border-slate-800 bg-slate-950/70';

  return (
    <div className={`rounded-xl border p-3.5 text-xs space-y-2.5 ${containerBorder}`}>
      {/* Header row: Setup Strategy + Expectancy + Multi-factor summary */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 flex-wrap">
          <Sparkles
            className={`w-3.5 h-3.5 shrink-0 ${
              accent === 'amber' ? 'text-amber-400' : 'text-cyan-400'
            }`}
          />
          <span
            className={`font-bold ${
              accent === 'amber' ? 'text-amber-300' : 'text-cyan-300'
            }`}
          >
            Pourquoi ce signal est favori aujourd&apos;hui ?
          </span>
          {setupType && (
            <span className="px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-slate-900/90 text-slate-200 border border-slate-700/80">
              {setupType}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 font-mono text-[10px] flex-wrap">
          {expectancyPct != null && (
            <span
              className={`px-2 py-0.5 rounded border font-bold ${
                isPositiveEv
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                  : 'bg-rose-500/15 text-rose-300 border-rose-500/30'
              }`}
              title="Espérance mathématique par trade = P(TP) × Gain TP - (1 - P(TP)) × Perte SL"
            >
              EV {expectancyPct >= 0 ? '+' : ''}
              {expectancyPct.toFixed(2)}%
            </span>
          )}
          {factors.length > 0 && (
            <span className="px-2 py-0.5 rounded bg-slate-900 text-slate-300 border border-slate-700/80">
              {favorableCount}/{factors.length} critères favorables
            </span>
          )}
        </div>
      </div>

      {/* Natural language multi-factor thesis */}
      {rationale && (
        <p className="text-[11px] text-slate-200 leading-relaxed">{rationale}</p>
      )}

      {/* Quick measured metrics strip */}
      {(rsi14 != null || atrPct != null || empiricalTpHitRate != null) && (
        <div className="flex flex-wrap items-center gap-2 pt-1 text-[10px] font-mono text-slate-300">
          {rsi14 != null && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900/90 border border-slate-800">
              <Gauge className="w-3 h-3 text-sky-400" />
              RSI(14): <strong>{rsi14.toFixed(1)}</strong>
            </span>
          )}
          {atrPct != null && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900/90 border border-slate-800">
              <BarChart3 className="w-3 h-3 text-amber-400" />
              ATR: <strong>{atrPct.toFixed(2)}%</strong>
            </span>
          )}
          {empiricalTpHitRate != null && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900/90 border border-slate-800">
              <CheckCircle2 className="w-3 h-3 text-emerald-400" />
              Backtest TP: <strong>{empiricalTpHitRate.toFixed(0)}%</strong>
              {backtestSampleSize != null && backtestSampleSize > 0
                ? ` (${backtestSampleSize}j)`
                : ''}
            </span>
          )}
        </div>
      )}

      {/* Explicit Risk Warnings (when any factor raises caution, e.g. sharp drop or overbought) */}
      {hasWarnings && (
        <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-2.5 py-2 space-y-1">
          {warnings.map((w, idx) => (
            <div key={idx} className="flex items-start gap-1.5 text-[10.5px] text-rose-200">
              <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
              <span>{w}</span>
            </div>
          ))}
        </div>
      )}

      {/* Collapsible / Always-visible 6-Factor Quantitative Breakdown */}
      {factors.length > 0 && (
        <div className="pt-1.5 border-t border-slate-800/80">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="w-full flex items-center justify-between gap-2 text-[11px] font-semibold text-slate-300 hover:text-white transition-colors"
          >
            <span className="inline-flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5 text-sky-400" />
              <span>
                Détail des {factors.length} critères de prédiction
                {cautionCount > 0 ? ` (${cautionCount} point${cautionCount > 1 ? 's' : ''} de vigilance)` : ''}
              </span>
            </span>
            <span className="inline-flex items-center gap-1 text-[10px] font-mono text-amber-300">
              {expanded ? 'Masquer' : 'Déplier'}
              {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </span>
          </button>

          {expanded && (
            <div
              className={`mt-2.5 grid grid-cols-1 ${
                compact ? '' : 'md:grid-cols-2'
              } gap-2`}
            >
              {factors.map((f) => {
                const st = IMPACT_STYLE[f.impact] || IMPACT_STYLE.NEUTRE;
                return (
                  <div
                    key={f.key}
                    className="rounded-lg border border-slate-800/90 bg-slate-950/85 p-2.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-[11px] font-bold text-slate-100">
                          {f.label}
                        </span>
                        <span className="ml-1.5 text-[9.5px] font-mono text-slate-500">
                          (poids {f.weightPct}%)
                        </span>
                      </div>
                      <span
                        className={`px-1.5 py-0.5 rounded border text-[9px] font-mono font-bold shrink-0 ${st.badge}`}
                      >
                        {st.label} · {f.score}/100
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                      <span className={`font-semibold ${st.text}`}>{f.measuredValue}</span>
                    </div>

                    <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${st.bar}`}
                        style={{ width: `${Math.max(5, Math.min(100, f.score))}%` }}
                      />
                    </div>

                    <p className="text-[10.5px] text-slate-300 leading-snug">
                      {f.explanation}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
