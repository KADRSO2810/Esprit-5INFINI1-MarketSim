import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  X,
  Brain,
  TrendingUp,
  TrendingDown,
  Layers,
  Building2,
  ArrowRight,
  Zap,
  Shield,
  Sparkles,
  Activity,
} from 'lucide-react';
import { LocalXaiExplanation, StressResult, XaiChangeSource, XaiContribution } from '../api/stress';
import { EmptyState, AnimatedModal, OrbitalSpinner } from './ui';

interface XaiWaterfallModalProps {
  isOpen: boolean;
  onClose: () => void;
  bankResult: StressResult | null;
  localExplanation: LocalXaiExplanation | null;
  targetKey: string;
  isLoading: boolean;
}

const SOURCE_BADGE: Record<
  XaiChangeSource,
  { label: string; className: string; icon: React.ComponentType<{ className?: string }> }
> = {
  DIRECT_MACRO_SHOCK: {
    label: 'Choc Macro Direct',
    className: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
    icon: Zap,
  },
  EBA_TRANSMISSION: {
    label: 'Transmission Bilan EBA',
    className: 'bg-violet-500/15 text-violet-300 border-violet-500/35',
    icon: Activity,
  },
  STRUCTURAL_UNCHANGED: {
    label: 'Structurel (Inchangé)',
    className: 'bg-slate-700/40 text-slate-300 border-slate-600/40',
    icon: Shield,
  },
};

const fmtVal = (val: number, unit?: string): string => {
  const digits = Math.abs(val) >= 50 ? 1 : 2;
  return `${val.toFixed(digits)}${unit ?? ''}`;
};

export const XaiWaterfallModal: React.FC<XaiWaterfallModalProps> = ({
  isOpen,
  onClose,
  bankResult,
  localExplanation,
  targetKey,
  isLoading,
}) => {
  const rawContributions = localExplanation?.contributions || [];
  const hasCausalEnrichment = useMemo(
    () =>
      rawContributions.some(
        (c) => c.shockAttribution != null || c.changeReason != null || c.baselineValue != null
      ),
    [rawContributions]
  );

  const [viewMode, setViewMode] = useState<'shock' | 'total'>('shock');
  const [onlyChanged, setOnlyChanged] = useState<boolean>(false);

  const effectiveMode: 'shock' | 'total' = hasCausalEnrichment ? viewMode : 'total';

  const baseValue = Number(localExplanation?.base_value ?? 0);
  const predictedValue = Number(localExplanation?.predicted_value ?? 0);

  const baselineVal = Number(
    localExplanation?.baselinePrediction ??
      bankResult?.baseline?.[targetKey] ??
      bankResult?.baseline?.['expected_loss'] ??
      0
  );
  const stressedVal = Number(
    localExplanation?.stressedPrediction ??
      bankResult?.stressed?.[targetKey] ??
      bankResult?.stressed?.['expected_loss'] ??
      predictedValue
  );
  const deltaVal = Number(
    localExplanation?.deltaPrediction ??
      bankResult?.delta?.[targetKey] ??
      bankResult?.delta?.['expected_loss'] ??
      stressedVal - baselineVal
  );

  const getMetricVal = (item: XaiContribution): number => {
    if (effectiveMode === 'shock' && item.shockAttribution != null) {
      return Number(item.shockAttribution);
    }
    return Number(item.contribution ?? 0);
  };

  const displayedContributions = useMemo(() => {
    const filtered = onlyChanged
      ? rawContributions.filter((c) => c.changeSource !== 'STRUCTURAL_UNCHANGED')
      : rawContributions;

    return [...filtered].sort((a, b) => Math.abs(getMetricVal(b)) - Math.abs(getMetricVal(a)));
  }, [rawContributions, onlyChanged, effectiveMode]);

  const changedCount = useMemo(
    () => rawContributions.filter((c) => c.changeSource !== 'STRUCTURAL_UNCHANGED').length,
    [rawContributions]
  );

  const maxAbs = Math.max(
    ...displayedContributions.map((c) => Math.abs(getMetricVal(c))),
    0.0001
  );

  const sumDisplayed = useMemo(
    () => rawContributions.reduce((acc, c) => acc + getMetricVal(c), 0),
    [rawContributions, effectiveMode]
  );

  const ctx = localExplanation?.stressContext;
  const fragilityBadgeClass =
    ctx && ctx.fragilityMultiplier >= 1.15
      ? 'bg-rose-500/15 text-rose-300 border-rose-500/35'
      : ctx && ctx.fragilityMultiplier <= 0.88
        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
        : 'bg-sky-500/15 text-sky-300 border-sky-500/35';

  return (
    <AnimatedModal
      isOpen={Boolean(isOpen && bankResult)}
      onClose={onClose}
      maxWidthClass="max-w-3xl"
    >
      {bankResult && (
        <>
          {/* Header */}
          <div className="px-6 py-4 border-b border-subtle bg-[#0B1220]/95 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-violet-500/15 border border-violet-500/30 text-violet-400 flex items-center justify-center shrink-0">
                <Brain className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-base font-bold text-white truncate flex items-center gap-1.5">
                    <Building2 className="w-4 h-4 text-slate-400 shrink-0" />
                    {bankResult.bankName}
                  </h3>
                  <span
                    className={`text-[10px] font-mono px-2 py-0.5 rounded-full border font-semibold ${
                      bankResult.bankType === 'CONVENTIONAL'
                        ? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                        : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                    }`}
                  >
                    {bankResult.bankType === 'CONVENTIONAL' ? 'Conventionnelle' : 'Non-Conv.'}
                  </span>
                  {ctx && (
                    <span
                      className={`text-[10px] font-mono px-2 py-0.5 rounded-full border font-semibold ${fragilityBadgeClass}`}
                      title={`Facteurs EBA — NPL ×${ctx.nplFactor.toFixed(2)} · CET1 ×${ctx.cet1Factor.toFixed(2)} · LCR ×${ctx.lcrFactor.toFixed(2)} · Type ×${ctx.typeFactor.toFixed(2)}`}
                    >
                      Fragilité Bilan EBA ×{ctx.fragilityMultiplier.toFixed(2)}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Explication causale SHAP · Origine de chaque variation de variable et impact sur{' '}
                  <span className="font-mono text-violet-300">{targetKey}</span>
                </p>
              </div>
            </div>

            <button
              onClick={onClose}
              aria-label="Fermer"
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-[#192841] transition-colors shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Body */}
          <div className="p-5 sm:p-6 overflow-y-auto max-h-[78vh] space-y-4">
            {/* Baseline -> Stressed -> Delta Summary */}
            <div className="grid grid-cols-3 gap-3">
              <div className="p-3.5 rounded-xl bg-[#0B1220] border border-subtle">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block">
                  Baseline (Observée)
                </span>
                <span className="text-lg font-bold font-mono tabular-nums text-slate-200 mt-1 block">
                  {baselineVal.toFixed(4)}
                </span>
              </div>

              <div className="p-3.5 rounded-xl bg-[#0B1220] border border-amber-500/25">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-amber-400 block">
                  Prédiction Stress
                </span>
                <span className="text-lg font-bold font-mono tabular-nums text-amber-300 mt-1 block">
                  {stressedVal.toFixed(4)}
                </span>
              </div>

              <div className="p-3.5 rounded-xl bg-[#0B1220] border border-rose-500/25">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-rose-400 block">
                  Impact Net (Δ)
                </span>
                <span
                  className={`text-lg font-bold font-mono tabular-nums mt-1 block ${
                    deltaVal >= 0 ? 'text-rose-400' : 'text-emerald-400'
                  }`}
                >
                  {deltaVal >= 0 ? '+' : ''}
                  {deltaVal.toFixed(4)}
                </span>
              </div>
            </div>

            {/* Executive Causal Summary */}
            {localExplanation?.summaryFr && (
              <div className="p-3.5 rounded-xl bg-gradient-to-r from-violet-500/12 via-sky-500/8 to-transparent border border-violet-500/30 flex items-start gap-2.5">
                <Sparkles className="w-4 h-4 text-violet-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="text-[10px] font-mono uppercase tracking-wider font-bold text-violet-300">
                    Synthèse Causale IA
                  </div>
                  <p className="text-xs text-slate-200 leading-relaxed">
                    {localExplanation.summaryFr}
                  </p>
                  {ctx && (
                    <div className="flex flex-wrap gap-2 pt-1 text-[10px] font-mono text-slate-400">
                      <span>Impulsion macro : {ctx.macroStressImpulse.toFixed(2)} pt</span>
                      <span>·</span>
                      <span>Sensibilité NPL : ×{ctx.nplFactor.toFixed(2)}</span>
                      <span>·</span>
                      <span>Sensibilité CET1 : ×{ctx.cet1Factor.toFixed(2)}</span>
                      <span>·</span>
                      <span>Sensibilité LCR : ×{ctx.lcrFactor.toFixed(2)}</span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Mode Switcher & Filter Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2">
                <h4 className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-violet-400" />
                  <span>Décomposition SHAP & Causes</span>
                </h4>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {hasCausalEnrichment && (
                  <div className="inline-flex p-0.5 rounded-lg bg-[#070B14] border border-subtle text-[10px] font-semibold">
                    <button
                      type="button"
                      onClick={() => setViewMode('shock')}
                      className={`px-2.5 py-1 rounded-md transition-colors ${
                        effectiveMode === 'shock'
                          ? 'bg-violet-500/25 text-violet-200 border border-violet-500/40'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Impact du Choc (Δ)
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('total')}
                      className={`px-2.5 py-1 rounded-md transition-colors ${
                        effectiveMode === 'total'
                          ? 'bg-sky-500/25 text-sky-200 border border-sky-500/40'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Total vs Secteur
                    </button>
                  </div>
                )}

                {hasCausalEnrichment && changedCount > 0 && changedCount < rawContributions.length && (
                  <button
                    type="button"
                    onClick={() => setOnlyChanged((prev) => !prev)}
                    className={`px-2.5 py-1 rounded-lg border text-[10px] font-mono transition-colors ${
                      onlyChanged
                        ? 'bg-amber-500/18 border-amber-500/40 text-amber-200'
                        : 'bg-[#0B1220] border-subtle text-slate-400 hover:text-white'
                    }`}
                  >
                    {onlyChanged
                      ? `Variables modifiées (${changedCount})`
                      : `Toutes (${rawContributions.length})`}
                  </button>
                )}
              </div>
            </div>

            {/* Legend */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-slate-400 px-1">
              <span>
                {effectiveMode === 'shock'
                  ? 'Contribution de chaque variable au saut Baseline → Stress (Δ).'
                  : 'Écart de chaque variable sous stress par rapport à la moyenne des 28 banques.'}
              </span>
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-emerald-400" /> Atténuant (-)
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-rose-400" /> Aggravant (+)
                </span>
              </div>
            </div>

            {isLoading ? (
              <div className="py-12 flex flex-col items-center justify-center text-slate-400 gap-3">
                <OrbitalSpinner size="lg" tone="violet" />
                <span className="text-xs font-mono text-violet-300">
                  Calcul des attributions SHAP locales & diagnostics causaux…
                </span>
              </div>
            ) : displayedContributions.length === 0 ? (
              <EmptyState
                icon={Brain}
                title="Aucune explication SHAP disponible"
                description="Les contributions locales n'ont pas encore été calculées pour cet établissement."
                compact
              />
            ) : (
              <div className="space-y-2.5">
                {displayedContributions.map((item, idx) => {
                  const metricVal = getMetricVal(item);
                  const isPositive = metricVal >= 0;
                  const pct = Math.min(100, Math.round((Math.abs(metricVal) / maxAbs) * 100));
                  const sourceMeta = item.changeSource ? SOURCE_BADGE[item.changeSource] : null;
                  const SourceIcon = sourceMeta?.icon;
                  const hasBaseline = item.baselineValue != null;
                  const fDelta = Number(item.featureDelta ?? 0);
                  const moved = Math.abs(fDelta) > 1e-5;

                  return (
                    <div
                      key={`${item.feature}-${idx}`}
                      className="p-3.5 rounded-xl bg-[#0B1220] border border-subtle space-y-2"
                    >
                      {/* Row Top: Label + Code + Transmission Source Badge + Numeric SHAP */}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                          <span className="text-xs font-bold text-white">
                            {item.labelFr || item.feature}
                          </span>
                          <span className="text-[10px] font-mono text-slate-500">
                            {item.feature}
                          </span>
                          {sourceMeta && SourceIcon && (
                            <span
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[9px] font-mono font-semibold ${sourceMeta.className}`}
                            >
                              <SourceIcon className="w-2.5 h-2.5" />
                              {sourceMeta.label}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`font-mono tabular-nums text-xs font-bold inline-flex items-center gap-1 ${
                              isPositive ? 'text-rose-400' : 'text-emerald-400'
                            }`}
                          >
                            {isPositive ? (
                              <TrendingUp className="w-3.5 h-3.5" />
                            ) : (
                              <TrendingDown className="w-3.5 h-3.5" />
                            )}
                            {isPositive ? '+' : ''}
                            {metricVal.toFixed(4)}
                          </span>
                        </div>
                      </div>

                      {/* Row Middle: Before -> After Variable Evolution + Peer Sector Mean */}
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
                        <div className="flex flex-wrap items-center gap-1.5 text-slate-300">
                          {hasBaseline ? (
                            <>
                              <span className="px-1.5 py-0.5 rounded bg-[#142035] border border-subtle text-slate-400">
                                Avant : {fmtVal(Number(item.baselineValue), item.unit)}
                              </span>
                              <ArrowRight className="w-3 h-3 text-slate-500" />
                              <span className="px-1.5 py-0.5 rounded bg-[#142035] border border-subtle text-white font-semibold">
                                Stress : {fmtVal(Number(item.value), item.unit)}
                              </span>
                              {moved ? (
                                <span
                                  className={`px-1.5 py-0.5 rounded font-semibold ${
                                    fDelta > 0
                                      ? 'bg-amber-500/15 text-amber-300'
                                      : 'bg-sky-500/15 text-sky-300'
                                  }`}
                                >
                                  {fDelta > 0 ? '+' : ''}
                                  {fDelta.toFixed(2)} pt
                                </span>
                              ) : (
                                <span className="text-[10px] text-slate-500">0.00 pt</span>
                              )}
                            </>
                          ) : (
                            <span className="px-1.5 py-0.5 rounded bg-[#142035] border border-subtle text-slate-300">
                              val: {Number(item.value ?? 0).toFixed(3)}
                            </span>
                          )}
                        </div>

                        {item.sectorMean != null && (
                          <span className="text-[10px] text-slate-400">
                            Moy. secteur :{' '}
                            <strong className="text-slate-200">
                              {fmtVal(Number(item.sectorMean), item.unit)}
                            </strong>
                          </span>
                        )}
                      </div>

                      {/* Diverging SHAP Bar */}
                      <div className="h-2 w-full bg-[#101A2B] rounded-full border border-subtle relative flex items-center overflow-hidden">
                        <div className="w-1/2 h-full flex justify-end">
                          {!isPositive && (
                            <motion.div
                              initial={{ width: 0 }}
                              animate={{ width: `${pct}%` }}
                              transition={{
                                duration: 0.42,
                                delay: idx * 0.03,
                                ease: [0.22, 1, 0.36, 1],
                              }}
                              className="h-full bg-gradient-to-l from-emerald-500 to-teal-400 rounded-l-full"
                            />
                          )}
                        </div>
                        <div className="w-px h-full bg-slate-500/60 shrink-0 z-10" />
                        <div className="w-1/2 h-full flex justify-start">
                          {isPositive && (
                            <motion.div
                              initial={{ width: 0 }}
                              animate={{ width: `${pct}%` }}
                              transition={{
                                duration: 0.42,
                                delay: idx * 0.03,
                                ease: [0.22, 1, 0.36, 1],
                              }}
                              className="h-full bg-gradient-to-r from-amber-500 to-rose-500 rounded-r-full"
                            />
                          )}
                        </div>
                      </div>

                      {/* Causal Financial Explanation ("Pourquoi cette variable a changé comme ça ?") */}
                      {item.changeReason && (
                        <p className="text-[11px] text-slate-300 leading-relaxed bg-[#070B14]/75 border border-slate-800/80 rounded-lg px-3 py-2">
                          {item.changeReason}
                        </p>
                      )}
                    </div>
                  );
                })}

                {/* Additivity Mathematical Reconciliation Bar */}
                <div className="p-3.5 rounded-xl bg-[#070B14] border border-subtle flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-400">
                  {effectiveMode === 'shock' ? (
                    <>
                      <span>
                        Baseline : <strong className="text-slate-200">{baselineVal.toFixed(4)}</strong>
                        {'  +  '}Σ ΔSHAP :{' '}
                        <strong className={sumDisplayed >= 0 ? 'text-rose-400' : 'text-emerald-400'}>
                          {sumDisplayed >= 0 ? '+' : ''}
                          {sumDisplayed.toFixed(4)}
                        </strong>
                      </span>
                      <span>
                        Prédiction Stress :{' '}
                        <strong className="text-amber-300">{stressedVal.toFixed(4)}</strong>
                      </span>
                    </>
                  ) : (
                    <>
                      <span>
                        Base Value E[f(X)] :{' '}
                        <strong className="text-slate-200">{baseValue.toFixed(4)}</strong>
                      </span>
                      <span>
                        Sortie Modèle f(x) :{' '}
                        <strong className="text-violet-300">{predictedValue.toFixed(4)}</strong>
                      </span>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="px-6 py-3.5 border-t border-subtle bg-[#0B1220]/95 flex justify-end">
            <button
              onClick={onClose}
              className="px-4 py-2 bg-[#142035] hover:bg-[#192841] border border-subtle text-slate-200 hover:text-white rounded-lg text-xs font-semibold transition-colors"
            >
              Fermer
            </button>
          </div>
        </>
      )}
    </AnimatedModal>
  );
};
