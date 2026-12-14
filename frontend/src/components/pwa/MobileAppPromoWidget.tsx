import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowUpRight,
  ChevronDown,
  Download,
  Smartphone,
  Sparkles,
  X,
} from 'lucide-react';
import { detectIosEnvironment, isStandaloneMode } from '../../utils/pwa';

const PROMO_DISMISS_KEY = 'ms_mobile_promo_dismissed_until';
const PROMO_MINIMIZED_KEY = 'ms_mobile_promo_minimized';
const DISMISS_DURATION_MS = 7 * 24 * 60 * 60 * 1000; // 7 jours

const EXCLUDED_PATH_PREFIXES = [
  '/telecharger',
  '/mobile-google-auth',
  '/login',
  '/register',
  '/forgot-password',
  '/reset-password',
  '/verify-email',
];

const FEATURE_HIGHLIGHTS = [
  'Marchés 24/7, graphiques live & ordres rapides',
  'Android APK signé & iOS PWA — 100 % gratuit (0 €)',
  'Même compte, portefeuille & amis synchronisés',
  'Journal quotidien, Copilote IA & alertes mobiles',
];

const MINI_PHONE_TICKERS = [
  { symbol: 'BTC', change: '+2.84%', positive: true },
  { symbol: 'NVDA', change: '+3.12%', positive: true },
  { symbol: 'ETH', change: '+1.95%', positive: true },
  { symbol: 'AAPL', change: '+1.42%', positive: true },
];

type PlatformHint = 'android' | 'ios' | 'desktop';

function detectPlatformHint(): PlatformHint {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent || '';
  if (/Android/i.test(ua)) return 'android';
  if (detectIosEnvironment().isIosDevice) return 'ios';
  return 'desktop';
}

/**
 * Mini smartphone vectoriel animé avec lévitation, courbe boursière live
 * et micro-ticker synchronisé (toujours en écran sombre élégant via .keep-dark).
 */
const AnimatedPhoneMockup: React.FC<{ tickerIndex: number }> = ({ tickerIndex }) => {
  const ticker = MINI_PHONE_TICKERS[tickerIndex % MINI_PHONE_TICKERS.length];

  return (
    <div className="relative flex flex-col items-center justify-center shrink-0 w-[62px] h-[94px] select-none">
      {/* Halo ambiant derrière le téléphone */}
      <motion.div
        aria-hidden="true"
        animate={{ opacity: [0.35, 0.72, 0.35], scale: [0.92, 1.08, 0.92] }}
        transition={{ duration: 3.4, repeat: Infinity, ease: 'easeInOut' }}
        className="pointer-events-none absolute inset-1 rounded-full bg-gradient-to-tr from-sky-500/40 via-violet-500/35 to-emerald-400/35 blur-md"
      />

      {/* Étincelles flottantes */}
      <motion.span
        aria-hidden="true"
        animate={{ y: [-2, -9, -2], opacity: [0.4, 1, 0.4], scale: [0.8, 1.15, 0.8] }}
        transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
        className="pointer-events-none absolute -top-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-sky-300 shadow-[0_0_8px_rgba(56,189,248,0.95)]"
      />
      <motion.span
        aria-hidden="true"
        animate={{ y: [2, -5, 2], opacity: [0.3, 0.9, 0.3] }}
        transition={{ duration: 3.1, delay: 0.7, repeat: Infinity, ease: 'easeInOut' }}
        className="pointer-events-none absolute bottom-3 -left-0.5 w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]"
      />

      {/* Corps du mini-smartphone en lévitation */}
      <motion.div
        animate={{ y: [0, -4.5, 0], rotate: [-2, 1.5, -2] }}
        transition={{ duration: 4.2, repeat: Infinity, ease: 'easeInOut' }}
        className="keep-dark relative w-[50px] h-[82px] rounded-[12px] p-[2.5px] bg-gradient-to-b from-sky-400/75 via-violet-500/60 to-emerald-400/65 shadow-[0_12px_24px_-6px_rgba(2,6,23,0.85)]"
      >
        <div className="keep-dark relative w-full h-full rounded-[10px] bg-[#060B16] overflow-hidden flex flex-col justify-between p-1.5">
          {/* Encoche */}
          <div className="mx-auto w-5 h-[3px] rounded-full bg-slate-700/90" />

          {/* Micro-header + statut live */}
          <div className="flex items-center justify-between px-0.5 mt-0.5">
            <span className="text-[6.5px] font-mono font-bold tracking-tight text-sky-300">
              MS
            </span>
            <span className="relative flex h-1.5 w-1.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-emerald-400" />
            </span>
          </div>

          {/* Courbe live SVG animée */}
          <svg
            viewBox="0 0 42 22"
            className="w-full h-[22px] overflow-visible"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="msPromoMiniArea" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#34D399" stopOpacity="0.45" />
                <stop offset="100%" stopColor="#34D399" stopOpacity="0" />
              </linearGradient>
              <linearGradient id="msPromoMiniLine" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#38BDF8" />
                <stop offset="60%" stopColor="#818CF8" />
                <stop offset="100%" stopColor="#34D399" />
              </linearGradient>
            </defs>
            <path
              d="M 1 18 L 7 15 L 13 17 L 19 10 L 25 12 L 32 5 L 40 3 L 40 21 L 1 21 Z"
              fill="url(#msPromoMiniArea)"
            />
            <motion.path
              d="M 1 18 L 7 15 L 13 17 L 19 10 L 25 12 L 32 5 L 40 3"
              fill="none"
              stroke="url(#msPromoMiniLine)"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              initial={{ pathLength: 0.25, opacity: 0.7 }}
              animate={{ pathLength: [0.25, 1, 1], opacity: [0.75, 1, 0.85] }}
              transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut' }}
            />
            <motion.circle
              cx="40"
              cy="3"
              r="2.1"
              fill="#34D399"
              animate={{ scale: [0.85, 1.4, 0.85], opacity: [0.75, 1, 0.75] }}
              transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
            />
          </svg>

          {/* Micro-ticker rotatif */}
          <div className="keep-dark rounded-[5px] bg-[#0F1B30] border border-sky-400/20 px-1 py-[2px] overflow-hidden">
            <AnimatePresence mode="wait">
              <motion.div
                key={ticker.symbol}
                initial={{ y: 8, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: -8, opacity: 0 }}
                transition={{ duration: 0.28 }}
                className="flex items-center justify-between text-[6.5px] font-mono leading-none"
              >
                <span className="font-bold text-slate-200">{ticker.symbol}</span>
                <span className="font-bold text-emerald-400">{ticker.change}</span>
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </motion.div>

      {/* Ombre portée douce synchronisée avec la lévitation */}
      <motion.div
        aria-hidden="true"
        animate={{ scaleX: [1, 0.82, 1], opacity: [0.42, 0.22, 0.42] }}
        transition={{ duration: 4.2, repeat: Infinity, ease: 'easeInOut' }}
        className="mt-1.5 w-9 h-1.5 rounded-full bg-sky-950/80 blur-[2px]"
      />
    </div>
  );
};

export interface MobileAppPromoWidgetProps {
  /** 'landing' : pages publiques (en bas à droite) | 'app' : espace connecté AppShell (en bas à gauche hors sidebar) */
  placement: 'landing' | 'app';
  /** Utilisé en mode 'app' pour aligner le panneau à côté de la barre latérale sans chevauchement */
  sidebarCollapsed?: boolean;
}

/**
 * Petit panneau publicitaire flottant et animé pour installer l'application mobile MarketSim Quant
 * (Android APK gratuit & iOS PWA), avec mode réduit en pilule et zéro chevauchement des autres widgets.
 */
export const MobileAppPromoWidget: React.FC<MobileAppPromoWidgetProps> = ({
  placement,
  sidebarCollapsed = false,
}) => {
  const location = useLocation();
  const cardRef = useRef<HTMLDivElement | null>(null);

  const [visible, setVisible] = useState(false);
  const [minimized, setMinimized] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(PROMO_MINIMIZED_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [featureIndex, setFeatureIndex] = useState(0);
  const [tickerIndex, setTickerIndex] = useState(0);

  const platformHint = useMemo(() => detectPlatformHint(), []);

  const isRouteAllowed = useMemo(() => {
    const path = location.pathname;
    if (EXCLUDED_PATH_PREFIXES.some((prefix) => path.startsWith(prefix))) {
      return false;
    }
    if (placement === 'landing') {
      // Sur /app/* c'est l'instance d'AppShell qui prend le relais
      return !path.startsWith('/app');
    }
    return path.startsWith('/app');
  }, [location.pathname, placement]);

  useEffect(() => {
    if (!isRouteAllowed) {
      setVisible(false);
      return;
    }

    // Ne jamais afficher si déjà installé en PWA standalone
    if (isStandaloneMode()) {
      setVisible(false);
      return;
    }

    // Sur iPhone/iPad hors standalone, laisser la priorité au bandeau Safari dédié
    const iosEnv = detectIosEnvironment();
    if (iosEnv.isIosDevice && !iosEnv.isStandalone) {
      setVisible(false);
      return;
    }

    // Respecter le délai de masquage de 7 jours si l'utilisateur a fermé la pub
    try {
      const dismissedUntil = localStorage.getItem(PROMO_DISMISS_KEY);
      if (dismissedUntil && Number(dismissedUntil) > Date.now()) {
        setVisible(false);
        return;
      }
    } catch {
      // ignore storage errors
    }

    const delayMs = placement === 'landing' ? 1400 : 1800;
    const timer = window.setTimeout(() => setVisible(true), delayMs);
    return () => window.clearTimeout(timer);
  }, [isRouteAllowed, placement]);

  // Rotation douce des arguments marketing
  useEffect(() => {
    if (!visible || minimized) return;
    const interval = window.setInterval(() => {
      setFeatureIndex((prev) => (prev + 1) % FEATURE_HIGHLIGHTS.length);
    }, 3800);
    return () => window.clearInterval(interval);
  }, [visible, minimized]);

  // Rotation douce du micro-ticker sur l'écran du mini-smartphone
  useEffect(() => {
    if (!visible || minimized) return;
    const interval = window.setInterval(() => {
      setTickerIndex((prev) => (prev + 1) % MINI_PHONE_TICKERS.length);
    }, 2700);
    return () => window.clearInterval(interval);
  }, [visible, minimized]);

  const handleDismiss = () => {
    setVisible(false);
    try {
      localStorage.setItem(PROMO_DISMISS_KEY, String(Date.now() + DISMISS_DURATION_MS));
    } catch {
      // ignore
    }
  };

  const handleToggleMinimize = (next: boolean) => {
    setMinimized(next);
    try {
      sessionStorage.setItem(PROMO_MINIMIZED_KEY, String(next));
    } catch {
      // ignore
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${e.clientX - rect.left}px`);
    el.style.setProperty('--my', `${e.clientY - rect.top}px`);
  };

  if (!isRouteAllowed) return null;

  const positionClass =
    placement === 'landing'
      ? 'fixed bottom-5 right-4 sm:right-5 z-40'
      : `fixed bottom-5 left-4 z-40 transition-[left] duration-200 ease-out ${
          sidebarCollapsed ? 'lg:left-[88px]' : 'lg:left-[262px]'
        }`;

  const ctaLabel =
    platformHint === 'android'
      ? 'Télécharger APK'
      : platformHint === 'ios'
      ? 'Installer sur iOS'
      : "Installer l'app";

  return (
    <AnimatePresence>
      {visible && (
        <motion.aside
          key={`mobile-promo-${placement}-${minimized ? 'min' : 'max'}`}
          aria-label="Installer l'application mobile MarketSim Quant"
          initial={{ opacity: 0, y: 28, scale: 0.92 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 20, scale: 0.92 }}
          transition={{ type: 'spring', stiffness: 320, damping: 26 }}
          className={positionClass}
          style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        >
          {minimized ? (
            /* ===== MODE PILULE MINIMISÉE ANIMÉE ===== */
            <motion.button
              type="button"
              onClick={() => handleToggleMinimize(false)}
              whileHover={{ scale: 1.04, y: -2 }}
              whileTap={{ scale: 0.97 }}
              className="group relative flex items-center gap-2.5 pl-2.5 pr-3.5 py-2 rounded-full quantum-glass-elevated quantum-border-conic shadow-2xl cursor-pointer overflow-hidden"
            >
              <span className="relative flex items-center justify-center w-7 h-7 rounded-full bg-gradient-to-br from-sky-500/25 via-violet-500/25 to-emerald-500/25 border border-sky-400/40">
                <motion.span
                  animate={{ rotate: [0, -10, 10, -6, 0] }}
                  transition={{ duration: 2.2, repeat: Infinity, repeatDelay: 2.6 }}
                  className="inline-flex"
                >
                  <Smartphone className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                </motion.span>
                <span className="absolute -top-0.5 -right-0.5 flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
                </span>
              </span>
              <div className="text-left leading-tight">
                <p className="text-[11px] font-bold text-ink-primary flex items-center gap-1">
                  App Mobile
                  <span className="text-[9px] font-mono font-bold px-1.5 py-0.2 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                    0 €
                  </span>
                </p>
                <p className="text-[10px] text-ink-tertiary">Android · iOS</p>
              </div>
              <ArrowUpRight className="w-3.5 h-3.5 text-sky-400 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
            </motion.button>
          ) : (
            /* ===== MODE PETIT PANNEAU PUBLICITAIRE ANIMÉ ===== */
            <div
              ref={cardRef}
              onMouseMove={handleMouseMove}
              className="group relative w-[min(342px,calc(100vw-92px))] sm:w-[348px] rounded-2xl quantum-glass-elevated quantum-border-conic overflow-hidden"
            >
              {/* Halo spotlight qui suit le curseur */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300 quantum-spotlight"
              />

              {/* Orbes lumineux d'ambiance animés */}
              <motion.div
                aria-hidden="true"
                animate={{ x: [0, 14, 0], y: [0, -8, 0], opacity: [0.18, 0.3, 0.18] }}
                transition={{ duration: 6.5, repeat: Infinity, ease: 'easeInOut' }}
                className="pointer-events-none absolute -top-10 -right-10 w-36 h-36 rounded-full bg-sky-500/35 blur-2xl"
              />
              <motion.div
                aria-hidden="true"
                animate={{ x: [0, -10, 0], y: [0, 8, 0], opacity: [0.14, 0.25, 0.14] }}
                transition={{ duration: 7.5, repeat: Infinity, ease: 'easeInOut' }}
                className="pointer-events-none absolute -bottom-12 -left-10 w-36 h-36 rounded-full bg-violet-500/35 blur-2xl"
              />

              {/* Contenu principal */}
              <div className="relative z-10 p-3.5">
                {/* Barre supérieure : badge + actions réduire / fermer */}
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-sky-500/12 border border-sky-400/30">
                    <Sparkles className="w-3 h-3 text-sky-400" aria-hidden="true" />
                    <span className="text-[9.5px] font-mono font-bold uppercase tracking-wider text-sky-400">
                      Nouveau · App Mobile
                    </span>
                  </div>

                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => handleToggleMinimize(true)}
                      title="Réduire en pastille"
                      aria-label="Réduire le panneau publicitaire mobile"
                      className="p-1 rounded-lg text-ink-tertiary hover:text-ink-primary hover:bg-surface-3/70 transition-colors"
                    >
                      <ChevronDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={handleDismiss}
                      title="Masquer pendant 7 jours"
                      aria-label="Fermer le panneau publicitaire mobile"
                      className="p-1 rounded-lg text-ink-tertiary hover:text-ink-primary hover:bg-surface-3/70 transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Corps : Mini smartphone animé + texte & CTA */}
                <div className="flex items-center gap-3">
                  <AnimatedPhoneMockup tickerIndex={tickerIndex} />

                  <div className="flex-1 min-w-0">
                    <h3 className="text-[13.5px] font-bold tracking-tight text-ink-primary leading-snug">
                      MarketSim dans votre{' '}
                      <span className="text-energy-gradient">poche</span>
                    </h3>

                    {/* Carrousel d'arguments en fondu vertical */}
                    <div className="relative h-[32px] mt-1 overflow-hidden">
                      <AnimatePresence mode="wait">
                        <motion.p
                          key={featureIndex}
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -8 }}
                          transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                          className="text-[11px] leading-[1.35] text-ink-secondary line-clamp-2"
                        >
                          {FEATURE_HIGHLIGHTS[featureIndex]}
                        </motion.p>
                      </AnimatePresence>
                    </div>

                    {/* Badges OS + bouton CTA avec reflet lumineux animé */}
                    <div className="mt-2.5 flex items-center gap-2">
                      <motion.div
                        whileHover={{ scale: 1.03 }}
                        whileTap={{ scale: 0.97 }}
                        className="flex-1"
                      >
                        <Link
                          to="/telecharger"
                          className="relative w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-[11.5px] font-bold text-white bg-gradient-to-r from-sky-500 via-indigo-500 to-emerald-500 shadow-[0_6px_18px_-4px_rgba(56,189,248,0.5)] hover:shadow-[0_10px_22px_-4px_rgba(56,189,248,0.68)] transition-shadow overflow-hidden"
                        >
                          {/* Reflet shimmer qui balaie le bouton */}
                          <motion.span
                            aria-hidden="true"
                            initial={{ x: '-140%' }}
                            animate={{ x: '240%' }}
                            transition={{
                              duration: 1.35,
                              repeat: Infinity,
                              repeatDelay: 2.8,
                              ease: 'easeInOut',
                            }}
                            className="pointer-events-none absolute inset-y-0 w-1/2 -skew-x-12 bg-gradient-to-r from-transparent via-white/35 to-transparent"
                          />
                          <Download className="w-3.5 h-3.5 shrink-0 relative z-10" aria-hidden="true" />
                          <span className="relative z-10 truncate">{ctaLabel}</span>
                          <ArrowUpRight className="w-3.5 h-3.5 shrink-0 relative z-10" aria-hidden="true" />
                        </Link>
                      </motion.div>
                    </div>
                  </div>
                </div>

                {/* Bandeau inférieur discret : plateformes + points de carrousel */}
                <div className="mt-2.5 pt-2 border-t border-subtle flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[10px] font-mono text-ink-tertiary">
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/25">
                      Android APK
                    </span>
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-400 border border-sky-500/25">
                      iOS PWA
                    </span>
                  </div>

                  {/* Indicateurs de slide */}
                  <div className="flex items-center gap-1" aria-hidden="true">
                    {FEATURE_HIGHLIGHTS.map((_, idx) => (
                      <span
                        key={idx}
                        className={`h-1 rounded-full transition-all duration-300 ${
                          idx === featureIndex
                            ? 'w-3.5 bg-sky-400'
                            : 'w-1 bg-slate-500/40'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </motion.aside>
      )}
    </AnimatePresence>
  );
};

/**
 * Mini encart promotionnel animé intégré en bas de la barre latérale (AppShell) :
 * reste toujours accessible même si le trader a masqué le panneau flottant.
 */
export const SidebarMobilePromoCard: React.FC<{ isCompact: boolean }> = ({ isCompact }) => {
  if (isStandaloneMode()) return null;

  if (isCompact) {
    return (
      <Link
        to="/telecharger"
        aria-label="Installer l'application mobile MarketSim"
        className="group relative flex items-center justify-center p-2 rounded-xl bg-gradient-to-br from-sky-500/15 via-violet-500/15 to-emerald-500/15 border border-sky-400/35 hover:border-sky-400/70 transition-all"
      >
        <motion.span
          animate={{ y: [0, -1.5, 0] }}
          transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
          className="inline-flex"
        >
          <Smartphone className="w-4 h-4 text-sky-400" aria-hidden="true" />
        </motion.span>
        <span className="absolute top-1 right-1 flex h-1.5 w-1.5">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
          <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-emerald-400" />
        </span>
        <span className="pointer-events-none opacity-0 translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-150 absolute left-full ml-3 px-2.5 py-1.5 rounded-lg bg-[#142035] border border-strong text-xs font-medium text-white whitespace-nowrap shadow-xl z-50">
          Installer l&apos;app mobile (Gratuit)
        </span>
      </Link>
    );
  }

  return (
    <Link
      to="/telecharger"
      className="group relative block rounded-xl p-2.5 overflow-hidden border border-sky-400/30 bg-gradient-to-r from-sky-500/12 via-violet-500/12 to-emerald-500/12 hover:border-sky-400/65 transition-all"
    >
      {/* Reflet doux au survol */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 -skew-x-12 bg-gradient-to-r from-transparent via-white/15 to-transparent group-hover:translate-x-[320%] transition-transform duration-700 ease-out"
      />
      <div className="relative z-10 flex items-center gap-2.5">
        <div className="relative w-8 h-8 rounded-lg bg-gradient-to-br from-sky-500/25 to-emerald-500/25 border border-sky-400/35 flex items-center justify-center shrink-0">
          <motion.span
            animate={{ y: [0, -1.5, 0], rotate: [-3, 3, -3] }}
            transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}
            className="inline-flex"
          >
            <Smartphone className="w-4 h-4 text-sky-400" aria-hidden="true" />
          </motion.span>
          <span className="absolute -top-0.5 -right-0.5 flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
          </span>
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="text-[11.5px] font-bold text-ink-primary truncate">
              App Mobile
            </span>
            <span className="text-[8.5px] font-mono font-bold px-1.5 py-0.2 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 shrink-0">
              GRATUIT
            </span>
          </div>
          <p className="text-[10px] text-ink-tertiary truncate">
            Android APK &amp; iOS PWA
          </p>
        </div>

        <ArrowUpRight className="w-3.5 h-3.5 text-sky-400 shrink-0 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
      </div>
    </Link>
  );
};
