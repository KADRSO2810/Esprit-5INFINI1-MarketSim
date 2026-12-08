import React from 'react';
import { LucideIcon } from 'lucide-react';

interface StatCardProps {
  label: string;
  value: React.ReactNode;
  subValue?: React.ReactNode;
  icon?: LucideIcon;
  accent?: 'cyan' | 'violet' | 'bullish' | 'bearish' | 'warning' | 'neutral';
  className?: string;
}

const ACCENT_MAP = {
  cyan: 'text-sky-400 bg-sky-500/12 border-sky-500/30',
  violet: 'text-violet-400 bg-violet-500/12 border-violet-500/30',
  bullish: 'text-emerald-400 bg-emerald-500/12 border-emerald-500/30',
  bearish: 'text-rose-400 bg-rose-500/12 border-rose-500/30',
  warning: 'text-amber-400 bg-amber-500/12 border-amber-500/30',
  neutral: 'text-slate-400 bg-slate-500/12 border-slate-500/30',
};

const TOP_GLOW_MAP = {
  cyan: 'via-sky-400/60',
  violet: 'via-violet-400/60',
  bullish: 'via-emerald-400/60',
  bearish: 'via-rose-400/60',
  warning: 'via-amber-400/60',
  neutral: 'via-slate-400/25',
};

const CORNER_RADIAL_MAP = {
  cyan: 'radial-gradient(circle at 100% 0%, rgba(56,189,248,0.16), transparent 65%)',
  violet: 'radial-gradient(circle at 100% 0%, rgba(139,92,246,0.16), transparent 65%)',
  bullish: 'radial-gradient(circle at 100% 0%, rgba(34,197,94,0.16), transparent 65%)',
  bearish: 'radial-gradient(circle at 100% 0%, rgba(239,68,68,0.16), transparent 65%)',
  warning: 'radial-gradient(circle at 100% 0%, rgba(245,158,11,0.16), transparent 65%)',
  neutral: 'radial-gradient(circle at 100% 0%, rgba(148,163,184,0.10), transparent 65%)',
};

export const StatCard: React.FC<StatCardProps> = ({
  label,
  value,
  subValue,
  icon: Icon,
  accent = 'neutral',
  className = '',
}) => (
  <div
    className={`workstation-panel card-interactive rounded-xl px-4 py-3.5 relative overflow-hidden group ${className}`}
  >
    {/* Corner Ambient Glow (CSS radial-gradient -> 0 blur filter cost) */}
    <span
      aria-hidden="true"
      style={{ background: CORNER_RADIAL_MAP[accent] }}
      className="pointer-events-none absolute inset-0 opacity-65 group-hover:opacity-100 transition-opacity duration-200"
    />

    {/* Subtle hairline illumination on hover */}
    <span
      aria-hidden="true"
      className={`pointer-events-none absolute inset-x-3 top-0 h-[1.5px] bg-gradient-to-r from-transparent ${TOP_GLOW_MAP[accent]} to-transparent opacity-60 group-hover:opacity-100 transition-opacity duration-200`}
    />

    <div className="relative z-10 flex items-center justify-between gap-2 mb-1.5">
      <span className="text-[11px] font-medium uppercase tracking-wider text-ink-tertiary truncate">
        {label}
      </span>
      {Icon && (
        <span
          className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 transition-colors duration-150 shadow-sm ${ACCENT_MAP[accent]}`}
        >
          <Icon className="w-3.5 h-3.5" />
        </span>
      )}
    </div>
    <div className="relative z-10 text-lg sm:text-xl font-bold font-display tabular-nums text-ink-primary tracking-tight leading-snug">
      {value}
    </div>
    {subValue && (
      <div className="relative z-10 text-[11px] font-mono tabular-nums text-ink-tertiary mt-1 truncate">
        {subValue}
      </div>
    )}
  </div>
);
