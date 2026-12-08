import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AppShell } from '../components/layout/AppShell';
import {
  AnimatedNumber,
  AnimatedTabs,
  MathFormula,
  OrbitalSpinner,
  PageTransition,
  useToast,
} from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { learningApi, UserBadge } from '../api/learning';
import { generateCertificatePdf } from '../utils/certificatePdf';
import {
  actuaryApi,
  ProvisioningResult,
  SimulateRuinRequest,
  SimulateRuinResult,
  TradingActuarialAnalysis,
} from '../api/actuary';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Award,
  Calculator,
  CheckCircle2,
  CloudLightning,
  Download,
  Flame,
  HeartPulse,
  RefreshCw,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Sparkles,
  TrendingUp,
  Umbrella,
  Wallet,
  XCircle,
} from 'lucide-react';

type ActuaryObjectiveTab = 'PROVISIONS' | 'TRADING_UTILITY';

interface SevereScenario {
  id: string;
  label: string;
  shortLabel: string;
  severityTag: string;
  multiplier: number;
  reinsuranceAttachmentRatio: number;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  tone: 'emerald' | 'amber' | 'orange' | 'rose' | 'violet';
}

const SEVERE_SCENARIOS: SevereScenario[] = [
  {
    id: 'NORMAL',
    label: 'Année Normale (Référence)',
    shortLabel: 'Normale ×1.0',
    severityTag: 'Référence',
    multiplier: 1.0,
    reinsuranceAttachmentRatio: 1.15,
    description: 'Sinistralité attendue sans crise majeure. Permet de mesurer le surplus naturel de base.',
    icon: ShieldCheck,
    tone: 'emerald',
  },
  {
    id: 'INFLATION',
    label: 'Choc Inflation & Coûts Sinistres',
    shortLabel: 'Inflation ×1.45',
    severityTag: 'Grave',
    multiplier: 1.45,
    reinsuranceAttachmentRatio: 1.15,
    description: 'Hausse brutale des réparations, frais médicaux et matériaux (+45 % sur le coût moyen).',
    icon: Flame,
    tone: 'amber',
  },
  {
    id: 'STORM',
    label: 'Tempête & Inondations Majeures',
    shortLabel: 'CatNat ×1.75',
    severityTag: 'Très Grave',
    multiplier: 1.75,
    reinsuranceAttachmentRatio: 1.1,
    description: 'Catastrophe naturelle régionale : afflux massif de dossiers habitation & auto en 72 h.',
    icon: CloudLightning,
    tone: 'orange',
  },
  {
    id: 'PANDEMIC',
    label: 'Crise Pandémique / Systémique',
    shortLabel: 'Systémique ×2.15',
    severityTag: 'Critique',
    multiplier: 2.15,
    reinsuranceAttachmentRatio: 1.15,
    description: 'Explosion simultanée de la fréquence et de la durée des sinistres santé, perte d’exploitation et vie.',
    icon: HeartPulse,
    tone: 'rose',
  },
  {
    id: 'SOLVENCY_200',
    label: 'Méga-Crise 1-sur-200 ans (Solvabilité II)',
    shortLabel: 'Crise 1/200 ×2.65',
    severityTag: 'Extrême',
    multiplier: 2.65,
    reinsuranceAttachmentRatio: 1.1,
    description: 'Choc centennal extrême utilisé par les régulateurs pour tester la survie d’un assureur.',
    icon: ShieldAlert,
    tone: 'violet',
  },
];

interface ScenarioOutcome {
  scenario: SevereScenario;
  grossClaims: number;
  reinsuranceRecovery: number;
  netClaims: number;
  remainingAfterClaims: number;
  scrBufferRequired: number;
  tradableSurplus: number;
  deficit: number;
  coverageRatioPct: number;
  status: 'TRADABLE' | 'LOCKED_SCR' | 'DEFICIT';
}

function evaluateScenario(
  scenario: SevereScenario,
  provisions: number,
  baseClaims: number,
  reinsuranceRatePct: number,
  scrBufferPct: number
): ScenarioOutcome {
  const grossClaims = baseClaims * scenario.multiplier;
  const attachmentPoint = baseClaims * scenario.reinsuranceAttachmentRatio;
  const excessOverAttachment = Math.max(0, grossClaims - attachmentPoint);
  const reinsuranceRecovery = excessOverAttachment * (reinsuranceRatePct / 100);
  const netClaims = Math.max(0, grossClaims - reinsuranceRecovery);

  const remainingAfterClaims = provisions - netClaims;
  const scrBufferRequired = provisions * (scrBufferPct / 100);
  const tradableSurplus = Math.max(0, remainingAfterClaims - scrBufferRequired);
  const deficit = Math.max(0, netClaims - provisions);
  const coverageRatioPct = netClaims > 0 ? (provisions / netClaims) * 100 : 999;

  let status: ScenarioOutcome['status'] = 'DEFICIT';
  if (remainingAfterClaims < 0) {
    status = 'DEFICIT';
  } else if (tradableSurplus > 0) {
    status = 'TRADABLE';
  } else {
    status = 'LOCKED_SCR';
  }

  return {
    scenario,
    grossClaims,
    reinsuranceRecovery,
    netClaims,
    remainingAfterClaims,
    scrBufferRequired,
    tradableSurplus,
    deficit,
    coverageRatioPct,
    status,
  };
}

function fmtUsd(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  return `${sign}$${Math.round(abs).toLocaleString('en-US')}`;
}

export const ActuarialPage: React.FC = () => {
  const { user } = useAuth();
  const toast = useToast();

  const [activeTab, setActiveTab] = useState<ActuaryObjectiveTab>('PROVISIONS');
  const [initialLoading, setInitialLoading] = useState<boolean>(true);

  // =========================================================================
  // OBJECTIF 1 — PROVISIONS, SCÉNARIOS GRAVES & CAPITAL TRADABLE
  // =========================================================================
  const [selectedScenarioId, setSelectedScenarioId] = useState<string>('STORM');
  const [provisions, setProvisions] = useState<number>(2_500_000);
  const [baseClaims, setBaseClaims] = useState<number>(1_150_000);
  const [reinsurancePct, setReinsurancePct] = useState<number>(25);
  const [scrBufferPct, setScrBufferPct] = useState<number>(20);
  const [tradingDeployPct, setTradingDeployPct] = useState<number>(35);
  const [tradingStressMovePct, setTradingStressMovePct] = useState<number>(-15);
  const [backendProvisioning, setBackendProvisioning] = useState<ProvisioningResult | null>(null);
  const [transferLoading, setTransferLoading] = useState<boolean>(false);

  // =========================================================================
  // OBJECTIF 2 — UTILITÉ DES FORMULES ACTUARIELLES POUR LE TRADING
  // =========================================================================
  const [tradingRiskResult, setTradingRiskResult] = useState<TradingActuarialAnalysis | null>(null);
  const [ruinSimResult, setRuinSimResult] = useState<SimulateRuinResult | null>(null);
  const [ruinLoading, setRuinLoading] = useState<boolean>(false);
  const [actuaryBadge, setActuaryBadge] = useState<UserBadge | null>(null);

  const [ruinParams, setRuinParams] = useState<SimulateRuinRequest>({
    initialCapital: 100_000,
    winRatePct: 55,
    rewardRiskRatio: 1.6,
    riskPerTradePct: 2.0,
    leverage: 4.0,
    numTrades: 100,
    numSimulations: 300,
  });

  useEffect(() => {
    let active = true;
    const init = async () => {
      setInitialLoading(true);
      try {
        const [prov, tradingRisk, defaultRuin, learningProfile] = await Promise.all([
          actuaryApi.getProvisioning('AUTO').catch(() => null),
          actuaryApi.getTradingRiskAnalysis().catch(() => null),
          actuaryApi
            .simulateTradingRuin({
              initialCapital: 100_000,
              winRatePct: 55,
              rewardRiskRatio: 1.6,
              riskPerTradePct: 2.0,
              leverage: 4.0,
              numTrades: 100,
              numSimulations: 300,
            })
            .catch(() => null),
          learningApi.getUserProfile().catch(() => null),
        ]);

        if (!active) return;
        setBackendProvisioning(prov);
        setTradingRiskResult(tradingRisk);
        setRuinSimResult(defaultRuin);

        if (tradingRisk && tradingRisk.currentCapital > 0) {
          setRuinParams((prev) => ({
            ...prev,
            initialCapital: Math.round(tradingRisk.currentCapital),
            winRatePct: Number(tradingRisk.winRatePct.toFixed(1)),
            rewardRiskRatio: Number(tradingRisk.rewardRiskRatio.toFixed(2)),
            riskPerTradePct: Number(tradingRisk.riskPerTradePct.toFixed(1)),
            leverage: Number(Math.max(1, tradingRisk.currentLeverage).toFixed(1)),
          }));
        }

        if (learningProfile?.badges) {
          const found = learningProfile.badges.find((b: UserBadge) => b.badgeCode === 'BADGE_ACTUARY');
          if (found) setActuaryBadge(found);
        }
      } finally {
        if (active) setInitialLoading(false);
      }
    };
    init();
    return () => {
      active = false;
    };
  }, []);

  // Outcomes for all 5 scenarios
  const allOutcomes = useMemo(
    () =>
      SEVERE_SCENARIOS.map((sc) =>
        evaluateScenario(sc, provisions, baseClaims, reinsurancePct, scrBufferPct)
      ),
    [provisions, baseClaims, reinsurancePct, scrBufferPct]
  );

  const currentOutcome = useMemo(
    () => allOutcomes.find((o) => o.scenario.id === selectedScenarioId) ?? allOutcomes[2],
    [allOutcomes, selectedScenarioId]
  );

  const capitalAllocatedToTrading = useMemo(
    () => Math.round((currentOutcome.tradableSurplus * tradingDeployPct) / 100),
    [currentOutcome.tradableSurplus, tradingDeployPct]
  );

  const tradingStressPnl = useMemo(
    () => Math.round((capitalAllocatedToTrading * tradingStressMovePct) / 100),
    [capitalAllocatedToTrading, tradingStressMovePct]
  );

  const reservesAfterTradingMove = useMemo(
    () => currentOutcome.remainingAfterClaims + tradingStressPnl,
    [currentOutcome.remainingAfterClaims, tradingStressPnl]
  );

  const stillAboveScrAfterCrash = reservesAfterTradingMove >= currentOutcome.scrBufferRequired;

  // Instant live actuarial-vs-trading metrics computed from sliders
  const liveTradingMetrics = useMemo(() => {
    const cap = ruinParams.initialCapital ?? 100_000;
    const p = Math.min(0.95, Math.max(0.05, (ruinParams.winRatePct ?? 55) / 100));
    const q = 1 - p;
    const rr = Math.max(0.2, ruinParams.rewardRiskRatio ?? 1.6);
    const riskPct = Math.max(0.25, ruinParams.riskPerTradePct ?? 2);
    const lev = Math.max(1, ruinParams.leverage ?? 4);

    // 1. Expectancy & Safety Loading (E[G] per unit risked)
    const expectancyR = p * rr - q;
    const expectancyUsd = cap * (riskPct / 100) * expectancyR;

    // 2. Kelly & Actuarial Safe Sizing (half-Kelly adjusted by leverage)
    const rawKellyPct = Math.max(0, (p - q / rr) * 100);
    const safeSizingPct = Math.max(0.25, Math.min(5, Number((rawKellyPct / (2 * Math.sqrt(lev))).toFixed(2))));

    // 3. Cramér–Lundberg ruin probability proxy: psi(u) <= exp(-R * u)
    const effectiveRiskPerTrade = (riskPct / 100) * Math.pow(lev, 0.45);
    let ruinProbPct: number;
    if (expectancyR <= 0) {
      ruinProbPct = Math.min(99.5, 65 + Math.abs(expectancyR) * 40 + effectiveRiskPerTrade * 120);
    } else {
      const units = 1 / Math.max(0.005, effectiveRiskPerTrade);
      const R = Math.min(0.65, (2 * expectancyR) / (rr * rr * p + q));
      ruinProbPct = Math.min(99, Math.max(0.1, Math.exp(-R * units * 0.65) * 100));
    }

    // 4. Gaussian VaR 99% vs Actuarial EVT TVaR 99% (fat tails in trading crashes)
    const dailyVol = cap * (riskPct / 100) * Math.sqrt(lev);
    const gaussianVar99 = dailyVol * 2.326;
    const fatTailMultiplier = 1.65 + Math.min(0.95, lev * 0.08);
    const actuarialTvar99 = gaussianVar99 * fatTailMultiplier;

    // 5. Compound severity: 6 consecutive losses drawdown
    const streak6DrawdownPct = (1 - Math.pow(1 - riskPct / 100, 6)) * 100;
    const maxSafeLeverage = Math.max(1, Math.min(20, Number((10 / Math.max(1, riskPct * 1.15)).toFixed(1))));

    return {
      cap,
      expectancyR,
      expectancyUsd,
      rawKellyPct,
      safeSizingPct,
      ruinProbPct,
      gaussianVar99,
      actuarialTvar99,
      fatTailMultiplier,
      streak6DrawdownPct,
      maxSafeLeverage,
    };
  }, [ruinParams]);

  const handleSyncBackendProvisions = () => {
    if (!backendProvisioning) {
      toast.info('Base locale utilisée', 'Aucune donnée Chain-Ladder distante disponible, valeurs de référence conservées.');
      return;
    }
    const base = Math.max(250_000, Math.round(backendProvisioning.totalUltimateClaims || 1_150_000));
    const prov = Math.max(
      500_000,
      Math.round(
        (backendProvisioning.totalIbnrReserve || 0) +
          (backendProvisioning.solvencyCapitalRequirement || 0) +
          base * 1.15
      )
    );
    setBaseClaims(Math.min(5_000_000, base));
    setProvisions(Math.min(10_000_000, prov));
    toast.success(
      'Base actuarielle synchronisée',
      `Provisions ajustées à ${fmtUsd(Math.min(10_000_000, prov))} sur base sinistres ${fmtUsd(Math.min(5_000_000, base))}.`
    );
  };

  const handleTransferToTrading = async () => {
    if (capitalAllocatedToTrading <= 0) {
      toast.warning('Transfert bloqué', 'Aucun surplus tradable disponible dans ce scénario grave.');
      return;
    }
    setTransferLoading(true);
    try {
      await actuaryApi.transferToTrading(capitalAllocatedToTrading);
      toast.success(
        'Surplus transféré vers le Trading !',
        `+${fmtUsd(capitalAllocatedToTrading)} de provisions excédentaires crédités sur votre portefeuille Live Trading.`
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Impossible de transférer les fonds vers le portefeuille.';
      toast.error('Échec du transfert', msg);
    } finally {
      setTransferLoading(false);
    }
  };

  const handleRunRuinSimulation = async () => {
    setRuinLoading(true);
    try {
      const res = await actuaryApi.simulateTradingRuin(ruinParams);
      setRuinSimResult(res);
      toast.success(
        'Simulation Cramér–Lundberg terminée',
        `Probabilité de ruine empirique : ${res.empiricalRuinProbability.toFixed(1)} % sur 300 trajectoires.`
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Simulation serveur indisponible — calcul analytique live affiché.';
      toast.warning('Mode analytique actif', msg);
    } finally {
      setRuinLoading(false);
    }
  };

  // Fallback synthetic trajectories if backend simulation is unavailable
  const displayedTrajectories = useMemo(() => {
    if (ruinSimResult?.sampleTrajectories && ruinSimResult.sampleTrajectories.length > 0) {
      return ruinSimResult.sampleTrajectories.slice(0, 8);
    }
    const cap = liveTradingMetrics.cap;
    const p = (ruinParams.winRatePct ?? 55) / 100;
    const rr = ruinParams.rewardRiskRatio ?? 1.6;
    const r = (ruinParams.riskPerTradePct ?? 2) / 100;
    return Array.from({ length: 6 }, (_, idx) => {
      let equity = cap;
      const path = [equity];
      let seed = (idx + 1) * 7919 + Math.round(r * 1000);
      for (let t = 1; t <= 40; t++) {
        seed = (seed * 16807) % 2147483647;
        const rand = (seed % 1000) / 1000;
        const win = rand < p;
        equity = Math.max(0, equity + equity * r * (win ? rr : -1));
        path.push(Math.round(equity));
      }
      return {
        name: `Trajectoire #${idx + 1}`,
        equityPath: path,
        ruined: equity < cap * 0.25,
        maxDrawdownPct: Number((((cap - Math.min(...path)) / cap) * 100).toFixed(1)),
      };
    });
  }, [ruinSimResult, liveTradingMetrics.cap, ruinParams.winRatePct, ruinParams.rewardRiskRatio, ruinParams.riskPerTradePct]);

  return (
    <AppShell
      title="Laboratoire Actuariel"
      section="Actuariat & Risque"
      badge="Provisions · Trading"
    >
      <PageTransition className="space-y-6 pb-16">
        {/* =================================================================
            EN-TÊTE SIMPLE & ORIENTÉ OBJECTIFS
            ================================================================= */}
        <section className="quantum-glass rounded-2xl p-5 sm:p-6">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="space-y-1.5 min-w-0">
              <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-violet-500/12 border border-violet-500/30 text-[11px] font-mono font-semibold text-violet-300">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>LABORATOIRE ACTUARIEL SIMPLIFIÉ</span>
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-ink-primary tracking-tight">
                Provisions d’Assurance &amp; Risque Trading
              </h1>
              <p className="text-sm text-ink-secondary max-w-3xl leading-relaxed">
                Deux questions concrètes :{' '}
                <strong className="text-ink-primary">
                  1) En cas de scénario grave, nos provisions couvrent-elles tous les sinistres et reste-t-il un excédent à trader ?
                </strong>{' '}
                <strong className="text-ink-primary">
                  2) Les formules de l’actuariat sont-elles vraiment utiles pour gérer le risque en trading ?
                </strong>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {actuaryBadge && (
                <button
                  type="button"
                  onClick={() =>
                    generateCertificatePdf({
                      badge: actuaryBadge,
                      userEmail: user?.email || 'trader@marketsimulator.com',
                      userName: user?.pseudo || undefined,
                    })
                  }
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-amber-500/15 border border-amber-500/35 text-amber-300 text-xs font-semibold hover:bg-amber-500/25 transition"
                >
                  <Award className="w-4 h-4 shrink-0" />
                  <span>Certificat Actuariat</span>
                  <Download className="w-3.5 h-3.5 shrink-0" />
                </button>
              )}
              <Link
                to="/app"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-surface-2 hover:bg-surface-3 border border-subtle text-xs font-semibold text-ink-primary transition"
              >
                <Wallet className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                <span>Terminal Live</span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0" />
              </Link>
            </div>
          </div>

          {/* 2-Objective Switcher */}
          <div className="mt-5 pt-4 border-t border-subtle flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <AnimatedTabs<ActuaryObjectiveTab>
              layoutId="actuary-objective-tabs"
              accent="violet"
              activeId={activeTab}
              onChange={setActiveTab}
              tabs={[
                {
                  id: 'PROVISIONS',
                  label: '1. Provisions, Crises & Capital Tradable',
                  icon: Umbrella,
                },
                {
                  id: 'TRADING_UTILITY',
                  label: '2. Formules Actuarielles utiles en Trading ?',
                  icon: Calculator,
                },
              ]}
            />
            {initialLoading && (
              <div className="inline-flex items-center gap-2 text-xs text-ink-tertiary font-mono">
                <OrbitalSpinner size="xs" tone="violet" />
                <span>Synchronisation moteur…</span>
              </div>
            )}
          </div>
        </section>

        {/* =================================================================
            VOLET 1 — PROVISIONS, SCÉNARIOS GRAVES & SURPLUS TRADABLE
            ================================================================= */}
        {activeTab === 'PROVISIONS' && (
          <div className="space-y-6">
            {/* Verdict Banner — réponse directe OUI / BLOQUÉ / NON */}
            <section
              className={`rounded-2xl p-5 sm:p-6 border shadow-elev-2 transition-colors ${
                currentOutcome.status === 'TRADABLE'
                  ? 'bg-emerald-500/10 border-emerald-500/35'
                  : currentOutcome.status === 'LOCKED_SCR'
                    ? 'bg-amber-500/10 border-amber-500/35'
                    : 'bg-rose-500/10 border-rose-500/40'
              }`}
            >
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
                <div className="flex items-start gap-3.5 min-w-0">
                  <div
                    className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 border ${
                      currentOutcome.status === 'TRADABLE'
                        ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-400'
                        : currentOutcome.status === 'LOCKED_SCR'
                          ? 'bg-amber-500/20 border-amber-400/40 text-amber-400'
                          : 'bg-rose-500/20 border-rose-400/40 text-rose-400'
                    }`}
                  >
                    {currentOutcome.status === 'TRADABLE' ? (
                      <CheckCircle2 className="w-6 h-6" />
                    ) : currentOutcome.status === 'LOCKED_SCR' ? (
                      <AlertTriangle className="w-6 h-6" />
                    ) : (
                      <XCircle className="w-6 h-6" />
                    )}
                  </div>

                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="micro-label">VERDICT · {currentOutcome.scenario.label}</span>
                      <span
                        className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border ${
                          currentOutcome.status === 'TRADABLE'
                            ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                            : currentOutcome.status === 'LOCKED_SCR'
                              ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                              : 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                        }`}
                      >
                        {currentOutcome.status === 'TRADABLE'
                          ? '▲ OUI · SINISTRES COUVERTS & EXCÉDENT TRADABLE'
                          : currentOutcome.status === 'LOCKED_SCR'
                            ? '● SINISTRES COUVERTS · TRADING BLOQUÉ (SCR)'
                            : '▼ NON · PROVISIONS INSUFFISANTES'}
                      </span>
                    </div>

                    <h2 className="font-display text-lg sm:text-xl font-bold text-ink-primary">
                      {currentOutcome.status === 'TRADABLE' ? (
                        <>
                          100 % des sinistres remboursés — il reste{' '}
                          <span className="text-emerald-400 tabular-nums">
                            {fmtUsd(currentOutcome.tradableSurplus)}
                          </span>{' '}
                          de provisions excédentaires tradables
                        </>
                      ) : currentOutcome.status === 'LOCKED_SCR' ? (
                        <>
                          Sinistres remboursés, mais les{' '}
                          <span className="text-amber-400 tabular-nums">
                            {fmtUsd(currentOutcome.remainingAfterClaims)}
                          </span>{' '}
                          restants doivent rester bloqués (coussin SCR)
                        </>
                      ) : (
                        <>
                          Déficit de{' '}
                          <span className="text-rose-400 tabular-nums">
                            {fmtUsd(currentOutcome.deficit)}
                          </span>{' '}
                          : impossible de rembourser tous les sinistres, trading strictement interdit
                        </>
                      )}
                    </h2>

                    <p className="text-xs sm:text-sm text-ink-secondary">
                      {currentOutcome.status === 'TRADABLE'
                        ? `Après paiement de ${fmtUsd(currentOutcome.netClaims)} de sinistres nets et mise en réserve du coussin réglementaire (${fmtUsd(currentOutcome.scrBufferRequired)}), le surplus libre (Float) peut être investi sur les marchés.`
                        : currentOutcome.status === 'LOCKED_SCR'
                          ? `Il manque ${fmtUsd(currentOutcome.scrBufferRequired - currentOutcome.remainingAfterClaims)} de marge pour dépasser le coussin Solvabilité II (${scrBufferPct} %). Aucun capital ne doit être exposé au risque de marché.`
                          : `Les sinistres nets (${fmtUsd(currentOutcome.netClaims)}) dépassent vos provisions (${fmtUsd(provisions)}). Il faut augmenter les provisions ou renforcer la réassurance.`}
                    </p>
                  </div>
                </div>

                {/* Highlight KPI Box */}
                <div className="shrink-0 rounded-2xl bg-surface-1/90 border border-subtle px-5 py-3.5 min-w-[210px] text-left lg:text-right">
                  <div className="micro-label">CAPITAL TRADABLE LIBRE</div>
                  <div
                    className={`font-display text-2xl sm:text-3xl font-bold tabular-nums mt-0.5 ${
                      currentOutcome.tradableSurplus > 0 ? 'text-emerald-400' : 'text-ink-tertiary'
                    }`}
                  >
                    <AnimatedNumber value={currentOutcome.tradableSurplus} format={(v) => fmtUsd(v)} />
                  </div>
                  <div className="text-[11px] font-mono text-ink-tertiary mt-0.5 tabular-nums">
                    Couverture : <strong className="text-ink-primary">{currentOutcome.coverageRatioPct.toFixed(0)} %</strong>
                  </div>
                </div>
              </div>
            </section>

            {/* Step 1: Scenario Picker (5 cards) */}
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-sm font-bold text-ink-primary uppercase tracking-wider flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-sky-400" />
                  <span>Étape 1 — Choisissez un scénario de crise</span>
                </h3>
                <button
                  type="button"
                  onClick={handleSyncBackendProvisions}
                  className="inline-flex items-center gap-1.5 text-xs font-mono px-3 py-1.5 rounded-lg bg-surface-2 hover:bg-surface-3 border border-subtle text-sky-400 transition"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Charger base Chain-Ladder</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                {allOutcomes.map((item) => {
                  const Icon = item.scenario.icon;
                  const active = item.scenario.id === currentOutcome.scenario.id;
                  return (
                    <button
                      key={item.scenario.id}
                      type="button"
                      onClick={() => setSelectedScenarioId(item.scenario.id)}
                      className={`text-left rounded-2xl p-3.5 border transition-all duration-150 ${
                        active
                          ? 'bg-surface-2 border-sky-400/70 shadow-glow-cyan ring-1 ring-sky-400/30'
                          : 'bg-surface-1/90 border-subtle hover:border-strong hover:bg-surface-2/80'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <span className="w-8 h-8 rounded-xl bg-surface-3 border border-subtle flex items-center justify-center shrink-0">
                          <Icon
                            className={`w-4 h-4 ${
                              item.status === 'TRADABLE'
                                ? 'text-emerald-400'
                                : item.status === 'LOCKED_SCR'
                                  ? 'text-amber-400'
                                  : 'text-rose-400'
                            }`}
                          />
                        </span>
                        <span
                          className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-md border ${
                            item.status === 'TRADABLE'
                              ? 'bg-emerald-500/12 text-emerald-400 border-emerald-500/30'
                              : item.status === 'LOCKED_SCR'
                                ? 'bg-amber-500/12 text-amber-400 border-amber-500/30'
                                : 'bg-rose-500/12 text-rose-400 border-rose-500/30'
                          }`}
                        >
                          {item.status === 'TRADABLE'
                            ? '▲ Tradable'
                            : item.status === 'LOCKED_SCR'
                              ? '● Bloqué'
                              : '▼ Déficit'}
                        </span>
                      </div>
                      <div className="font-display text-xs font-bold text-ink-primary leading-snug">
                        {item.scenario.shortLabel}
                      </div>
                      <div className="text-[11px] text-ink-tertiary mt-1 line-clamp-2 leading-relaxed">
                        {item.scenario.description}
                      </div>
                      <div className="mt-2.5 pt-2 border-t border-subtle flex items-center justify-between text-[11px] font-mono tabular-nums">
                        <span className="text-ink-tertiary">Surplus :</span>
                        <strong
                          className={
                            item.tradableSurplus > 0
                              ? 'text-emerald-400'
                              : item.deficit > 0
                                ? 'text-rose-400'
                                : 'text-amber-400'
                          }
                        >
                          {item.deficit > 0 ? `-${fmtUsd(item.deficit)}` : fmtUsd(item.tradableSurplus)}
                        </strong>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Step 2: Sliders + Visual Waterfall + Trading Deployment */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Left: 4 Simple Controls */}
              <div className="lg:col-span-5 workstation-panel rounded-2xl p-5 space-y-5">
                <div>
                  <h3 className="font-display text-sm font-bold text-ink-primary">
                    Étape 2 — Ajuster vos provisions &amp; protections
                  </h3>
                  <p className="text-xs text-ink-tertiary mt-0.5">
                    Faites glisser pour voir instantanément si les sinistres restent couverts.
                  </p>
                </div>

                {/* Slider 1: Provisions */}
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <label htmlFor="slider-provisions" className="font-medium text-ink-secondary">
                      Provisions constituées (Réserves)
                    </label>
                    <span className="font-mono font-bold text-sky-400 tabular-nums">{fmtUsd(provisions)}</span>
                  </div>
                  <input
                    id="slider-provisions"
                    type="range"
                    min={500_000}
                    max={8_000_000}
                    step={50_000}
                    value={provisions}
                    onChange={(e) => setProvisions(Number(e.target.value))}
                    className="w-full accent-sky-400 cursor-pointer"
                  />
                  <div className="flex justify-between text-[10px] font-mono text-ink-muted">
                    <span>$500k</span>
                    <span>$8M</span>
                  </div>
                </div>

                {/* Slider 2: Base Claims */}
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <label htmlFor="slider-claims" className="font-medium text-ink-secondary">
                      Sinistres attendus (année normale)
                    </label>
                    <span className="font-mono font-bold text-amber-400 tabular-nums">{fmtUsd(baseClaims)}</span>
                  </div>
                  <input
                    id="slider-claims"
                    type="range"
                    min={200_000}
                    max={4_000_000}
                    step={50_000}
                    value={baseClaims}
                    onChange={(e) => setBaseClaims(Number(e.target.value))}
                    className="w-full accent-amber-400 cursor-pointer"
                  />
                  <div className="flex justify-between text-[10px] font-mono text-ink-muted">
                    <span>$200k</span>
                    <span>Choc actuel : ×{currentOutcome.scenario.multiplier} = {fmtUsd(currentOutcome.grossClaims)}</span>
                  </div>
                </div>

                {/* Slider 3: Reinsurance */}
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <label htmlFor="slider-reinsurance" className="font-medium text-ink-secondary">
                      Protection Réassurance (sur excédent de crise)
                    </label>
                    <span className="font-mono font-bold text-violet-400 tabular-nums">{reinsurancePct} %</span>
                  </div>
                  <input
                    id="slider-reinsurance"
                    type="range"
                    min={0}
                    max={65}
                    step={5}
                    value={reinsurancePct}
                    onChange={(e) => setReinsurancePct(Number(e.target.value))}
                    className="w-full accent-violet-400 cursor-pointer"
                  />
                  <div className="text-[10px] font-mono text-ink-muted">
                    Réassureur rembourse : <strong className="text-ink-secondary">{fmtUsd(currentOutcome.reinsuranceRecovery)}</strong>
                  </div>
                </div>

                {/* Slider 4: SCR Buffer */}
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <label htmlFor="slider-scr" className="font-medium text-ink-secondary">
                      Coussin réglementaire bloqué (SCR Solvabilité II)
                    </label>
                    <span className="font-mono font-bold text-emerald-400 tabular-nums">{scrBufferPct} %</span>
                  </div>
                  <input
                    id="slider-scr"
                    type="range"
                    min={10}
                    max={40}
                    step={5}
                    value={scrBufferPct}
                    onChange={(e) => setScrBufferPct(Number(e.target.value))}
                    className="w-full accent-emerald-400 cursor-pointer"
                  />
                  <div className="text-[10px] font-mono text-ink-muted">
                    Réserve intouchable : <strong className="text-ink-secondary">{fmtUsd(currentOutcome.scrBufferRequired)}</strong>
                  </div>
                </div>
              </div>

              {/* Right: Cascade Waterfall + Trading Allocation Box */}
              <div className="lg:col-span-7 space-y-5">
                {/* Cascade Breakdown */}
                <div className="workstation-panel rounded-2xl p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-sm font-bold text-ink-primary">
                      Où passe l’argent dans ce scénario ?
                    </h3>
                    <span className="text-[11px] font-mono text-ink-tertiary">
                      Cascade de solvabilité
                    </span>
                  </div>

                  {(() => {
                    const scaleMax = Math.max(provisions, currentOutcome.netClaims, 1);
                    const bars = [
                      {
                        label: '1. Provisions initiales disponibles',
                        amount: provisions,
                        pct: (provisions / scaleMax) * 100,
                        barClass: 'bg-sky-500',
                        textClass: 'text-sky-400',
                      },
                      {
                        label: `2. − Sinistres nets à rembourser (${currentOutcome.scenario.shortLabel})`,
                        amount: -currentOutcome.netClaims,
                        pct: (currentOutcome.netClaims / scaleMax) * 100,
                        barClass: 'bg-rose-500',
                        textClass: 'text-rose-400',
                      },
                      {
                        label: `3. − Coussin de sécurité obligatoire (${scrBufferPct} % SCR)`,
                        amount: -currentOutcome.scrBufferRequired,
                        pct: (currentOutcome.scrBufferRequired / scaleMax) * 100,
                        barClass: 'bg-amber-500',
                        textClass: 'text-amber-400',
                      },
                      {
                        label:
                          currentOutcome.deficit > 0
                            ? '4. = Déficit à combler (Recapitalisation)'
                            : '4. = Provisions restantes tradables (Float libre)',
                        amount:
                          currentOutcome.deficit > 0
                            ? -currentOutcome.deficit
                            : currentOutcome.tradableSurplus,
                        pct:
                          ((currentOutcome.deficit > 0
                            ? currentOutcome.deficit
                            : currentOutcome.tradableSurplus) /
                            scaleMax) *
                          100,
                        barClass:
                          currentOutcome.tradableSurplus > 0
                            ? 'bg-emerald-500'
                            : currentOutcome.deficit > 0
                              ? 'bg-rose-600'
                              : 'bg-slate-500',
                        textClass:
                          currentOutcome.tradableSurplus > 0
                            ? 'text-emerald-400'
                            : currentOutcome.deficit > 0
                              ? 'text-rose-400'
                              : 'text-amber-400',
                      },
                    ];

                    return (
                      <div className="space-y-3.5">
                        {bars.map((b) => (
                          <div key={b.label} className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="text-ink-secondary font-medium truncate">{b.label}</span>
                              <span className={`font-mono font-bold tabular-nums shrink-0 ${b.textClass}`}>
                                {b.amount > 0 ? `+${fmtUsd(b.amount)}` : fmtUsd(b.amount)}
                              </span>
                            </div>
                            <div className="h-2.5 w-full rounded-full bg-surface-3 overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all duration-300 ${b.barClass}`}
                                style={{ width: `${Math.min(100, Math.max(b.pct > 0 ? 3 : 0, b.pct))}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    );
                  })()}
                </div>

                {/* Trading the Remaining Surplus */}
                <div className="workstation-panel rounded-2xl p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="font-display text-sm font-bold text-ink-primary flex items-center gap-2">
                        <TrendingUp className="w-4 h-4 text-emerald-400" />
                        <span>Trader avec les provisions restantes (Float)</span>
                      </h3>
                      <p className="text-xs text-ink-tertiary mt-0.5">
                        Simulez la part investie sur les marchés et vérifiez la résistance à une perte trading.
                      </p>
                    </div>
                  </div>

                  {currentOutcome.tradableSurplus > 0 ? (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <div className="flex justify-between text-xs">
                            <span className="text-ink-secondary">Part du surplus envoyée au trading</span>
                            <span className="font-mono font-bold text-emerald-400 tabular-nums">
                              {tradingDeployPct} % ({fmtUsd(capitalAllocatedToTrading)})
                            </span>
                          </div>
                          <input
                            type="range"
                            min={5}
                            max={100}
                            step={5}
                            value={tradingDeployPct}
                            onChange={(e) => setTradingDeployPct(Number(e.target.value))}
                            className="w-full accent-emerald-400 cursor-pointer"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <div className="flex justify-between text-xs">
                            <span className="text-ink-secondary">Test rendement / krach trading</span>
                            <span
                              className={`font-mono font-bold tabular-nums ${
                                tradingStressMovePct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                              }`}
                            >
                              {tradingStressMovePct >= 0 ? `+${tradingStressMovePct} %` : `${tradingStressMovePct} %`} (
                              {tradingStressPnl >= 0 ? `+${fmtUsd(tradingStressPnl)}` : fmtUsd(tradingStressPnl)})
                            </span>
                          </div>
                          <input
                            type="range"
                            min={-40}
                            max={30}
                            step={5}
                            value={tradingStressMovePct}
                            onChange={(e) => setTradingStressMovePct(Number(e.target.value))}
                            className="w-full accent-sky-400 cursor-pointer"
                          />
                        </div>
                      </div>

                      <div
                        className={`rounded-xl p-3.5 border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                          stillAboveScrAfterCrash
                            ? 'bg-emerald-500/10 border-emerald-500/30 text-ink-primary'
                            : 'bg-rose-500/10 border-rose-500/35 text-ink-primary'
                        }`}
                      >
                        <div className="space-y-0.5">
                          <div className="font-semibold flex items-center gap-1.5">
                            {stillAboveScrAfterCrash ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                            ) : (
                              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                            )}
                            <span>
                              {stillAboveScrAfterCrash
                                ? 'Allocation prudente : les sinistres & le coussin SCR restent 100 % protégés'
                                : 'Attention : une perte trading de cette ampleur entamerait le coussin SCR !'}
                            </span>
                          </div>
                          <p className="text-ink-secondary">
                            Réserves finales après sinistres + résultat trading :{' '}
                            <strong className="font-mono tabular-nums">{fmtUsd(reservesAfterTradingMove)}</strong>{' '}
                            (seuil SCR : <span className="font-mono tabular-nums">{fmtUsd(currentOutcome.scrBufferRequired)}</span>).
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={handleTransferToTrading}
                          disabled={transferLoading || capitalAllocatedToTrading <= 0}
                          className="btn-bullish shrink-0 px-4 py-2.5 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-2 disabled:opacity-50"
                        >
                          {transferLoading ? (
                            <OrbitalSpinner size="xs" tone="slate" />
                          ) : (
                            <Wallet className="w-4 h-4 shrink-0" />
                          )}
                          <span>Transférer {fmtUsd(capitalAllocatedToTrading)} vers Trading</span>
                        </button>
                      </div>
                    </>
                  ) : (
                    <div className="rounded-xl p-4 bg-surface-2 border border-subtle text-xs text-ink-secondary flex items-center gap-3">
                      <ShieldAlert className="w-5 h-5 text-rose-400 shrink-0" />
                      <span>
                        Trading désactivé pour ce scénario : augmentez vos provisions, activez plus de réassurance ou sélectionnez un scénario moins extrême pour dégager un excédent tradable.
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Step 3: Quick Comparison Table of All 5 Scenarios */}
            <section className="workstation-panel rounded-2xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-subtle flex items-center justify-between gap-2">
                <h3 className="font-display text-sm font-bold text-ink-primary">
                  Vue rapide des 5 scénarios (cliquez une ligne pour tester)
                </h3>
                <span className="text-[11px] font-mono text-ink-tertiary">
                  Provisions : {fmtUsd(provisions)}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-surface-2/80 text-[10px] font-mono uppercase tracking-wider text-ink-tertiary border-b border-subtle">
                    <tr>
                      <th className="py-3 px-4">Scénario</th>
                      <th className="py-3 px-4 text-right">Sinistres nets</th>
                      <th className="py-3 px-4 text-right">Couverture</th>
                      <th className="py-3 px-4 text-right">Reste après sinistres</th>
                      <th className="py-3 px-4 text-right">Capital tradable</th>
                      <th className="py-3 px-4 text-right">Décision</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/40 font-mono tabular-nums">
                    {allOutcomes.map((row) => {
                      const selected = row.scenario.id === currentOutcome.scenario.id;
                      return (
                        <tr
                          key={row.scenario.id}
                          onClick={() => setSelectedScenarioId(row.scenario.id)}
                          className={`cursor-pointer transition-colors ${
                            selected ? 'bg-sky-500/10' : 'hover:bg-surface-2/70'
                          }`}
                        >
                          <td className="py-3 px-4 font-sans font-semibold text-ink-primary">
                            {row.scenario.label}
                          </td>
                          <td className="py-3 px-4 text-right text-ink-secondary">
                            {fmtUsd(row.netClaims)}
                          </td>
                          <td className="py-3 px-4 text-right font-bold text-ink-primary">
                            {row.coverageRatioPct.toFixed(0)} %
                          </td>
                          <td
                            className={`py-3 px-4 text-right font-semibold ${
                              row.remainingAfterClaims >= 0 ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {row.remainingAfterClaims >= 0
                              ? `+${fmtUsd(row.remainingAfterClaims)}`
                              : fmtUsd(row.remainingAfterClaims)}
                          </td>
                          <td className="py-3 px-4 text-right font-bold text-sky-400">
                            {row.tradableSurplus > 0 ? fmtUsd(row.tradableSurplus) : '$0'}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                row.status === 'TRADABLE'
                                  ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/35'
                                  : row.status === 'LOCKED_SCR'
                                    ? 'bg-amber-500/15 text-amber-400 border-amber-500/35'
                                    : 'bg-rose-500/15 text-rose-400 border-rose-500/35'
                              }`}
                            >
                              {row.status === 'TRADABLE'
                                ? '▲ OUI · TRADER'
                                : row.status === 'LOCKED_SCR'
                                  ? '● BLOQUÉ SCR'
                                  : '▼ DÉFICIT'}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {/* =================================================================
            VOLET 2 — LES FORMULES ACTUARIELLES SONT-ELLES UTILES EN TRADING ?
            ================================================================= */}
        {activeTab === 'TRADING_UTILITY' && (
          <div className="space-y-6">
            {/* Direct Answer Card */}
            <section className="ai-surface rounded-2xl p-5 sm:p-6 space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-violet-500/20 border border-violet-400/35 text-[10px] font-mono font-bold text-violet-300">
                    <Sparkles className="w-3 h-3" />
                    <span>RÉPONSE DIRECTE · ACTUARIAT ↔ TRADING</span>
                  </div>
                  <h2 className="font-display text-xl sm:text-2xl font-bold text-ink-primary">
                    Oui : très utiles pour ne jamais cramer son compte — inutiles pour prédire le prix
                  </h2>
                  <p className="text-sm text-ink-secondary max-w-3xl leading-relaxed">
                    L’actuariat est la science des <strong className="text-ink-primary">événements rares et extrêmes</strong>.
                    En trading, ses formules ne vous disent pas <em>quoi acheter</em>, mais elles vous protègent précisément là où les indicateurs classiques échouent : <strong className="text-ink-primary">krachs éclair, leviers excessifs et séries de pertes</strong>.
                  </p>
                </div>

                <div className="shrink-0 rounded-2xl bg-surface-1/90 border border-violet-500/30 px-5 py-3.5 text-left lg:text-right">
                  <div className="micro-label">UTILITÉ GESTION DE RISQUE</div>
                  <div className="font-display text-3xl font-bold text-violet-400 tabular-nums">
                    85 / 100
                  </div>
                  <div className="text-[11px] font-mono text-emerald-400 font-semibold">
                    ▲ 3 formules indispensables · 1 limitée
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 pt-2">
                <div className="rounded-xl p-4 bg-emerald-500/8 border border-emerald-500/25 space-y-1.5">
                  <div className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>Où l’actuariat est très utile en trading</span>
                  </div>
                  <ul className="text-xs text-ink-secondary space-y-1 list-disc list-inside">
                    <li>Calculer la vraie probabilité de ruine avant d’utiliser du levier (Cramér–Lundberg).</li>
                    <li>Mesurer la perte réelle en cas de Flash Crash au-delà du Stop-Loss (EVT / TVaR).</li>
                    <li>Dimensionner la taille optimale de chaque trade (Kelly actuariel prudent).</li>
                    <li>Vérifier que votre espérance nette reste positive après frais et séries noires.</li>
                  </ul>
                </div>

                <div className="rounded-xl p-4 bg-amber-500/8 border border-amber-500/25 space-y-1.5">
                  <div className="text-xs font-bold text-amber-400 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>Limites : ce que l’actuariat ne fait pas</span>
                  </div>
                  <ul className="text-xs text-ink-secondary space-y-1 list-disc list-inside">
                    <li>Ne prédit jamais la tendance haussière ou baissière d’un actif.</li>
                    <li>Les triangles de liquidation IBNR (Chain-Ladder) servent peu au day-trading liquide.</li>
                    <li>Les marchés changent de régime : les paramètres doivent être réactualisés régulièrement.</li>
                  </ul>
                </div>
              </div>
            </section>

            {/* Interactive Trading Sandbox Controls */}
            <section className="workstation-panel rounded-2xl p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-sm font-bold text-ink-primary flex items-center gap-2">
                    <Scale className="w-4 h-4 text-sky-400" />
                    <span>Testez les formules actuarielles sur VOTRE profil de trading</span>
                  </h3>
                  <p className="text-xs text-ink-tertiary mt-0.5">
                    Modifiez votre capital, votre risque par trade ou votre levier : les 4 formules ci-dessous se recalculent en direct.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleRunRuinSimulation}
                  disabled={ruinLoading}
                  className="btn-ai shrink-0 px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {ruinLoading ? (
                    <OrbitalSpinner size="xs" tone="cyan" />
                  ) : (
                    <Activity className="w-4 h-4 shrink-0" />
                  )}
                  <span>Lancer 300 simulations Monte Carlo</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-1">
                <div className="rounded-xl bg-surface-2/80 border border-subtle p-3.5 space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="text-ink-secondary">Taux de réussite (Win Rate)</span>
                    <strong className="font-mono text-sky-400 tabular-nums">{ruinParams.winRatePct} %</strong>
                  </div>
                  <input
                    type="range"
                    min={30}
                    max={75}
                    step={1}
                    value={ruinParams.winRatePct ?? 55}
                    onChange={(e) =>
                      setRuinParams((prev) => ({ ...prev, winRatePct: Number(e.target.value) }))
                    }
                    className="w-full accent-sky-400 cursor-pointer"
                  />
                </div>

                <div className="rounded-xl bg-surface-2/80 border border-subtle p-3.5 space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="text-ink-secondary">Ratio Gain / Perte (R:R)</span>
                    <strong className="font-mono text-emerald-400 tabular-nums">
                      {ruinParams.rewardRiskRatio}×
                    </strong>
                  </div>
                  <input
                    type="range"
                    min={0.6}
                    max={3.5}
                    step={0.1}
                    value={ruinParams.rewardRiskRatio ?? 1.6}
                    onChange={(e) =>
                      setRuinParams((prev) => ({ ...prev, rewardRiskRatio: Number(e.target.value) }))
                    }
                    className="w-full accent-emerald-400 cursor-pointer"
                  />
                </div>

                <div className="rounded-xl bg-surface-2/80 border border-subtle p-3.5 space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="text-ink-secondary">Risque par trade (% capital)</span>
                    <strong className="font-mono text-amber-400 tabular-nums">
                      {ruinParams.riskPerTradePct} %
                    </strong>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={10}
                    step={0.5}
                    value={ruinParams.riskPerTradePct ?? 2}
                    onChange={(e) =>
                      setRuinParams((prev) => ({ ...prev, riskPerTradePct: Number(e.target.value) }))
                    }
                    className="w-full accent-amber-400 cursor-pointer"
                  />
                </div>

                <div className="rounded-xl bg-surface-2/80 border border-subtle p-3.5 space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="text-ink-secondary">Effet de levier</span>
                    <strong className="font-mono text-rose-400 tabular-nums">{ruinParams.leverage}×</strong>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={20}
                    step={1}
                    value={ruinParams.leverage ?? 4}
                    onChange={(e) =>
                      setRuinParams((prev) => ({ ...prev, leverage: Number(e.target.value) }))
                    }
                    className="w-full accent-rose-400 cursor-pointer"
                  />
                </div>
              </div>
            </section>

            {/* 4 Formula Utility Cards */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Formula 1: Cramér-Lundberg */}
              <article className="workstation-panel rounded-2xl p-5 flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-display text-base font-bold text-ink-primary">
                      1. Cramér–Lundberg (Risque de Ruine)
                    </h3>
                    <span className="text-[10px] font-mono font-bold px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/35">
                      ★ INDISPENSABLE (5/5)
                    </span>
                  </div>

                  <div className="rounded-xl bg-surface-2/90 border border-subtle px-4 py-3 text-sky-400">
                    <MathFormula tex="\psi(u) \le e^{-R \cdot u}" display />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    <div className="rounded-xl bg-surface-2/60 p-3 border border-subtle">
                      <div className="micro-label mb-1">EN ASSURANCE</div>
                      <p className="text-ink-secondary">
                        Calcule la probabilité que les réserves <strong className="text-ink-primary">u</strong> tombent à zéro.
                      </p>
                    </div>
                    <div className="rounded-xl bg-surface-2/60 p-3 border border-subtle">
                      <div className="micro-label mb-1">EN TRADING</div>
                      <p className="text-ink-secondary">
                        Mesure le <strong className="text-ink-primary">risque de cramer votre compte</strong> selon votre levier et votre risque/trade.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="rounded-xl p-3.5 bg-surface-2 border border-subtle flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="micro-label">VOTRE RISQUE DE RUINE ESTIMÉ</div>
                    <div
                      className={`font-display text-2xl font-bold tabular-nums ${
                        liveTradingMetrics.ruinProbPct < 5
                          ? 'text-emerald-400'
                          : liveTradingMetrics.ruinProbPct < 20
                            ? 'text-amber-400'
                            : 'text-rose-400'
                      }`}
                    >
                      {liveTradingMetrics.ruinProbPct.toFixed(1)} %
                    </div>
                  </div>
                  <div className="text-right text-xs font-mono text-ink-secondary space-y-0.5 tabular-nums">
                    <div>
                      Levier max prudent : <strong className="text-ink-primary">{liveTradingMetrics.maxSafeLeverage}×</strong>
                    </div>
                    <div>
                      Taille conseillée : <strong className="text-emerald-400">{liveTradingMetrics.safeSizingPct} % / trade</strong>
                    </div>
                  </div>
                </div>
              </article>

              {/* Formula 2: EVT & TVaR */}
              <article className="workstation-panel rounded-2xl p-5 flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-display text-base font-bold text-ink-primary">
                      2. Valeurs Extrêmes (EVT &amp; TVaR 99 %)
                    </h3>
                    <span className="text-[10px] font-mono font-bold px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/35">
                      ★ INDISPENSABLE (5/5)
                    </span>
                  </div>

                  <div className="rounded-xl bg-surface-2/90 border border-subtle px-4 py-3 text-violet-400">
                    <MathFormula tex="\text{TVaR}_{99\%} = \mathbb{E}\!\left[L \mid L > \text{VaR}_{99\%}\right]" display />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    <div className="rounded-xl bg-surface-2/60 p-3 border border-subtle">
                      <div className="micro-label mb-1">EN ASSURANCE</div>
                      <p className="text-ink-secondary">
                        Chiffre le coût moyen des catastrophes qui dépassent le pire 1 % des années.
                      </p>
                    </div>
                    <div className="rounded-xl bg-surface-2/60 p-3 border border-subtle">
                      <div className="micro-label mb-1">EN TRADING</div>
                      <p className="text-ink-secondary">
                        Estime la <strong className="text-ink-primary">vraie perte d’un Flash Crash</strong> quand le Stop-Loss glisse (queues épaisses).
                      </p>
                    </div>
                  </div>
                </div>

                <div className="rounded-xl p-3.5 bg-surface-2 border border-subtle flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="micro-label">PERTE KRACH (TVaR ACTUARIELLE)</div>
                    <div className="font-display text-2xl font-bold text-rose-400 tabular-nums">
                      -{fmtUsd(liveTradingMetrics.actuarialTvar99)}
                    </div>
                  </div>
                  <div className="text-right text-xs font-mono text-ink-secondary space-y-0.5 tabular-nums">
                    <div>
                      VaR classique (Gauss) : <strong className="text-ink-primary">-{fmtUsd(liveTradingMetrics.gaussianVar99)}</strong>
                    </div>
                    <div>
                      Sous-estimation classique : <strong className="text-amber-400">×{liveTradingMetrics.fatTailMultiplier.toFixed(2)}</strong>
                    </div>
                  </div>
                </div>
              </article>

              {/* Formula 3: Compound Frequency x Severity & Safety Loading */}
              <article className="workstation-panel rounded-2xl p-5 flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-display text-base font-bold text-ink-primary">
                      3. Fréquence × Sévérité &amp; Chargement
                    </h3>
                    <span className="text-[10px] font-mono font-bold px-2.5 py-1 rounded-full bg-sky-500/15 text-sky-400 border border-sky-500/35">
                      ▲ TRÈS UTILE (4/5)
                    </span>
                  </div>

                  <div className="rounded-xl bg-surface-2/90 border border-subtle px-4 py-3 text-emerald-400">
                    <MathFormula tex="S = \sum_{i=1}^{N} X_i \quad;\quad \mathbb{E}[G] = p \cdot R - (1-p)" display />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    <div className="rounded-xl bg-surface-2/60 p-3 border border-subtle">
                      <div className="micro-label mb-1">EN ASSURANCE</div>
                      <p className="text-ink-secondary">
                        Coût total = nombre de sinistres <strong className="text-ink-primary">N</strong> × montant <strong className="text-ink-primary">X</strong> + marge de sécurité.
                      </p>
                    </div>
                    <div className="rounded-xl bg-surface-2/60 p-3 border border-subtle">
                      <div className="micro-label mb-1">EN TRADING</div>
                      <p className="text-ink-secondary">
                        Calcule le <strong className="text-ink-primary">drawdown d’une série perdante</strong> et vérifie si votre stratégie est mathématiquement rentable.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="rounded-xl p-3.5 bg-surface-2 border border-subtle flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="micro-label">ESPÉRANCE NETTE / TRADE</div>
                    <div
                      className={`font-display text-2xl font-bold tabular-nums ${
                        liveTradingMetrics.expectancyUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {liveTradingMetrics.expectancyUsd >= 0 ? '+' : ''}
                      {fmtUsd(liveTradingMetrics.expectancyUsd)}
                    </div>
                  </div>
                  <div className="text-right text-xs font-mono text-ink-secondary space-y-0.5 tabular-nums">
                    <div>
                      Espérance (en R) :{' '}
                      <strong className={liveTradingMetrics.expectancyR >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                        {liveTradingMetrics.expectancyR >= 0 ? '+' : ''}
                        {liveTradingMetrics.expectancyR.toFixed(2)} R
                      </strong>
                    </div>
                    <div>
                      6 pertes de suite : <strong className="text-rose-400">-{liveTradingMetrics.streak6DrawdownPct.toFixed(1)} %</strong>
                    </div>
                  </div>
                </div>
              </article>

              {/* Formula 4: Chain-Ladder / IBNR (Honest limit) */}
              <article className="workstation-panel rounded-2xl p-5 flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-display text-base font-bold text-ink-primary">
                      4. Chain-Ladder &amp; Provisions IBNR
                    </h3>
                    <span className="text-[10px] font-mono font-bold px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-400 border border-amber-500/35">
                      ● UTILITÉ LIMITÉE (2/5)
                    </span>
                  </div>

                  <div className="rounded-xl bg-surface-2/90 border border-subtle px-4 py-3 text-amber-400">
                    <MathFormula tex="\text{IBNR} = C_{\text{ultime}} - C_{\text{payé}}" display />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    <div className="rounded-xl bg-surface-2/60 p-3 border border-subtle">
                      <div className="micro-label mb-1">EN ASSURANCE</div>
                      <p className="text-ink-secondary">
                        Vital : estime les sinistres déjà survenus mais déclarés des mois ou années plus tard.
                      </p>
                    </div>
                    <div className="rounded-xl bg-surface-2/60 p-3 border border-subtle">
                      <div className="micro-label mb-1">EN TRADING</div>
                      <p className="text-ink-secondary">
                        Peu utile sur actions/crypto liquides (prix immédiat), utile uniquement pour <strong className="text-ink-primary">options vendues, crédit ou risques latents</strong>.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="rounded-xl p-3.5 bg-surface-2 border border-subtle flex items-center justify-between gap-3 text-xs">
                  <span className="text-ink-secondary">
                    <strong className="text-ink-primary">À retenir :</strong> en trading quotidien, utilisez plutôt Cramér–Lundberg + TVaR + Kelly.
                  </span>
                  <span className="font-mono text-amber-400 font-bold shrink-0">Hors Day-Trading</span>
                </div>
              </article>
            </div>

            {/* Visual Survival Trajectories Chart + Backend Diagnosis */}
            <section className="workstation-panel rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-bold text-ink-primary">
                    Visualisation : Trajectoires de survie de votre capital (Cramér–Lundberg)
                  </h3>
                  <p className="text-xs text-ink-tertiary mt-0.5">
                    En vert : comptes qui survivent et progressent. En rouge : comptes qui subissent une ruine / drawdown critique.
                  </p>
                </div>
                {ruinSimResult && (
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono tabular-nums">
                    <span className="px-2.5 py-1 rounded-lg bg-surface-2 border border-subtle text-ink-secondary">
                      Survie 100 trades : <strong className="text-emerald-400">{ruinSimResult.survivalRate100Trades.toFixed(1)} %</strong>
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-surface-2 border border-subtle text-ink-secondary">
                      Pire drawdown : <strong className="text-rose-400">-{ruinSimResult.maxDrawdownWorstCase.toFixed(1)} %</strong>
                    </span>
                  </div>
                )}
              </div>

              {(() => {
                const allValues = displayedTrajectories.flatMap((t) => t.equityPath);
                const maxVal = Math.max(liveTradingMetrics.cap * 1.4, ...allValues, 1);
                const minVal = Math.min(0, ...allValues);
                const span = Math.max(1, maxVal - minVal);
                const W = 720;
                const H = 200;
                const toY = (v: number) => H - 16 - ((v - minVal) / span) * (H - 32);
                const initY = toY(liveTradingMetrics.cap);

                return (
                  <div className="w-full overflow-x-auto">
                    <svg
                      viewBox={`0 0 ${W} ${H}`}
                      className="w-full h-48 sm:h-56 min-w-[420px]"
                      role="img"
                      aria-label="Trajectoires simulées du capital selon Cramér-Lundberg"
                    >
                      {/* Initial Capital Reference Line */}
                      <line
                        x1={0}
                        y1={initY}
                        x2={W}
                        y2={initY}
                        stroke="rgba(148, 163, 184, 0.35)"
                        strokeDasharray="5 5"
                        strokeWidth={1.2}
                      />
                      <text x={8} y={Math.max(14, initY - 6)} fill="var(--text-tertiary)" fontSize="10" fontFamily="JetBrains Mono, monospace">
                        Capital initial ({fmtUsd(liveTradingMetrics.cap)})
                      </text>

                      {displayedTrajectories.map((traj, idx) => {
                        const pts = traj.equityPath
                          .map((val, step) => {
                            const x = (step / Math.max(1, traj.equityPath.length - 1)) * (W - 16) + 8;
                            const y = toY(val);
                            return `${x.toFixed(1)},${y.toFixed(1)}`;
                          })
                          .join(' ');
                        return (
                          <polyline
                            key={`${traj.name}-${idx}`}
                            fill="none"
                            stroke={traj.ruined ? '#EF4444' : idx % 2 === 0 ? '#22C55E' : '#38BDF8'}
                            strokeOpacity={traj.ruined ? 0.85 : 0.72}
                            strokeWidth={traj.ruined ? 2.2 : 1.7}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            points={pts}
                          />
                        );
                      })}
                    </svg>
                  </div>
                );
              })()}

              {tradingRiskResult?.evtDiagnosis && (
                <div className="rounded-xl bg-surface-2/80 border border-subtle p-3.5 text-xs text-ink-secondary flex items-start gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-violet-400 shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-ink-primary">Diagnostic moteur actuariel :</strong>{' '}
                    {tradingRiskResult.evtDiagnosis}
                  </span>
                </div>
              )}
            </section>
          </div>
        )}
      </PageTransition>
    </AppShell>
  );
};
