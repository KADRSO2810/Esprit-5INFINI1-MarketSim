import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  Flame,
  GraduationCap,
  Lock,
  Radio,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import landingData from '../content/landingData.json';
import { useAuth } from '../context/AuthContext';
import { ThemeToggle } from '../components/ui/ThemeToggle';
import { Seo, getSiteUrl } from '../components/seo/Seo';
import { buildHomeJsonLd } from '../components/seo/structuredData';

const FEATURE_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  terminal: Activity,
  signals: Radio,
  backtesting: BarChart3,
  stress: ShieldAlert,
  actuary: ShieldCheck,
  academy: GraduationCap,
  arena: Flame,
};

const FEATURE_ACCENTS: Record<string, string> = {
  terminal: 'text-sky-500 dark:text-sky-400 bg-sky-500/10 border-sky-500/25',
  signals: 'text-amber-500 dark:text-amber-400 bg-amber-500/10 border-amber-500/25',
  backtesting: 'text-blue-500 dark:text-blue-400 bg-blue-500/10 border-blue-500/25',
  stress: 'text-violet-500 dark:text-violet-400 bg-violet-500/10 border-violet-500/25',
  actuary: 'text-purple-500 dark:text-purple-400 bg-purple-500/10 border-purple-500/25',
  academy: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/25',
  arena: 'text-rose-500 dark:text-rose-400 bg-rose-500/10 border-rose-500/25',
};

const PREVIEW_CANDLES = [
  { x: 18, top: 108, bot: 148, y: 118, h: 20, up: true },
  { x: 46, top: 96, bot: 136, y: 104, h: 22, up: true },
  { x: 74, top: 102, bot: 138, y: 110, h: 18, up: false },
  { x: 102, top: 84, bot: 126, y: 94, h: 22, up: true },
  { x: 130, top: 68, bot: 112, y: 78, h: 24, up: true },
  { x: 158, top: 74, bot: 108, y: 82, h: 16, up: false },
  { x: 186, top: 54, bot: 96, y: 64, h: 22, up: true },
  { x: 214, top: 38, bot: 82, y: 48, h: 24, up: true },
  { x: 242, top: 24, bot: 68, y: 34, h: 24, up: true },
];

export const LandingPage: React.FC = () => {
  const { isAuthenticated } = useAuth();
  const siteUrl = getSiteUrl();
  const homeJsonLd = useMemo(() => buildHomeJsonLd(siteUrl), [siteUrl]);

  const regularFeatures = landingData.features.slice(0, 6);
  const spotlightFeature = landingData.features[6];
  const SpotlightIcon = FEATURE_ICONS[spotlightFeature.id] || Flame;

  return (
    <div className="min-h-screen bg-surface-0 text-ink-primary flex flex-col overflow-x-clip">
      <Seo
        title={landingData.seo.home.title}
        description={landingData.seo.home.description}
        canonicalPath="/"
        jsonLd={homeJsonLd}
      />

      {/* Lien d'évitement accessibilité */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-modal focus:px-4 focus:py-2 focus:rounded-lg focus:bg-accent focus:text-slate-950 focus:font-semibold focus:text-sm"
      >
        Aller au contenu principal
      </a>

      {/* Barre de navigation publique */}
      <header className="sticky top-0 z-header glass-header bg-surface-0/90">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <Link to="/" className="flex items-center gap-2.5 min-w-0 shrink-0 group" aria-label="Accueil MarketSim Quant">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-sky-500/20 to-violet-500/20 border border-accent flex items-center justify-center shrink-0 shadow-glow-cyan">
              <TrendingUp className="w-4 h-4 text-accent" aria-hidden="true" />
            </div>
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="font-display font-bold text-base sm:text-lg text-ink-primary tracking-tight">
                MarketSim
              </span>
              <span className="hidden xs:inline-block text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-accent/10 text-accent border border-accent/30">
                QUANT
              </span>
            </div>
          </Link>

          <nav aria-label="Navigation principale" className="hidden lg:flex items-center gap-6 text-sm font-medium text-ink-secondary">
            <a href="#fonctionnalites" className="hover:text-ink-primary transition-colors whitespace-nowrap">
              Fonctionnalités
            </a>
            <a href="#comment-ca-marche" className="hover:text-ink-primary transition-colors whitespace-nowrap">
              Comment ça marche
            </a>
            <a href="#faq" className="hover:text-ink-primary transition-colors whitespace-nowrap">
              FAQ
            </a>
            <Link to="/telecharger" className="hover:text-ink-primary transition-colors whitespace-nowrap">
              App Mobile
            </Link>
            <Link to="/privacy" className="hover:text-ink-primary transition-colors whitespace-nowrap">
              Confidentialité
            </Link>
          </nav>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <ThemeToggle compact />
            {isAuthenticated ? (
              <Link
                to="/app"
                className="btn-primary-cyan inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap"
              >
                <span>{landingData.hero.authenticatedCta}</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="hidden sm:inline-flex items-center px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold text-ink-secondary hover:text-ink-primary bg-surface-2/80 border border-subtle hover:border-strong transition-colors whitespace-nowrap"
                >
                  {landingData.hero.secondaryCta}
                </Link>
                <Link
                  to="/register"
                  className="btn-primary-cyan inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap"
                >
                  <span>Démarrer</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main id="main-content" className="flex-1">
        {/* Section Hero */}
        <section className="relative pt-12 pb-16 sm:pt-16 sm:pb-24 px-4 sm:px-6">
          <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <div className="lg:col-span-7 space-y-6">
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-surface-2/90 border border-accent text-xs font-mono font-medium text-accent">
                <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{landingData.hero.badge}</span>
              </div>

              <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-ink-primary leading-[1.12]">
                {landingData.hero.h1}
              </h1>

              <p className="text-base sm:text-lg text-ink-secondary leading-relaxed max-w-2xl">
                {landingData.hero.subtitle}
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                {isAuthenticated ? (
                  <Link
                    to="/app"
                    className="btn-primary-cyan inline-flex items-center gap-2 px-6 py-3.5 rounded-xl text-sm sm:text-base font-bold"
                  >
                    <span>{landingData.hero.authenticatedCta}</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </Link>
                ) : (
                  <>
                    <Link
                      to="/register"
                      className="btn-primary-cyan inline-flex items-center gap-2 px-6 py-3.5 rounded-xl text-sm sm:text-base font-bold"
                    >
                      <span>{landingData.hero.primaryCta}</span>
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </Link>
                    <Link
                      to="/login"
                      className="inline-flex items-center gap-2 px-5 py-3.5 rounded-xl text-sm sm:text-base font-semibold text-ink-primary bg-surface-2/90 border border-strong hover:border-accent transition-colors"
                    >
                      {landingData.hero.secondaryCta}
                    </Link>
                  </>
                )}
              </div>

              {/* Métriques clés */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4">
                {landingData.hero.stats.map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-2xl p-3.5 bg-surface-1/90 border border-subtle shadow-elev-1"
                  >
                    <div className="font-display font-bold text-lg sm:text-xl text-ink-primary tabular-nums">
                      {stat.value}
                    </div>
                    <div className="text-xs text-ink-tertiary mt-0.5 leading-snug">
                      {stat.label}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Aperçu visuel statique haute performance (LCP immédiat, zéro appel réseau) */}
            <div className="lg:col-span-5">
              <div className="quantum-glass-elevated rounded-3xl p-5 sm:p-6 space-y-4">
                <div className="flex items-center justify-between gap-2 border-b border-subtle pb-3">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-bull" aria-hidden="true" />
                    <span className="text-xs font-mono font-semibold text-ink-primary">
                      TERMINAL LIVE · PAPER DESK
                    </span>
                  </div>
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-bull/15 text-bull font-semibold">
                    +12,48 % SIMULÉ
                  </span>
                </div>

                {/* Mini graphique chandeliers SVG vectoriel */}
                <div className="rounded-2xl bg-surface-0/90 border border-subtle p-4">
                  <div className="flex items-baseline justify-between mb-3">
                    <div>
                      <div className="text-xs font-mono text-ink-tertiary">NASDAQ · AAPL / BTC-USDT</div>
                      <div className="font-display font-bold text-2xl text-ink-primary tabular-nums">
                        112 480,00 $
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[11px] font-mono text-bull font-semibold">SHARPE 1,84</div>
                      <div className="text-[11px] font-mono text-ink-tertiary">Max DD -4,2 %</div>
                    </div>
                  </div>

                  <svg
                    viewBox="0 0 270 165"
                    className="w-full h-40"
                    role="img"
                    aria-label="Aperçu graphique en chandeliers haussiers du terminal MarketSim Quant"
                  >
                    {/* Lignes de grille */}
                    <line x1="0" y1="35" x2="270" y2="35" stroke="currentColor" className="text-ink-muted/20" strokeDasharray="3 4" />
                    <line x1="0" y1="80" x2="270" y2="80" stroke="currentColor" className="text-ink-muted/20" strokeDasharray="3 4" />
                    <line x1="0" y1="125" x2="270" y2="125" stroke="currentColor" className="text-ink-muted/20" strokeDasharray="3 4" />
                    {/* Courbe SMA */}
                    <path
                      d="M 18 134 C 60 120, 110 105, 158 90 C 195 78, 222 58, 250 42"
                      fill="none"
                      stroke="rgb(var(--accent-rgb))"
                      strokeWidth="2"
                      strokeLinecap="round"
                      opacity="0.85"
                    />
                    {/* Chandeliers */}
                    {PREVIEW_CANDLES.map((c, index) => (
                      <g key={index}>
                        <line
                          x1={c.x + 6}
                          y1={c.top}
                          x2={c.x + 6}
                          y2={c.bot}
                          stroke={c.up ? 'rgb(var(--bull-rgb))' : 'rgb(var(--bear-rgb))'}
                          strokeWidth="2"
                          strokeLinecap="round"
                        />
                        <rect
                          x={c.x}
                          y={c.y}
                          width="12"
                          height={c.h}
                          rx="2.5"
                          fill={c.up ? 'rgb(var(--bull-rgb))' : 'rgb(var(--bear-rgb))'}
                        />
                      </g>
                    ))}
                  </svg>
                </div>

                {/* Tuiles IA & Risque */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl bg-surface-1/90 border border-subtle p-3">
                    <div className="text-[10px] font-mono uppercase tracking-wider text-ink-tertiary">
                      Sentiment FinBERT
                    </div>
                    <div className="mt-1 flex items-center justify-between">
                      <span className="text-sm font-bold text-bull">Haussier</span>
                      <span className="text-xs font-mono text-ink-secondary">0,84</span>
                    </div>
                  </div>
                  <div className="rounded-xl bg-surface-1/90 border border-subtle p-3">
                    <div className="text-[10px] font-mono uppercase tracking-wider text-ink-tertiary">
                      Stress Test SHAP
                    </div>
                    <div className="mt-1 flex items-center justify-between">
                      <span className="text-sm font-bold text-accent-2">Résilient</span>
                      <span className="text-xs font-mono text-ink-secondary">CET1 14,2 %</span>
                    </div>
                  </div>
                </div>

                <p className="text-[11px] text-ink-tertiary text-center">
                  Aperçu pédagogique de l’interface — aucune donnée financière réelle ni argent engagé.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Section Fonctionnalités (7 modules) */}
        <section id="fonctionnalites" className="py-16 sm:py-24 px-4 sm:px-6 border-t border-subtle bg-surface-1/40">
          <div className="max-w-7xl mx-auto space-y-12">
            <div className="max-w-3xl space-y-3">
              <p className="text-xs font-mono font-semibold uppercase tracking-widest text-accent">
                {landingData.featuresSection.eyebrow}
              </p>
              <h2 className="font-display text-2xl sm:text-4xl font-bold text-ink-primary tracking-tight">
                {landingData.featuresSection.title}
              </h2>
              <p className="text-sm sm:text-base text-ink-secondary leading-relaxed">
                {landingData.featuresSection.subtitle}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {regularFeatures.map((feature) => {
                const Icon = FEATURE_ICONS[feature.id] || Activity;
                const badgeStyle = FEATURE_ACCENTS[feature.id] || FEATURE_ACCENTS.terminal;
                return (
                  <article
                    key={feature.id}
                    className="workstation-panel card-interactive rounded-2xl p-6 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className={`w-10 h-10 rounded-xl border flex items-center justify-center ${badgeStyle}`}>
                          <Icon className="w-5 h-5" aria-hidden="true" />
                        </div>
                        <span className="text-[11px] font-mono font-medium text-ink-tertiary">
                          {feature.category}
                        </span>
                      </div>

                      <h3 className="font-display text-lg font-bold text-ink-primary leading-snug">
                        {feature.title}
                      </h3>

                      <p className="text-sm text-ink-secondary leading-relaxed">
                        {feature.description}
                      </p>
                    </div>
                  </article>
                );
              })}

              {/* 7e module en carte panoramique équilibrée */}
              <article className="md:col-span-2 lg:col-span-3 ai-surface rounded-2xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                <div className="space-y-3 max-w-3xl">
                  <div className="flex items-center gap-3">
                    <div className={`w-10 h-10 rounded-xl border flex items-center justify-center ${FEATURE_ACCENTS.arena}`}>
                      <SpotlightIcon className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <span className="text-xs font-mono font-semibold uppercase tracking-wider text-rose-500 dark:text-rose-400">
                      {spotlightFeature.category}
                    </span>
                  </div>
                  <h3 className="font-display text-xl sm:text-2xl font-bold text-ink-primary">
                    {spotlightFeature.title}
                  </h3>
                  <p className="text-sm sm:text-base text-ink-secondary leading-relaxed">
                    {spotlightFeature.description}
                  </p>
                </div>

                <div className="shrink-0">
                  <Link
                    to={isAuthenticated ? '/app/arena' : '/register'}
                    className="btn-primary-cyan inline-flex items-center gap-2 px-5 py-3 rounded-xl text-sm font-bold whitespace-nowrap"
                  >
                    <span>{isAuthenticated ? 'Lancer une arène' : 'Relever le défi'}</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </Link>
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* Section Comment ça marche */}
        <section id="comment-ca-marche" className="py-16 sm:py-24 px-4 sm:px-6 border-t border-subtle">
          <div className="max-w-7xl mx-auto space-y-12">
            <div className="max-w-2xl space-y-3">
              <p className="text-xs font-mono font-semibold uppercase tracking-widest text-accent">
                {landingData.howItWorks.eyebrow}
              </p>
              <h2 className="font-display text-2xl sm:text-4xl font-bold text-ink-primary tracking-tight">
                {landingData.howItWorks.title}
              </h2>
            </div>

            <ol className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {landingData.howItWorks.steps.map((item) => (
                <li
                  key={item.step}
                  className="workstation-panel rounded-2xl p-6 space-y-3 relative"
                >
                  <div className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-accent/15 border border-accent text-accent font-mono font-bold text-sm">
                    {item.step}
                  </div>
                  <h3 className="font-display text-lg font-bold text-ink-primary">
                    {item.title}
                  </h3>
                  <p className="text-sm text-ink-secondary leading-relaxed">
                    {item.description}
                  </p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Section FAQ (sémantique <details>/<summary>, 100% indexable) */}
        <section id="faq" className="py-16 sm:py-24 px-4 sm:px-6 border-t border-subtle bg-surface-1/40">
          <div className="max-w-4xl mx-auto space-y-10">
            <div className="space-y-3 text-center">
              <p className="text-xs font-mono font-semibold uppercase tracking-widest text-accent">
                {landingData.faq.eyebrow}
              </p>
              <h2 className="font-display text-2xl sm:text-4xl font-bold text-ink-primary tracking-tight">
                {landingData.faq.title}
              </h2>
            </div>

            <div className="space-y-3">
              {landingData.faq.items.map((item) => (
                <details
                  key={item.question}
                  className="group workstation-panel rounded-2xl px-5 sm:px-6 py-4"
                >
                  <summary className="flex items-center justify-between gap-4 list-none cursor-pointer font-semibold text-sm sm:text-base text-ink-primary select-none">
                    <span>{item.question}</span>
                    <ChevronDown
                      className="w-4 h-4 text-ink-tertiary shrink-0 transition-transform duration-200 group-open:rotate-180"
                      aria-hidden="true"
                    />
                  </summary>
                  <p className="mt-3 pt-3 border-t border-subtle text-sm text-ink-secondary leading-relaxed">
                    {item.answer}
                  </p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* Bandeau CTA final */}
        <section className="py-16 sm:py-20 px-4 sm:px-6 border-t border-subtle">
          <div className="max-w-5xl mx-auto ai-surface rounded-3xl p-8 sm:p-12 text-center space-y-6">
            <h2 className="font-display text-2xl sm:text-4xl font-bold text-ink-primary tracking-tight">
              {landingData.bottomCta.title}
            </h2>
            <p className="text-sm sm:text-base text-ink-secondary max-w-2xl mx-auto leading-relaxed">
              {landingData.bottomCta.subtitle}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              {isAuthenticated ? (
                <Link
                  to="/app"
                  className="btn-primary-cyan inline-flex items-center gap-2 px-7 py-3.5 rounded-xl text-sm sm:text-base font-bold"
                >
                  <span>{landingData.hero.authenticatedCta}</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Link>
              ) : (
                <>
                  <Link
                    to="/register"
                    className="btn-primary-cyan inline-flex items-center gap-2 px-7 py-3.5 rounded-xl text-sm sm:text-base font-bold"
                  >
                    <span>{landingData.bottomCta.primaryCta}</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </Link>
                  <Link
                    to="/login"
                    className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl text-sm sm:text-base font-semibold text-ink-primary bg-surface-1/90 border border-strong hover:border-accent transition-colors"
                  >
                    {landingData.bottomCta.secondaryCta}
                  </Link>
                </>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-ink-tertiary pt-2">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-bull" aria-hidden="true" />
                Sans carte bancaire
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
                Chiffrement BCrypt &amp; OAuth Google
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-bull" aria-hidden="true" />
                100 % pédagogique, zéro risque réel
              </span>
            </div>
          </div>
        </section>
      </main>

      {/* Pied de page sémantique */}
      <footer className="border-t border-subtle bg-surface-1/70 py-10 px-4 sm:px-6">
        <div className="max-w-7xl mx-auto space-y-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-accent" aria-hidden="true" />
                <span className="font-display font-bold text-base text-ink-primary">
                  {landingData.brand.fullName}
                </span>
              </div>
              <p className="text-xs text-ink-tertiary max-w-md">
                {landingData.brand.tagline}
              </p>
            </div>

            <nav aria-label="Liens de pied de page" className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-medium text-ink-secondary">
              <a href="#fonctionnalites" className="hover:text-ink-primary transition-colors">
                Fonctionnalités
              </a>
              <a href="#comment-ca-marche" className="hover:text-ink-primary transition-colors">
                Comment ça marche
              </a>
              <a href="#faq" className="hover:text-ink-primary transition-colors">
                FAQ
              </a>
              <Link to="/register" className="hover:text-ink-primary transition-colors">
                Créer un compte
              </Link>
              <Link to="/login" className="hover:text-ink-primary transition-colors">
                Connexion
              </Link>
              <Link to="/telecharger" className="hover:text-ink-primary transition-colors">
                Télécharger l&apos;App Mobile
              </Link>
              <Link to="/support" className="hover:text-ink-primary transition-colors">
                Support &amp; Suppression de compte
              </Link>
              <Link to="/privacy" className="hover:text-ink-primary transition-colors">
                Politique de confidentialité
              </Link>
            </nav>
          </div>

          <div className="pt-5 border-t border-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-[11px] text-ink-tertiary">
            <p className="max-w-3xl leading-relaxed">{landingData.footer.disclaimer}</p>
            <p className="shrink-0 font-mono">© {new Date().getFullYear()} MarketSim Quant</p>
          </div>
        </div>
      </footer>
    </div>
  );
};
