import React, { useMemo, useState } from 'react';
import { BookOpen, ChevronDown, ChevronUp, Sigma } from 'lucide-react';
import { PortfolioStructurerResponse, StructuredAssetAllocation } from '../../api/structurer';
import { MathFormula } from '../ui/MathFormula';

interface VariableDefinition {
  symbolTex: string;
  name: React.ReactNode;
  domainTex?: string;
  domainText?: string;
  liveValue: React.ReactNode;
  accent?: 'sky' | 'emerald' | 'violet' | 'amber' | 'slate';
}

interface FormulaBlockCardProps {
  stepBadge: string;
  eqNumber: string;
  title: string;
  subtitleTagTex?: string;
  summaryTex?: string;
  equationTex: string;
  substitutionTex?: string;
  substitutionLabel?: string;
  description: React.ReactNode;
  variables: VariableDefinition[];
  accent?: 'sky' | 'emerald' | 'violet' | 'amber';
  defaultExpanded: boolean;
  globalExpandToggleKey: number;
  isDark: boolean;
}

const ACCENT_STYLES: Record<
  NonNullable<FormulaBlockCardProps['accent']>,
  {
    badge: string;
    tag: string;
    border: string;
    eqBgDark: string;
    eqBgLight: string;
    symbol: string;
  }
> = {
  sky: {
    badge: 'bg-sky-500/18 border-sky-400/40 text-sky-300',
    tag: 'bg-sky-500/12 border-sky-500/30 text-sky-300',
    border: 'border-sky-500/25',
    eqBgDark: 'bg-[#081020] border-sky-500/25',
    eqBgLight: 'bg-slate-50 border-sky-200',
    symbol: 'text-sky-300',
  },
  emerald: {
    badge: 'bg-emerald-500/18 border-emerald-400/40 text-emerald-300',
    tag: 'bg-emerald-500/12 border-emerald-500/30 text-emerald-300',
    border: 'border-emerald-500/25',
    eqBgDark: 'bg-[#071418] border-emerald-500/25',
    eqBgLight: 'bg-emerald-50/50 border-emerald-200',
    symbol: 'text-emerald-300',
  },
  violet: {
    badge: 'bg-violet-500/18 border-violet-400/40 text-violet-300',
    tag: 'bg-violet-500/12 border-violet-500/30 text-violet-300',
    border: 'border-violet-500/25',
    eqBgDark: 'bg-[#100B20] border-violet-500/25',
    eqBgLight: 'bg-violet-50/50 border-violet-200',
    symbol: 'text-violet-300',
  },
  amber: {
    badge: 'bg-amber-500/18 border-amber-400/40 text-amber-300',
    tag: 'bg-amber-500/12 border-amber-500/30 text-amber-300',
    border: 'border-amber-500/25',
    eqBgDark: 'bg-[#171107] border-amber-500/25',
    eqBgLight: 'bg-amber-50/50 border-amber-200',
    symbol: 'text-amber-300',
  },
};

const VAR_SYMBOL_COLOR: Record<NonNullable<VariableDefinition['accent']>, string> = {
  sky: 'text-sky-300',
  emerald: 'text-emerald-300',
  violet: 'text-violet-300',
  amber: 'text-amber-300',
  slate: 'text-white',
};

const fmtMathNum = (v: number, digits = 0): string => {
  const fixed = v.toFixed(digits);
  const [intPart, decPart] = fixed.split('.');
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '\\,');
  return decPart !== undefined ? `${grouped}.${decPart}` : grouped;
};

const fmtUsdPlain = (v: number): string =>
  `$${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const sanitizeTexText = (raw: string): string =>
  raw.replace('BINANCE:', '').replace(/([_&#%$])/g, '\\$1');

const topBy = (
  allocations: StructuredAssetAllocation[],
  selector: (a: StructuredAssetAllocation) => number
): StructuredAssetAllocation | null => {
  if (!allocations.length) return null;
  return allocations.reduce((best, cur) => (selector(cur) > selector(best) ? cur : best), allocations[0]);
};

const VariableTable: React.FC<{
  variables: VariableDefinition[];
  isDark: boolean;
}> = ({ variables, isDark }) => (
  <div
    className={`rounded-xl border overflow-hidden ${
      isDark ? 'border-slate-800/80 bg-[#060A13]/85' : 'border-slate-200 bg-white'
    }`}
  >
    <div
      className={`px-3 py-1.5 border-b flex items-center justify-between text-[10px] font-mono uppercase tracking-wider ${
        isDark
          ? 'border-slate-800/80 bg-[#0B1220] text-slate-400'
          : 'border-slate-200 bg-slate-50 text-slate-500'
      }`}
    >
      <span>Identification des Variables ({variables.length})</span>
      <span className="hidden sm:inline">Symbole · Rôle · Domaine · Valeur en direct</span>
    </div>
    <div className="divide-y divide-slate-800/45">
      {variables.map((v, idx) => (
        <div
          key={`${v.symbolTex}-${idx}`}
          className={`grid grid-cols-1 sm:grid-cols-12 gap-2 px-3 py-2 items-center text-[11px] ${
            isDark ? 'hover:bg-[#0E1728]/70' : 'hover:bg-slate-50/90'
          } transition-colors`}
        >
          <div className="sm:col-span-3 flex items-center">
            <span
              className={`inline-flex items-center px-2 py-0.5 rounded-md border ${
                isDark
                  ? 'bg-[#0C1424] border-slate-700/70'
                  : 'bg-slate-100 border-slate-200'
              } ${VAR_SYMBOL_COLOR[v.accent ?? 'sky']}`}
            >
              <MathFormula tex={v.symbolTex} />
            </span>
          </div>
          <div className="sm:col-span-5 text-slate-200 leading-snug">{v.name}</div>
          <div className="sm:col-span-2 text-[10px] text-slate-400 font-mono">
            {v.domainTex ? <MathFormula tex={v.domainTex} /> : v.domainText ?? '—'}
          </div>
          <div className="sm:col-span-2 sm:text-right font-mono text-[11px] font-semibold text-emerald-400 tabular-nums">
            {v.liveValue}
          </div>
        </div>
      ))}
    </div>
  </div>
);

const FormulaBlockCard: React.FC<FormulaBlockCardProps> = ({
  stepBadge,
  eqNumber,
  title,
  subtitleTagTex,
  summaryTex,
  equationTex,
  substitutionTex,
  substitutionLabel,
  description,
  variables,
  accent = 'sky',
  defaultExpanded,
  globalExpandToggleKey,
  isDark,
}) => {
  const [expanded, setExpanded] = useState<boolean>(defaultExpanded);

  React.useEffect(() => {
    setExpanded(defaultExpanded);
  }, [defaultExpanded, globalExpandToggleKey]);

  const st = ACCENT_STYLES[accent];

  return (
    <div
      className={`rounded-2xl border p-4 space-y-3 ${
        isDark ? `bg-[#070B14]/85 ${st.border}` : `bg-white ${st.border}`
      }`}
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`px-2 py-0.5 rounded-md border text-[10px] font-mono font-bold ${st.badge}`}
          >
            {stepBadge}
          </span>
          <h3 className="text-xs sm:text-sm font-bold text-white">{title}</h3>
          {subtitleTagTex && (
            <span className={`px-2 py-0.5 rounded-md border text-[11px] ${st.tag}`}>
              <MathFormula tex={subtitleTagTex} />
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {summaryTex && (
            <span className="text-[11px] font-semibold text-emerald-400 px-2 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-500/25">
              <MathFormula tex={summaryTex} />
            </span>
          )}
          <span className="text-[10px] font-mono text-slate-500">{eqNumber}</span>
        </div>
      </div>

      {/* Typeset Equation Plaque */}
      <div
        className={`rounded-xl border px-4 py-3 ${
          isDark ? st.eqBgDark : st.eqBgLight
        }`}
      >
        <div className="flex items-center gap-3">
          <div className="flex-1 min-w-0 text-white">
            <MathFormula tex={equationTex} display />
          </div>
          <span className="hidden sm:inline-block shrink-0 text-[11px] font-mono text-slate-500 select-none">
            {eqNumber}
          </span>
        </div>

        {substitutionTex && (
          <div
            className={`mt-2.5 pt-2.5 border-t ${
              isDark ? 'border-slate-800/80' : 'border-slate-200'
            }`}
          >
            {substitutionLabel && (
              <div className="text-[10px] font-mono uppercase tracking-wider text-emerald-400/90 mb-1">
                {substitutionLabel}
              </div>
            )}
            <div className="text-emerald-300 text-[0.94em]">
              <MathFormula tex={substitutionTex} display />
            </div>
          </div>
        )}
      </div>

      {/* Description */}
      <div className="text-xs text-slate-300 leading-relaxed">{description}</div>

      {/* Variable Identification Accordion / Always-visible Legend */}
      <div className="space-y-2">
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className={`inline-flex items-center gap-1.5 text-[11px] font-semibold transition-colors ${
            isDark
              ? 'text-sky-300 hover:text-sky-200'
              : 'text-sky-700 hover:text-sky-900'
          }`}
        >
          <BookOpen className="w-3.5 h-3.5" />
          <span>
            {expanded
              ? `Masquer l'identification des ${variables.length} variables`
              : `Identifier les ${variables.length} variables de cette formule`}
          </span>
          {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>

        {expanded && <VariableTable variables={variables} isDark={isDark} />}
      </div>
    </div>
  );
};

export interface StructurerMathSectionProps {
  result: PortfolioStructurerResponse;
  isDark: boolean;
}

export const StructurerMathSection: React.FC<StructurerMathSectionProps> = ({
  result,
  isDark,
}) => {
  const [expandAllVariables, setExpandAllVariables] = useState<boolean>(true);
  const [toggleNonce, setToggleNonce] = useState<number>(0);

  const nAssets = result.allocations.length;
  const obsDays = result.observationDays;
  const alpha = result.alphaGmv;
  const beta = result.betaErc;
  const gamma = result.gammaCvar;
  const lambda = result.lambdaIdd;
  const delta = result.shrinkageDelta;
  const minCashDec = result.minCashFloorPct / 100;
  const maxRiskyCap = Math.max(0, 1 - minCashDec);
  const rawCvarPct = result.rawEnsembleCvar95Pct;
  const maxLossPct = result.maxAcceptableTailLossPct;
  const kShock = result.shockMultiplier;
  const theta = result.thetaRisky;
  const cashPct = result.cashShieldPct;
  const maxAssetPct = result.maxSingleAssetWeightPct;

  const { topGmv, topErc, topCvar, topIdd, topFinal, topAllocLatex } = useMemo(() => {
    const tGmv = topBy(result.allocations, (a) => a.gmvWeightPct);
    const tErc = topBy(result.allocations, (a) => a.ercWeightPct);
    const tCvar = topBy(result.allocations, (a) => a.minCvarWeightPct);
    const tIdd = topBy(result.allocations, (a) => a.iddWeightPct);
    const tFinal = topBy(result.allocations, (a) => a.finalWeightPct);

    const visibleTerms = result.allocations.slice(0, 4).map(
      (a) => `${a.finalWeightPct.toFixed(1)}\\%\\,\\mathbf{e}_{\\text{${sanitizeTexText(a.symbol)}}}`
    );
    if (result.allocations.length > 4) {
      const restPct = result.allocations
        .slice(4)
        .reduce((acc, a) => acc + a.finalWeightPct, 0);
      visibleTerms.push(`${restPct.toFixed(1)}\\%\\,\\mathbf{e}_{\\text{autres}}`);
    }
    const allocTex =
      `\\mathbf{w}^* = ${cashPct.toFixed(1)}\\%\\,\\mathbf{e}_{\\mathrm{cash}}` +
      (visibleTerms.length > 0 ? ` + ${visibleTerms.join(' + ')}` : '');

    return {
      topGmv: tGmv,
      topErc: tErc,
      topCvar: tCvar,
      topIdd: tIdd,
      topFinal: tFinal,
      topAllocLatex: allocTex,
    };
  }, [result.allocations, cashPct]);

  const handleToggleAll = () => {
    setExpandAllVariables((prev) => !prev);
    setToggleNonce((n) => n + 1);
  };

  const cppiRatioValue =
    rawCvarPct > 1e-6 ? maxLossPct / (rawCvarPct * kShock) : maxRiskyCap;

  const masterSubstitutionTex = `\\mathbf{w}^* = ${theta.toFixed(4)}\\,\\Bigl(${alpha.toFixed(2)}\\,\\mathbf{w}_{\\mathrm{GMV}} + ${beta.toFixed(2)}\\,\\mathbf{w}_{\\mathrm{ERC}} + ${gamma.toFixed(2)}\\,\\mathbf{w}_{\\mathrm{CVaR}} + ${lambda.toFixed(2)}\\,\\mathbf{w}_{\\mathrm{IDD}}\\Bigr) + ${(cashPct / 100).toFixed(4)}\\,\\mathbf{e}_{\\mathrm{cash}}`;

  const masterCppiSubTex = `\\theta_{\\mathrm{risky}} = \\max\\!\\left(0.05,\\;\\min\\!\\left(${maxRiskyCap.toFixed(2)},\\;\\frac{${maxLossPct.toFixed(2)}\\%}{${rawCvarPct.toFixed(2)}\\% \\times ${kShock.toFixed(2)}}\\right)\\right) = ${theta.toFixed(4)} \\;\\Longrightarrow\\; w_{\\mathrm{cash}}^* = ${cashPct.toFixed(2)}\\%\\;\\bigl(\\$${fmtMathNum(result.cashShieldAmount)}\\bigr)`;

  return (
    <div className="workstation-panel rounded-2xl p-5 space-y-5">
      {/* Section Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <span className="text-[10px] font-mono uppercase tracking-wider text-emerald-400 font-bold inline-flex items-center gap-1.5">
            <Sigma className="w-3.5 h-3.5" />
            Modèle Mathématique Complet · HDSF (Hybrid Downside Shield Formula)
          </span>
          <h2 className="text-base font-bold text-white mt-0.5">
            Formules Mathématiques, Descriptions & Identification des Variables
          </h2>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Chaque équation ci-dessous est évaluée en temps réel sur vos{' '}
            <strong className="text-slate-200">{nAssets} actifs</strong> ({obsDays} séances) avec
            l’identification complète de chaque symbole.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="px-3 py-1.5 rounded-xl bg-[#070B14] border border-subtle text-xs text-slate-200">
            <MathFormula
              tex={`\\theta_{\\mathrm{risky}} = ${theta.toFixed(4)} \\quad\\cdot\\quad k_{\\mathrm{shock}} = ${kShock.toFixed(2)}\\times \\quad\\cdot\\quad N = ${nAssets}`}
            />
          </div>
          <button
            type="button"
            onClick={handleToggleAll}
            className="px-3 py-1.5 rounded-xl bg-[#101A2B] hover:bg-[#192841] border border-subtle text-[11px] font-semibold text-sky-300 inline-flex items-center gap-1.5 transition-colors"
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>{expandAllVariables ? 'Replier les légendes' : 'Tout déplier'}</span>
          </button>
        </div>
      </div>

      {/* =================================================================== */}
      {/* EQUATION (1) — MASTER FORMULA                                       */}
      {/* =================================================================== */}
      <div
        className={`rounded-2xl border p-4 sm:p-5 space-y-4 ${
          isDark
            ? 'bg-gradient-to-br from-[#070E1E] via-[#0B162C] to-[#07111F] border-sky-500/35'
            : 'bg-gradient-to-br from-sky-50/70 via-white to-emerald-50/40 border-sky-300'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-md bg-sky-500/20 border border-sky-400/40 text-sky-300 text-[10px] font-mono font-bold uppercase">
              Équation Maîtresse
            </span>
            <h3 className="text-sm font-bold text-white">
              Allocation Optimale Hybride Anti-Pertes (HDSF)
            </h3>
          </div>
          <span className="text-[11px] font-mono text-sky-300">(1)</span>
        </div>

        <div
          className={`rounded-xl border px-4 py-3.5 space-y-3 ${
            isDark
              ? 'bg-[#060B17]/95 border-sky-500/30'
              : 'bg-white border-sky-200'
          }`}
        >
          <div className="text-white">
            <MathFormula
              display
              tex="\mathbf{w}^* = \bigl(1 - w_{\mathrm{cash}}^*\bigr)\,\Bigl(\alpha\,\mathbf{w}_{\mathrm{GMV}} + \beta\,\mathbf{w}_{\mathrm{ERC}} + \gamma\,\mathbf{w}_{\mathrm{CVaR}} + \lambda\,\mathbf{w}_{\mathrm{IDD}}\Bigr) + w_{\mathrm{cash}}^*\,\mathbf{e}_{\mathrm{cash}}"
            />
          </div>

          <div
            className={`pt-3 border-t space-y-1.5 ${
              isDark ? 'border-slate-800/80' : 'border-slate-200'
            }`}
          >
            <div className="text-[10px] font-mono uppercase tracking-wider text-emerald-400">
              Application numérique en direct sur votre portefeuille ({fmtUsdPlain(result.totalCapital)})
            </div>
            <div className="text-sky-200 text-[0.93em]">
              <MathFormula display tex={masterSubstitutionTex} />
            </div>
            <div className="text-emerald-300 text-[0.92em]">
              <MathFormula display tex={masterCppiSubTex} />
            </div>
          </div>
        </div>

        <p className="text-xs text-slate-300 leading-relaxed">
          <strong className="text-white">Description :</strong> L’équation maîtresse fusionne quatre
          moteurs quantitatifs complémentaires (variance minimale, parité de risque d’Euler,
          minimisation des pertes extrêmes <MathFormula tex="\operatorname{CVaR}_{95\%}" /> et
          parité inverse drawdown) en une poche risquée convexe, puis ajuste son exposition globale
          par le facteur de sécurité <MathFormula tex="\theta_{\mathrm{risky}} = 1 - w_{\mathrm{cash}}^*" />{' '}
          afin de contenir la perte journalière extrême sous votre plafond{' '}
          <MathFormula tex="L_{\max}" className="text-emerald-300" />.
        </p>

        <VariableTable
          isDark={isDark}
          variables={[
            {
              symbolTex: '\\mathbf{w}^*',
              name: 'Vecteur d’allocation finale optimale du portefeuille (actifs risqués + liquidités)',
              domainTex: '\\sum_i w_i^* + w_{\\mathrm{cash}}^* = 1',
              liveValue: `${nAssets} actifs + Cash`,
              accent: 'sky',
            },
            {
              symbolTex: 'w_{\\mathrm{cash}}^*',
              name: 'Part du capital placée dans le bouclier de liquidités sans risque (volatilité nulle)',
              domainTex: '[w_{\\mathrm{cash},\\min},\\; 0.95]',
              liveValue: `${cashPct.toFixed(2)}% (${fmtUsdPlain(result.cashShieldAmount)})`,
              accent: 'amber',
            },
            {
              symbolTex: '\\theta_{\\mathrm{risky}}',
              name: (
                <>
                  Facteur d’exposition totale aux actifs risqués, égal à{' '}
                  <MathFormula tex="1 - w_{\mathrm{cash}}^*" />
                </>
              ),
              domainTex: '[0.05,\\; 1 - w_{\\mathrm{cash},\\min}]',
              liveValue: `${theta.toFixed(4)} (${(theta * 100).toFixed(2)}%)`,
              accent: 'emerald',
            },
            {
              symbolTex: '\\alpha,\\,\\beta,\\,\\gamma,\\,\\lambda',
              name: 'Coefficients de pondération stratégique des 4 moteurs (GMV, ERC, CVaR, IDD)',
              domainTex: '\\ge 0,\\; \\sum = 1',
              liveValue: `${alpha.toFixed(2)} / ${beta.toFixed(2)} / ${gamma.toFixed(2)} / ${lambda.toFixed(2)}`,
              accent: 'violet',
            },
            {
              symbolTex: '\\mathbf{w}_{\\mathrm{GMV}},\\,\\mathbf{w}_{\\mathrm{ERC}},\\,\\mathbf{w}_{\\mathrm{CVaR}},\\,\\mathbf{w}_{\\mathrm{IDD}}',
              name: 'Vecteurs de poids optimaux issus de chacun des 4 algorithmes sur le simplexe plafonné',
              domainTex: '\\Delta_{\\mathrm{cap}} \\subset \\mathbb{R}^N',
              liveValue: `N = ${nAssets} actifs`,
              accent: 'sky',
            },
            {
              symbolTex: '\\mathbf{e}_{\\mathrm{cash}}',
              name: 'Vecteur unitaire représentant la réserve monétaire sans risque (bêta = 0, drawdown = 0)',
              domainText: 'Actif sans risque',
              liveValue: `${fmtUsdPlain(result.cashShieldAmount)}`,
              accent: 'slate',
            },
          ]}
        />
      </div>

      {/* =================================================================== */}
      {/* STEP 1 — LEDOIT-WOLF COVARIANCE SHRINKAGE                           */}
      {/* =================================================================== */}
      <FormulaBlockCard
        stepBadge="Étape 1"
        eqNumber="(2)"
        title="Régularisation de la Matrice de Covariance (Ledoit-Wolf)"
        subtitleTagTex="\boldsymbol{\Sigma}_{\mathrm{shrunk}}"
        summaryTex={`\\delta = ${delta.toFixed(2)}`}
        equationTex="\boldsymbol{\Sigma}_{\mathrm{shrunk}} = (1 - \delta)\,\boldsymbol{\Sigma}_{\mathrm{sample}} + \delta\,\operatorname{diag}\!\bigl(\boldsymbol{\Sigma}_{\mathrm{sample}}\bigr), \qquad \bigl(\boldsymbol{\Sigma}_{\mathrm{sample}}\bigr)_{ij} = \frac{1}{T - 1}\sum_{t=1}^{T}\bigl(r_{i,t} - \bar{r}_i\bigr)\bigl(r_{j,t} - \bar{r}_j\bigr)"
        substitutionLabel="Paramétrage actif"
        substitutionTex={`\\boldsymbol{\Sigma}_{\\mathrm{shrunk}} = ${(1 - delta).toFixed(2)}\\,\\boldsymbol{\Sigma}_{\\mathrm{sample}} + ${delta.toFixed(2)}\\,\\operatorname{diag}\\!\\bigl(\\boldsymbol{\Sigma}_{\\mathrm{sample}}\\bigr) \\qquad (N = ${nAssets},\\; T = ${obsDays}\\text{ j})`}
        description={
          <>
            <strong className="text-white">Description :</strong> Une matrice de covariance empirique
            calculée sur un historique fini comporte du bruit d’échantillonnage qui peut fausser les
            corrélations et concentrer le portefeuille sur un seul actif. La contraction de
            Ledoit-Wolf réduit les covariances hors diagonale d’un facteur{' '}
            <MathFormula tex="(1 - \delta)" /> tout en conservant exactement les variances individuelles{' '}
            <MathFormula tex="\sigma_i^2" /> sur la diagonale, rendant l’optimisation robuste.
          </>
        }
        variables={[
          {
            symbolTex: '\\boldsymbol{\\Sigma}_{\\mathrm{shrunk}}',
            name: 'Matrice de covariance régularisée (utilisée par les moteurs GMV et ERC)',
            domainTex: '\\mathbb{R}^{N \\times N}',
            liveValue: `${nAssets} × ${nAssets}`,
            accent: 'violet',
          },
          {
            symbolTex: '\\boldsymbol{\\Sigma}_{\\mathrm{sample}}',
            name: 'Matrice de covariance empirique des rendements journaliers des actifs',
            domainTex: '\\mathbb{R}^{N \\times N}',
            liveValue: `Estimée sur ${obsDays} j`,
            accent: 'sky',
          },
          {
            symbolTex: '\\delta',
            name: 'Coefficient d’intensité de contraction (shrinkage) vers la matrice diagonale',
            domainTex: '\\delta \\in [0,\\; 0.70]',
            liveValue: `${delta.toFixed(2)} (${(delta * 100).toFixed(0)}%)`,
            accent: 'violet',
          },
          {
            symbolTex: '\\operatorname{diag}(\\boldsymbol{\\Sigma}_{\\mathrm{sample}})',
            name: (
              <>
                Matrice diagonale ne conservant que les variances individuelles{' '}
                <MathFormula tex="\sigma_i^2" /> (corrélations mises à 0)
              </>
            ),
            domainTex: '\\mathbb{R}^{N \\times N}',
            liveValue: 'Diagonale pure',
            accent: 'slate',
          },
          {
            symbolTex: 'r_{i,t},\\; \\bar{r}_i',
            name: 'Rendement journalier de l’actif i à la séance t et sa moyenne empirique sur T séances',
            domainText: '% / jour',
            liveValue: `T = ${obsDays} séances`,
            accent: 'emerald',
          },
        ]}
        accent="violet"
        defaultExpanded={expandAllVariables}
        globalExpandToggleKey={toggleNonce}
        isDark={isDark}
      />

      {/* =================================================================== */}
      {/* STEP 2 — THE 4 ANTI-LOSS OPTIMIZATION ENGINES                       */}
      {/* =================================================================== */}
      <div
        className={`rounded-2xl border p-4 space-y-4 ${
          isDark
            ? 'bg-[#070B14]/70 border-slate-700/60'
            : 'bg-slate-50/70 border-slate-200'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2 py-0.5 rounded-md bg-sky-500/20 border border-sky-400/40 text-sky-300 text-[10px] font-mono font-bold">
              Étape 2
            </span>
            <h3 className="text-sm font-bold text-white">
              Les 4 Moteurs d’Optimisation Anti-Pertes (Simplexe Plafonné)
            </h3>
          </div>
          <span className="text-[11px] font-semibold text-amber-300 px-2 py-0.5 rounded-md bg-amber-500/10 border border-amber-500/25">
            <MathFormula tex={`w_i \\in \\bigl[0,\\; ${maxAssetPct.toFixed(0)}\\%\\bigr]`} />
          </span>
        </div>

        {/* Capped Probability Simplex Definition Eq (3) */}
        <div
          className={`rounded-xl border px-4 py-3 space-y-2 ${
            isDark ? 'bg-[#0B1220] border-slate-700/70' : 'bg-white border-slate-200'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-mono uppercase tracking-wider text-amber-300 font-bold">
              Domaine Admissible Commun — Simplexe Probabiliste Plafonné (Long-Only)
            </span>
            <span className="text-[10px] font-mono text-slate-500">(3)</span>
          </div>
          <div className="text-white">
            <MathFormula
              display
              tex="\Delta_{\mathrm{cap}} = \left\{\mathbf{w} \in \mathbb{R}^{N} \;\middle|\; \sum_{i=1}^{N} w_i = 1, \quad 0 \le w_i \le w_{\max}, \quad \forall\, i \in \{1,\dots,N\}\right\}"
            />
          </div>
          <p className="text-[11px] text-slate-400">
            Aucun levier ni vente à découvert (<MathFormula tex="w_i \ge 0" />), somme exacte à{' '}
            <MathFormula tex="100\%" /> sur la poche risquée, et aucune ligne ne peut dépasser le
            plafond individuel{' '}
            <MathFormula tex={`w_{\\max} = ${maxAssetPct.toFixed(0)}\\%`} className="text-amber-300" />.
          </p>
        </div>

        {/* (3a) GMV */}
        <FormulaBlockCard
          stepBadge="Moteur 2a · GMV"
          eqNumber="(3a)"
          title="Minimum Variance Globale (Markowitz Régularisé)"
          subtitleTagTex={`\\alpha = ${(alpha * 100).toFixed(0)}\\%`}
          summaryTex={
            topGmv
              ? `\\text{Top : ${sanitizeTexText(topGmv.symbol)}} = ${topGmv.gmvWeightPct.toFixed(1)}\\%`
              : undefined
          }
          equationTex="\mathbf{w}_{\mathrm{GMV}} = \arg\min_{\mathbf{w} \in \Delta_{\mathrm{cap}}}\;\frac{1}{2}\,\mathbf{w}^{\top}\,\boldsymbol{\Sigma}_{\mathrm{shrunk}}\,\mathbf{w}"
          description={
            <>
              <strong className="text-white">Description :</strong> Détermine la combinaison d’actifs
              qui minimise la variance globale journalière du portefeuille{' '}
              <MathFormula tex="\sigma_p^2 = \mathbf{w}^{\top}\boldsymbol{\Sigma}_{\mathrm{shrunk}}\mathbf{w}" />{' '}
              par descente de gradient projetée sur <MathFormula tex="\Delta_{\mathrm{cap}}" />. Ce
              moteur privilégie les titres peu volatils et faiblement corrélés entre eux (obligations,
              or, devises) pour écraser les fluctuations globales.
            </>
          }
          variables={[
            {
              symbolTex: '\\mathbf{w}_{\\mathrm{GMV}}',
              name: 'Vecteur optimal de poids minimisant la variance globale du portefeuille',
              domainTex: '\\Delta_{\\mathrm{cap}}',
              liveValue: topGmv ? `Top: ${topGmv.symbol} (${topGmv.gmvWeightPct.toFixed(1)}%)` : '—',
              accent: 'sky',
            },
            {
              symbolTex: '\\mathbf{w}^{\\top}\\boldsymbol{\\Sigma}_{\\mathrm{shrunk}}\\mathbf{w}',
              name: (
                <>
                  Forme quadratique mesurant la variance journalière totale du portefeuille (
                  <MathFormula tex="\sigma_p^2" />)
                </>
              ),
              domainTex: '\\ge 0',
              liveValue: `Vol finale ${result.structuredMetrics.annualVolatilityPct.toFixed(2)}%/an`,
              accent: 'sky',
            },
            {
              symbolTex: '\\Delta_{\\mathrm{cap}}',
              name: 'Simplexe probabiliste plafonné garantissant diversification et absence de levier',
              domainTex: '0 \\le w_i \\le w_{\\max}',
              liveValue: <MathFormula tex={`w_{\\max} = ${maxAssetPct.toFixed(0)}\\%`} />,
              accent: 'amber',
            },
          ]}
          accent="sky"
          defaultExpanded={expandAllVariables}
          globalExpandToggleKey={toggleNonce}
          isDark={isDark}
        />

        {/* (3b) ERC */}
        <FormulaBlockCard
          stepBadge="Moteur 2b · ERC"
          eqNumber="(3b)"
          title="Equal Risk Contribution — Parité de Risque d’Euler"
          subtitleTagTex={`\\beta = ${(beta * 100).toFixed(0)}\\%`}
          summaryTex={
            nAssets > 0
              ? `\\text{Budget / actif} = ${(100 / nAssets).toFixed(1)}\\%`
              : undefined
          }
          equationTex="\mathrm{RC}_i(\mathbf{w}) = w_i\,\frac{\bigl(\boldsymbol{\Sigma}_{\mathrm{shrunk}}\mathbf{w}\bigr)_i}{\sigma_p} = \frac{\sigma_p}{N} \;\;\Longleftrightarrow\;\; w_i\,\bigl(\boldsymbol{\Sigma}_{\mathrm{shrunk}}\mathbf{w}\bigr)_i = \frac{\sigma_p^2}{N}, \qquad \forall\, i \in \{1,\dots,N\}"
          description={
            <>
              <strong className="text-white">Description :</strong> D’après le théorème d’Euler pour
              les fonctions homogènes de degré 1, la volatilité totale se décompose exactement en{' '}
              <MathFormula tex="\sigma_p = \sum_{i=1}^{N}\mathrm{RC}_i(\mathbf{w})" />. Ce moteur
              équilibre les poids afin que chaque actif apporte strictement la même part{' '}
              <MathFormula tex="1/N" /> du risque total, empêchant les actifs volatils (tech, crypto)
              de monopoliser le risque.
            </>
          }
          variables={[
            {
              symbolTex: '\\mathrm{RC}_i(\\mathbf{w})',
              name: 'Contribution marginale au risque de l’actif i (part de volatilité attribuable à i)',
              domainTex: '\\sum_{i=1}^N \\mathrm{RC}_i = \\sigma_p',
              liveValue: `Cible: ${(100 / Math.max(1, nAssets)).toFixed(1)}% / actif`,
              accent: 'violet',
            },
            {
              symbolTex: '(\\boldsymbol{\\Sigma}_{\\mathrm{shrunk}}\\mathbf{w})_i',
              name: 'Covariance marginale entre l’actif i et l’ensemble du portefeuille',
              domainTex: '\\operatorname{Cov}(r_i, r_p)',
              liveValue: topErc ? `Top ERC: ${topErc.symbol} (${topErc.ercWeightPct.toFixed(1)}%)` : '—',
              accent: 'violet',
            },
            {
              symbolTex: '\\sigma_p',
              name: (
                <>
                  Volatilité (écart-type) globale du portefeuille :{' '}
                  <MathFormula tex="\sqrt{\mathbf{w}^{\top}\boldsymbol{\Sigma}_{\mathrm{shrunk}}\mathbf{w}}" />
                </>
              ),
              domainTex: '\\sigma_p > 0',
              liveValue: `${result.structuredMetrics.annualVolatilityPct.toFixed(2)}% annualisée`,
              accent: 'sky',
            },
            {
              symbolTex: 'N',
              name: 'Nombre total d’actifs risqués sélectionnés dans l’univers',
              domainTex: 'N \\in \\mathbb{N}^*,\\; N \\ge 2',
              liveValue: `${nAssets} actifs`,
              accent: 'slate',
            },
          ]}
          accent="violet"
          defaultExpanded={expandAllVariables}
          globalExpandToggleKey={toggleNonce}
          isDark={isDark}
        />

        {/* (3c) Min-CVaR 95% */}
        <FormulaBlockCard
          stepBadge="Moteur 2c · Min-CVaR"
          eqNumber="(3c)"
          title="Minimisation de la Perte Extrême CVaR 95% (Rockafellar-Uryasev)"
          subtitleTagTex={`\\gamma = ${(gamma * 100).toFixed(0)}\\%`}
          summaryTex={`\\operatorname{CVaR}_{95\\%} = -${result.structuredMetrics.cvar95Pct.toFixed(2)}\\%`}
          equationTex="\mathbf{w}_{\mathrm{CVaR}} = \arg\min_{\mathbf{w} \in \Delta_{\mathrm{cap}}}\left[\min_{\zeta \in \mathbb{R}}\left\{\zeta + \frac{1}{(1 - c)\,T}\sum_{t=1}^{T}\max\!\bigl(0,\; -\mathbf{w}^{\top}\mathbf{r}_t - \zeta\bigr)\right\} + 0.15\,\sigma_p^{-}\right]"
          description={
            <>
              <strong className="text-white">Description :</strong> Contrairement à la variance qui
              pénalise aussi les hausses, la formulation convexe de Rockafellar-Uryasev attaque
              uniquement la queue gauche des rendements : elle minimise l’Expected Shortfall{' '}
              <MathFormula tex="\operatorname{CVaR}_{95\%}" /> (perte moyenne lors des pires{' '}
              <MathFormula tex="5\%" /> des journées de crise), renforcé par une pénalité sur la
              semi-déviation baissière <MathFormula tex="\sigma_p^{-}" />.
            </>
          }
          variables={[
            {
              symbolTex: 'c',
              name: 'Niveau de confiance statistique définissant la queue extrême des pertes (1 − c = 5%)',
              domainTex: 'c = 0.95',
              liveValue: '95% (pires 5% des séances)',
              accent: 'emerald',
            },
            {
              symbolTex: '\\zeta',
              name: (
                <>
                  Variable auxiliaire de Rockafellar-Uryasev (à l’optimum,{' '}
                  <MathFormula tex="\zeta^*" /> coïncide avec la{' '}
                  <MathFormula tex="\mathrm{VaR}_{95\%}" />)
                </>
              ),
              domainTex: '\\zeta \\in \\mathbb{R}',
              liveValue: `VaR 95% = -${result.structuredMetrics.var95Pct.toFixed(2)}%`,
              accent: 'emerald',
            },
            {
              symbolTex: '-\\mathbf{w}^{\\top}\\mathbf{r}_t',
              name: 'Perte journalière réalisée par le portefeuille à la séance historique t',
              domainTex: '\\mathbf{r}_t \\in \\mathbb{R}^N',
              liveValue: `T = ${obsDays} scénarios`,
              accent: 'sky',
            },
            {
              symbolTex: '\\sigma_p^{-}',
              name: (
                <>
                  Semi-déviation baissière du portefeuille :{' '}
                  <MathFormula tex="\sqrt{\frac{1}{T}\sum_{t=1}^{T}\min(0,\,\mathbf{w}^{\top}\mathbf{r}_t)^2}" />
                </>
              ),
              domainTex: '\\sigma_p^{-} \\ge 0',
              liveValue: `${result.structuredMetrics.downsideDeviationPct.toFixed(2)}% / an`,
              accent: 'amber',
            },
            {
              symbolTex: '\\mathbf{w}_{\\mathrm{CVaR}}',
              name: 'Vecteur optimal minimisant la perte extrême moyenne en scénario de crise',
              domainTex: '\\Delta_{\\mathrm{cap}}',
              liveValue: topCvar ? `Top: ${topCvar.symbol} (${topCvar.minCvarWeightPct.toFixed(1)}%)` : '—',
              accent: 'emerald',
            },
          ]}
          accent="emerald"
          defaultExpanded={expandAllVariables}
          globalExpandToggleKey={toggleNonce}
          isDark={isDark}
        />

        {/* (3d) Inverse Drawdown & Beta */}
        <FormulaBlockCard
          stepBadge="Moteur 2d · IDD"
          eqNumber="(3d)"
          title="Parité Inverse Drawdown, Semi-Volatilité & Bêta Baissier"
          subtitleTagTex={`\\lambda = ${(lambda * 100).toFixed(0)}\\%`}
          summaryTex={
            topIdd
              ? `\\text{Top : ${sanitizeTexText(topIdd.symbol)}} = ${topIdd.iddWeightPct.toFixed(1)}\\%`
              : undefined
          }
          equationTex="\tilde{w}_{\mathrm{IDD},i} = \frac{1}{\sigma_i^{-} \cdot \bigl(1 + \mathrm{MDD}_i\bigr) \cdot \bigl(1 + 0.5\,\max(0,\;\beta_i)\bigr)}, \qquad \mathbf{w}_{\mathrm{IDD}} = \Pi_{\Delta_{\mathrm{cap}}}\!\left(\frac{\tilde{\mathbf{w}}_{\mathrm{IDD}}}{\sum_{j=1}^{N}\tilde{w}_{\mathrm{IDD},j}}\right)"
          description={
            <>
              <strong className="text-white">Description :</strong> Attribue un poids inversement
              proportionnel à trois vulnérabilités baissières : la volatilité uniquement négative{' '}
              <MathFormula tex="\sigma_i^{-}" />, la profondeur du pire creux historique{' '}
              <MathFormula tex="\mathrm{MDD}_i" /> et la sensibilité positive aux krachs actions{' '}
              <MathFormula tex="\beta_i" />. Les actifs défensifs à bêta nul ou négatif (or, bons du
              Trésor) reçoivent ainsi une prime de protection.
            </>
          }
          variables={[
            {
              symbolTex: '\\sigma_i^{-}',
              name: 'Semi-déviation baissière journalière de l’actif i (volatilité des séances négatives uniquement)',
              domainTex: '\\sigma_i^{-} \\ge 10^{-4}',
              liveValue: topIdd ? `${topIdd.symbol}: ${topIdd.downsideDevPct.toFixed(1)}%/an` : '—',
              accent: 'amber',
            },
            {
              symbolTex: '\\mathrm{MDD}_i',
              name: 'Maximum Drawdown historique de l’actif i : perte maximale entre un pic et le creux suivant',
              domainTex: '\\mathrm{MDD}_i \\in [0, 1]',
              liveValue: topIdd ? `${topIdd.symbol}: -${topIdd.assetMaxDrawdownPct.toFixed(1)}%` : '—',
              accent: 'amber',
            },
            {
              symbolTex: '\\beta_i',
              name: (
                <>
                  Bêta de marché de l’actif <MathFormula tex="i" /> face au benchmark SPY :{' '}
                  <MathFormula tex="\frac{\operatorname{Cov}(r_i,\,r_{\mathrm{SPY}})}{\operatorname{Var}(r_{\mathrm{SPY}})}" />
                </>
              ),
              domainTex: '\\beta_i \\in \\mathbb{R}',
              liveValue: topIdd ? (
                <span>
                  {topIdd.symbol}: <MathFormula tex={`\\beta = ${topIdd.betaVsSpy.toFixed(2)}`} />
                </span>
              ) : (
                '—'
              ),
              accent: 'sky',
            },
            {
              symbolTex: '\\Pi_{\\Delta_{\\mathrm{cap}}}(\\cdot)',
              name: 'Projection euclidienne exacte sur le simplexe plafonné via multiplicateur de Lagrange',
              domainTex: '\\mathbb{R}^N \\to \\Delta_{\\mathrm{cap}}',
              liveValue: `Plafond ${maxAssetPct.toFixed(0)}%`,
              accent: 'slate',
            },
          ]}
          accent="amber"
          defaultExpanded={expandAllVariables}
          globalExpandToggleKey={toggleNonce}
          isDark={isDark}
        />
      </div>

      {/* =================================================================== */}
      {/* STEP 3 — CONVEX HYBRID SYNTHESIS                                    */}
      {/* =================================================================== */}
      <FormulaBlockCard
        stepBadge="Étape 3"
        eqNumber="(4)"
        title="Synthèse Convexe Hybride Multi-Modèles"
        subtitleTagTex="\mathbf{w}_{\mathrm{ens}}"
        summaryTex={`\\alpha=${alpha.toFixed(2)}\\;\\cdot\\;\\beta=${beta.toFixed(2)}\\;\\cdot\\;\\gamma=${gamma.toFixed(2)}\\;\\cdot\\;\\lambda=${lambda.toFixed(2)}`}
        equationTex="\mathbf{w}_{\mathrm{ens}} = \alpha\,\mathbf{w}_{\mathrm{GMV}} + \beta\,\mathbf{w}_{\mathrm{ERC}} + \gamma\,\mathbf{w}_{\mathrm{CVaR}} + \lambda\,\mathbf{w}_{\mathrm{IDD}}, \qquad \alpha + \beta + \gamma + \lambda = 1"
        substitutionLabel="Combinaison active des 4 moteurs"
        substitutionTex={`\\mathbf{w}_{\\mathrm{ens}} = ${alpha.toFixed(2)}\\,\\mathbf{w}_{\\mathrm{GMV}} + ${beta.toFixed(2)}\\,\\mathbf{w}_{\\mathrm{ERC}} + ${gamma.toFixed(2)}\\,\\mathbf{w}_{\\mathrm{CVaR}} + ${lambda.toFixed(2)}\\,\\mathbf{w}_{\\mathrm{IDD}} \\;\\Longrightarrow\\; \\operatorname{CVaR}_{95\\%}(\\mathbf{w}_{\\mathrm{ens}}) = ${rawCvarPct.toFixed(2)}\\%`}
        description={
          <>
            <strong className="text-white">Description :</strong> Fusionne linéairement les quatre
            vecteurs optimaux selon vos curseurs stratégiques normalisés. Comme le simplexe plafonné{' '}
            <MathFormula tex="\Delta_{\mathrm{cap}}" /> est un ensemble convexe, toute combinaison
            convexe <MathFormula tex="\mathbf{w}_{\mathrm{ens}}" /> respecte automatiquement toutes
            les contraintes de diversification et limite le risque de sur-apprentissage d’un modèle
            isolé.
          </>
        }
        variables={[
          {
            symbolTex: '\\mathbf{w}_{\\mathrm{ens}}',
            name: 'Vecteur d’allocation hybride de la poche risquée (avant application du bouclier liquidités)',
            domainTex: '\\mathbf{w}_{\\mathrm{ens}} \\in \\Delta_{\\mathrm{cap}}',
            liveValue: `CVaR brute = ${rawCvarPct.toFixed(2)}%/j`,
            accent: 'sky',
          },
          {
            symbolTex: '\\alpha',
            name: 'Poids stratégique accordé au moteur Minimum Variance (GMV)',
            domainTex: '[0, 1]',
            liveValue: `${(alpha * 100).toFixed(0)}% (${alpha.toFixed(2)})`,
            accent: 'sky',
          },
          {
            symbolTex: '\\beta',
            name: 'Poids stratégique accordé au moteur Parité de Risque d’Euler (ERC)',
            domainTex: '[0, 1]',
            liveValue: `${(beta * 100).toFixed(0)}% (${beta.toFixed(2)})`,
            accent: 'violet',
          },
          {
            symbolTex: '\\gamma',
            name: 'Poids stratégique accordé au moteur Minimisation des Pertes Extrêmes (CVaR 95%)',
            domainTex: '[0, 1]',
            liveValue: `${(gamma * 100).toFixed(0)}% (${gamma.toFixed(2)})`,
            accent: 'emerald',
          },
          {
            symbolTex: '\\lambda',
            name: 'Poids stratégique accordé au moteur Parité Inverse Drawdown & Bêta (IDD)',
            domainTex: '[0, 1]',
            liveValue: `${(lambda * 100).toFixed(0)}% (${lambda.toFixed(2)})`,
            accent: 'amber',
          },
        ]}
        accent="sky"
        defaultExpanded={expandAllVariables}
        globalExpandToggleKey={toggleNonce}
        isDark={isDark}
      />

      {/* =================================================================== */}
      {/* STEP 4 — DYNAMIC CPPI LIQUIDITY SHIELD                              */}
      {/* =================================================================== */}
      <FormulaBlockCard
        stepBadge="Étape 4"
        eqNumber="(5)"
        title="Bouclier Dynamique de Liquidités (CPPI Loss Guard)"
        subtitleTagTex="w_{\mathrm{cash}}^*"
        summaryTex={`\\theta_{\\mathrm{risky}} = ${(theta * 100).toFixed(1)}\\%,\\; w_{\\mathrm{cash}}^* = ${cashPct.toFixed(1)}\\%`}
        equationTex="\theta_{\mathrm{risky}} = \max\!\left(0.05,\;\min\!\left(1 - w_{\mathrm{cash},\min},\;\frac{L_{\max}}{\operatorname{CVaR}_{95\%}(\mathbf{w}_{\mathrm{ens}})\cdot k_{\mathrm{shock}}}\right)\right), \qquad w_{\mathrm{cash}}^* = 1 - \theta_{\mathrm{risky}}"
        substitutionLabel="Calcul du bouclier CPPI en direct"
        substitutionTex={`\\theta_{\\mathrm{risky}} = \\max\\!\\left(0.05,\\;\\min\\!\\left(${maxRiskyCap.toFixed(2)},\\;\\frac{${maxLossPct.toFixed(2)}\\%}{${rawCvarPct.toFixed(2)}\\% \\times ${kShock.toFixed(2)}}\\right)\\right) = \\min\\!\\left(${maxRiskyCap.toFixed(2)},\\;${cppiRatioValue.toFixed(4)}\\right) = ${theta.toFixed(4)} \\;\\Longrightarrow\\; w_{\\mathrm{cash}}^* = ${cashPct.toFixed(2)}\\%`}
        description={
          <>
            <strong className="text-white">Description :</strong> Ce garde-fou dynamique, inspiré de
            la gestion CPPI (<em>Constant Proportion Portfolio Insurance</em>), compare votre budget
            de perte journalière tolérée <MathFormula tex="L_{\max}" /> à la perte extrême stressée
            de la poche risquée (<MathFormula tex="\operatorname{CVaR}_{95\%}(\mathbf{w}_{\mathrm{ens}})\cdot k_{\mathrm{shock}}" />).
            Dès que le risque stressé dépasse <MathFormula tex="L_{\max}" />, le capital investi en
            actifs risqués est automatiquement réduit et la part excédentaire est mise à l’abri en
            liquidités sans risque <MathFormula tex="w_{\mathrm{cash}}^*" />.
          </>
        }
        variables={[
          {
            symbolTex: '\\theta_{\\mathrm{risky}}',
            name: (
              <>
                Fraction finale du capital exposée aux actifs risqués (bornée entre{' '}
                <MathFormula tex="5\%" /> et <MathFormula tex="1 - w_{\mathrm{cash},\min}" />)
              </>
            ),
            domainTex: '[0.05,\\; 1 - w_{\\mathrm{cash},\\min}]',
            liveValue: `${theta.toFixed(4)} (${fmtUsdPlain(result.riskyCapital)})`,
            accent: 'emerald',
          },
          {
            symbolTex: 'w_{\\mathrm{cash}}^*',
            name: 'Proportion optimale conservée en réserve liquide (amortisseur de krach)',
            domainTex: '[w_{\\mathrm{cash},\\min},\\; 0.95]',
            liveValue: `${cashPct.toFixed(2)}% (${fmtUsdPlain(result.cashShieldAmount)})`,
            accent: 'amber',
          },
          {
            symbolTex: 'w_{\\mathrm{cash},\\min}',
            name: 'Coussin minimal de liquidités imposé par votre curseur de sécurité',
            domainTex: '[0\\%,\\; 85\\%]',
            liveValue: `${result.minCashFloorPct.toFixed(0)}%`,
            accent: 'sky',
          },
          {
            symbolTex: 'L_{\\max}',
            name: 'Plafond maximal de perte extrême journalière que vous acceptez de subir',
            domainTex: '[0.4\\%,\\; 15\\%]',
            liveValue: `${maxLossPct.toFixed(2)}% / jour`,
            accent: 'emerald',
          },
          {
            symbolTex: '\\operatorname{CVaR}_{95\\%}(\\mathbf{w}_{\\mathrm{ens}})',
            name: 'Perte extrême empirique (pire 5%) de la poche risquée avant activation du bouclier cash',
            domainTex: '\\% / \\text{jour}',
            liveValue: `${rawCvarPct.toFixed(2)}% / jour`,
            accent: 'violet',
          },
          {
            symbolTex: 'k_{\\mathrm{shock}}',
            name: 'Multiplicateur de marge de stress (coussin prudentiel contre la rupture des corrélations en crise)',
            domainTex: 'k_{\\mathrm{shock}} > 1',
            liveValue: `${kShock.toFixed(2)}×`,
            accent: 'slate',
          },
        ]}
        accent="emerald"
        defaultExpanded={expandAllVariables}
        globalExpandToggleKey={toggleNonce}
        isDark={isDark}
      />

      {/* =================================================================== */}
      {/* STEP 5 — FINAL ALLOCATION, CAPITAL SIZING & LOSS REDUCTION          */}
      {/* =================================================================== */}
      <FormulaBlockCard
        stepBadge="Étape 5"
        eqNumber="(6)"
        title="Allocation Finale en Capital, Quantités & Gain Anti-Pertes"
        subtitleTagTex="\mathbf{w}^*,\; V_i^*,\; q_i^*"
        summaryTex={`\\Delta\\operatorname{CVaR} = -${result.lossReduction.cvarReductionPct.toFixed(1)}\\%`}
        equationTex="w_i^* = \theta_{\mathrm{risky}}\,w_{\mathrm{ens},i}, \qquad V_i^* = C_{\mathrm{tot}}\cdot w_i^*, \qquad q_i^* = \frac{V_i^*}{P_i}, \qquad \Delta\operatorname{CVaR} = \frac{\operatorname{CVaR}_{\text{avant}} - \operatorname{CVaR}_{\text{après}}}{\operatorname{CVaR}_{\text{avant}}}"
        substitutionLabel="Structure finale obtenue & réduction de perte extrême"
        substitutionTex={`${topAllocLatex} \\qquad\\Big|\\qquad \\Delta\\operatorname{CVaR} = -${result.lossReduction.cvarReductionPct.toFixed(1)}\\%\\;\\bigl(\\$${fmtMathNum(result.lossReduction.savedTailLossAmount, 2)}\\text{ / j}\\bigr)`}
        description={
          <>
            <strong className="text-white">Description :</strong> Traduit chaque poids optimal{' '}
            <MathFormula tex="w_i^*" /> en montant cible <MathFormula tex="V_i^*" /> et en quantité
            d’unités exécutables <MathFormula tex="q_i^*" /> au cours réel <MathFormula tex="P_i" />.
            L’indicateur <MathFormula tex="\Delta\operatorname{CVaR}" className="text-emerald-300" />{' '}
            quantifie le pourcentage exact de perte extrême éliminée par rapport au portefeuille de
            référence avant structuration.
          </>
        }
        variables={[
          {
            symbolTex: 'w_i^*',
            name: 'Poids final de l’actif i dans le capital total après application du bouclier CPPI',
            domainTex: '[0,\\; \\theta_{\\mathrm{risky}}\\,w_{\\max}]',
            liveValue: topFinal ? `Max: ${topFinal.symbol} (${topFinal.finalWeightPct.toFixed(1)}%)` : '—',
            accent: 'sky',
          },
          {
            symbolTex: 'C_{\\mathrm{tot}}',
            name: 'Capital total structuré (valeur liquidative / equity de votre portefeuille)',
            domainText: 'USD ($)',
            liveValue: fmtUsdPlain(result.totalCapital),
            accent: 'slate',
          },
          {
            symbolTex: 'V_i^*,\\; q_i^*,\\; P_i',
            name: 'Montant cible alloué à l’actif i, quantité cible d’unités et prix de marché courant',
            domainTex: 'q_i^* = V_i^* / P_i',
            liveValue: topFinal
              ? `${topFinal.symbol}: ${fmtUsdPlain(topFinal.targetValue)} (${topFinal.targetUnits.toFixed(2)} u.)`
              : '—',
            accent: 'violet',
          },
          {
            symbolTex: '\\Delta\\operatorname{CVaR}',
            name: 'Réduction relative de la perte extrême journalière (95%) avant vs après structuration',
            domainText: '% évité',
            liveValue: `-${result.lossReduction.cvarReductionPct.toFixed(1)}% (${fmtUsdPlain(result.lossReduction.savedTailLossAmount)}/j)`,
            accent: 'emerald',
          },
        ]}
        accent="amber"
        defaultExpanded={expandAllVariables}
        globalExpandToggleKey={toggleNonce}
        isDark={isDark}
      />
    </div>
  );
};

export default StructurerMathSection;
