import React, { useRef } from 'react';

export type GlowTheme = 'trading' | 'actuary' | 'bank' | 'vip' | 'neutral' | 'bullish' | 'bearish';

interface FinancialGlowCardProps {
  children: React.ReactNode;
  theme?: GlowTheme;
  className?: string;
  onClick?: () => void;
  interactive?: boolean;
  animatedBorder?: boolean;
}

const THEME_STYLES: Record<GlowTheme, { border: string; glow: string; spotlight: string }> = {
  trading: {
    border: 'border-sky-500/30 hover:border-sky-400/60',
    glow: 'hover:shadow-[0_0_24px_-4px_rgba(56,189,248,0.28)]',
    spotlight: 'rgba(56, 189, 248, 0.12)',
  },
  actuary: {
    border: 'border-purple-500/35 hover:border-purple-400/70',
    glow: 'hover:shadow-[0_0_28px_-4px_rgba(168,85,247,0.32)]',
    spotlight: 'rgba(168, 85, 247, 0.14)',
  },
  bank: {
    border: 'border-cyan-500/30 hover:border-cyan-400/60',
    glow: 'hover:shadow-[0_0_24px_-4px_rgba(6,182,212,0.28)]',
    spotlight: 'rgba(6, 182, 212, 0.12)',
  },
  vip: {
    border: 'border-amber-500/35 hover:border-amber-400/70',
    glow: 'hover:shadow-[0_0_28px_-4px_rgba(245,158,11,0.32)]',
    spotlight: 'rgba(245, 158, 11, 0.14)',
  },
  bullish: {
    border: 'border-emerald-500/35 hover:border-emerald-400/70',
    glow: 'hover:shadow-[0_0_24px_-4px_rgba(34,197,94,0.32)]',
    spotlight: 'rgba(34, 197, 94, 0.12)',
  },
  bearish: {
    border: 'border-rose-500/35 hover:border-rose-400/70',
    glow: 'hover:shadow-[0_0_24px_-4px_rgba(239,68,68,0.32)]',
    spotlight: 'rgba(239, 68, 68, 0.12)',
  },
  neutral: {
    border: 'border-slate-800 hover:border-slate-700',
    glow: 'hover:shadow-lg',
    spotlight: 'rgba(148, 163, 184, 0.08)',
  },
};

export const FinancialGlowCard: React.FC<FinancialGlowCardProps> = ({
  children,
  theme = 'trading',
  className = '',
  onClick,
  interactive = true,
  animatedBorder = false,
}) => {
  const spotlightRef = useRef<HTMLDivElement>(null);
  const themeStyle = THEME_STYLES[theme];

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!interactive || !spotlightRef.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    spotlightRef.current.style.opacity = '1';
    spotlightRef.current.style.background = `radial-gradient(360px circle at ${x}px ${y}px, ${themeStyle.spotlight}, transparent 65%)`;
  };

  const handleMouseLeave = () => {
    if (spotlightRef.current) {
      spotlightRef.current.style.opacity = '0';
    }
  };

  return (
    <div
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      onClick={onClick}
      className={`relative overflow-hidden rounded-2xl bg-gradient-to-b from-surface-2 to-surface-1 p-5 transition-[border-color,box-shadow] duration-150 border shadow-elev-1 ${
        themeStyle.border
      } ${themeStyle.glow} ${animatedBorder ? 'glow-border-animated' : ''} ${
        interactive ? 'cursor-pointer' : ''
      } ${className}`}
    >
      {/* Dynamic Cursor Spotlight via direct DOM style (0 React re-renders per pixel) */}
      {interactive && (
        <div
          ref={spotlightRef}
          aria-hidden="true"
          style={{ opacity: 0 }}
          className="pointer-events-none absolute -inset-px transition-opacity duration-200 z-0"
        />
      )}

      {/* Content */}
      <div className="relative z-10">{children}</div>
    </div>
  );
};
