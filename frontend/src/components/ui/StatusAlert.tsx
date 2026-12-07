import React, { useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { AlertTriangle, Info, X } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';

export type StatusAlertVariant = 'error' | 'success' | 'warning' | 'info';

interface StatusAlertProps {
  variant: StatusAlertVariant;
  title?: string;
  message: React.ReactNode;
  subtext?: React.ReactNode;
  action?: React.ReactNode;
  onDismiss?: () => void;
  compact?: boolean;
  className?: string;
  animKey?: string | number;
}

const VARIANT_CONFIG: Record<
  StatusAlertVariant,
  {
    defaultTitle: string;
    darkContainer: string;
    lightContainer: string;
    leftBar: string;
    topGlow: string;
    cornerRadial: string;
    badgeBg: string;
    haloBorder: string;
    titleColor: string;
    lightTitleColor: string;
    textColor: string;
    lightTextColor: string;
    chipLabel: string;
    chipStyle: string;
  }
> = {
  success: {
    defaultTitle: 'Opération réussie',
    darkContainer: 'bg-[#081915]/95 border-emerald-500/35 shadow-[0_12px_30px_-10px_rgba(16,185,129,0.28)]',
    lightContainer: 'bg-emerald-50/95 border-emerald-300 shadow-[0_10px_24px_-10px_rgba(16,185,129,0.2)]',
    leftBar: 'bg-gradient-to-b from-emerald-300 via-emerald-500 to-teal-500',
    topGlow: 'via-emerald-400/70',
    cornerRadial: 'radial-gradient(240px circle at 0% 0%, rgba(16,185,129,0.18), transparent 70%)',
    badgeBg: 'bg-emerald-500/20 border-emerald-400/45 text-emerald-300',
    haloBorder: 'border-emerald-400/60',
    titleColor: 'text-emerald-200',
    lightTitleColor: 'text-emerald-900',
    textColor: 'text-emerald-100/85',
    lightTextColor: 'text-emerald-800',
    chipLabel: 'SUCCÈS',
    chipStyle: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/35',
  },
  error: {
    defaultTitle: 'Action refusée',
    darkContainer: 'bg-[#1B0B12]/95 border-rose-500/40 shadow-[0_12px_30px_-10px_rgba(244,63,94,0.32)]',
    lightContainer: 'bg-rose-50/95 border-rose-300 shadow-[0_10px_24px_-10px_rgba(244,63,94,0.2)]',
    leftBar: 'bg-gradient-to-b from-rose-300 via-rose-500 to-red-600',
    topGlow: 'via-rose-400/70',
    cornerRadial: 'radial-gradient(240px circle at 0% 0%, rgba(244,63,94,0.20), transparent 70%)',
    badgeBg: 'bg-rose-500/20 border-rose-400/45 text-rose-300',
    haloBorder: 'border-rose-400/60',
    titleColor: 'text-rose-200',
    lightTitleColor: 'text-rose-900',
    textColor: 'text-rose-100/85',
    lightTextColor: 'text-rose-800',
    chipLabel: 'ERREUR',
    chipStyle: 'bg-rose-500/20 text-rose-300 border-rose-400/35',
  },
  warning: {
    defaultTitle: 'Attention requise',
    darkContainer: 'bg-[#1B1408]/95 border-amber-500/40 shadow-[0_12px_30px_-10px_rgba(245,158,11,0.25)]',
    lightContainer: 'bg-amber-50/95 border-amber-300 shadow-[0_10px_24px_-10px_rgba(245,158,11,0.18)]',
    leftBar: 'bg-gradient-to-b from-amber-300 via-amber-500 to-orange-500',
    topGlow: 'via-amber-400/70',
    cornerRadial: 'radial-gradient(240px circle at 0% 0%, rgba(245,158,11,0.18), transparent 70%)',
    badgeBg: 'bg-amber-500/20 border-amber-400/45 text-amber-300',
    haloBorder: 'border-amber-400/60',
    titleColor: 'text-amber-200',
    lightTitleColor: 'text-amber-900',
    textColor: 'text-amber-100/85',
    lightTextColor: 'text-amber-800',
    chipLabel: 'ALERTE',
    chipStyle: 'bg-amber-500/20 text-amber-300 border-amber-400/35',
  },
  info: {
    defaultTitle: 'Information',
    darkContainer: 'bg-[#091526]/95 border-sky-500/35 shadow-[0_12px_30px_-10px_rgba(56,189,248,0.24)]',
    lightContainer: 'bg-sky-50/95 border-sky-300 shadow-[0_10px_24px_-10px_rgba(56,189,248,0.18)]',
    leftBar: 'bg-gradient-to-b from-sky-300 via-sky-500 to-blue-600',
    topGlow: 'via-sky-400/70',
    cornerRadial: 'radial-gradient(240px circle at 0% 0%, rgba(56,189,248,0.18), transparent 70%)',
    badgeBg: 'bg-sky-500/20 border-sky-400/45 text-sky-300',
    haloBorder: 'border-sky-400/60',
    titleColor: 'text-sky-200',
    lightTitleColor: 'text-sky-900',
    textColor: 'text-sky-100/85',
    lightTextColor: 'text-sky-800',
    chipLabel: 'INFO',
    chipStyle: 'bg-sky-500/20 text-sky-300 border-sky-400/35',
  },
};

export const AnimatedStatusGlyph: React.FC<{
  variant: StatusAlertVariant;
  compact?: boolean;
}> = ({ variant, compact = false }) => {
  const cfg = VARIANT_CONFIG[variant];
  const boxSize = compact ? 'w-7 h-7 rounded-lg' : 'w-8 h-8 rounded-xl';
  const svgSize = compact ? 'w-4 h-4' : 'w-[18px] h-[18px]';

  return (
    <div className={`relative ${boxSize} border flex items-center justify-center shrink-0 ${cfg.badgeBg}`}>
      {/* Single one-shot halo expansion on mount (0 continuous loop cost) */}
      <motion.span
        aria-hidden="true"
        initial={{ scale: 0.85, opacity: 0.65 }}
        animate={{ scale: 1.5, opacity: 0 }}
        transition={{ duration: 0.52, ease: 'easeOut' }}
        className={`pointer-events-none absolute inset-0 rounded-[inherit] border ${cfg.haloBorder}`}
      />

      {variant === 'success' && (
        <svg viewBox="0 0 24 24" className={svgSize} fill="none">
          <motion.path
            d="M5.5 12.5 L10 17 L18.5 7.5"
            stroke="currentColor"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.34, ease: [0.16, 1, 0.3, 1] }}
          />
        </svg>
      )}

      {variant === 'error' && (
        <motion.svg
          viewBox="0 0 24 24"
          className={svgSize}
          fill="none"
          initial={{ rotate: 0 }}
          animate={{ rotate: [0, -8, 8, -4, 0] }}
          transition={{ duration: 0.36, ease: 'easeOut' }}
        >
          <motion.path
            d="M7 7 L17 17"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
          />
          <motion.path
            d="M17 7 L7 17"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.22, delay: 0.08, ease: 'easeOut' }}
          />
        </motion.svg>
      )}

      {variant === 'warning' && <AlertTriangle className={svgSize} />}
      {variant === 'info' && <Info className={svgSize} />}
    </div>
  );
};

export const StatusAlert: React.FC<StatusAlertProps> = ({
  variant,
  title,
  message,
  subtext,
  action,
  onDismiss,
  compact = false,
  className = '',
  animKey,
}) => {
  const { isDark } = useTheme();
  const cfg = VARIANT_CONFIG[variant];
  const prevMsgRef = useRef(animKey);
  useEffect(() => {
    prevMsgRef.current = animKey;
  }, [animKey]);

  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={`${variant}-${animKey ?? 'static'}`}
        role={variant === 'error' ? 'alert' : 'status'}
        initial={{ opacity: 0, y: -6, scale: 0.985, x: 0 }}
        animate={
          variant === 'error'
            ? { opacity: 1, y: 0, scale: 1, x: [0, -5, 5, -3, 2, 0] }
            : { opacity: 1, y: 0, scale: 1, x: 0 }
        }
        exit={{ opacity: 0, y: -4, scale: 0.985 }}
        transition={{ duration: variant === 'error' ? 0.34 : 0.22, ease: [0.16, 1, 0.3, 1] }}
        className={`relative overflow-hidden rounded-2xl border ${
          compact ? 'px-3 py-2.5' : 'px-3.5 py-3'
        } ${isDark ? cfg.darkContainer : cfg.lightContainer} ${className}`}
      >
        {/* Top specular hairline */}
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent ${cfg.topGlow} to-transparent`}
        />

        {/* Soft radial corner highlight (zero CSS filter blur) */}
        <span
          aria-hidden="true"
          style={{ background: cfg.cornerRadial }}
          className="pointer-events-none absolute inset-0"
        />

        {/* Left status glowing accent bar */}
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute left-0 top-2 bottom-2 w-1 rounded-r-full ${cfg.leftBar}`}
        />

        <div className="relative z-10 flex items-start gap-3 pl-1.5">
          <AnimatedStatusGlyph variant={variant} compact={compact} />

          <div className="flex-1 min-w-0">
            <div className="flex items-center flex-wrap gap-1.5">
              <span
                className={`text-[9px] font-mono font-bold tracking-wider px-1.5 py-0.5 rounded border ${cfg.chipStyle}`}
              >
                {cfg.chipLabel}
              </span>
              <span
                className={`${compact ? 'text-[11px]' : 'text-xs'} font-bold tracking-tight ${
                  isDark ? cfg.titleColor : cfg.lightTitleColor
                }`}
              >
                {title || cfg.defaultTitle}
              </span>
            </div>

            <div
              className={`${compact ? 'text-[11px]' : 'text-xs'} mt-1 leading-relaxed break-words ${
                isDark ? cfg.textColor : cfg.lightTextColor
              }`}
            >
              {message}
            </div>

            {subtext && (
              <div className="text-[10px] font-mono opacity-80 mt-1 leading-snug">
                {subtext}
              </div>
            )}

            {action && <div className="mt-2">{action}</div>}
          </div>

          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Fermer le message"
              className={`p-1 rounded-lg transition-colors duration-150 shrink-0 ${
                isDark
                  ? 'text-slate-400 hover:text-white hover:bg-white/10'
                  : 'text-slate-500 hover:text-slate-900 hover:bg-black/5'
              }`}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </motion.div>
    </AnimatePresence>
  );
};
