import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Sun, Moon } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';

interface ThemeToggleProps {
  compact?: boolean;
  className?: string;
}

export const ThemeToggle: React.FC<ThemeToggleProps> = ({
  compact = false,
  className = '',
}) => {
  const { isDark, toggleTheme } = useTheme();

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? 'Passer en mode clair' : 'Passer en mode sombre'}
      title={isDark ? 'Activer le thème Clair (Daylight)' : 'Activer le thème Sombre (Obsidian Quant)'}
      className={`group relative overflow-hidden inline-flex items-center gap-2 rounded-xl border transition-colors duration-150 active:scale-[0.96] select-none ${
        compact ? 'p-1.5' : 'px-2.5 py-1.5'
      } ${
        isDark
          ? 'bg-[#101A2B]/90 border-sky-500/30 hover:border-amber-400/60 text-slate-200 shadow-[0_0_16px_-6px_rgba(56,189,248,0.4)] hover:shadow-[0_0_20px_-4px_rgba(251,191,36,0.45)]'
          : 'bg-white/95 border-slate-300 hover:border-indigo-400 text-slate-800 shadow-[0_4px_14px_-4px_rgba(15,23,42,0.14)]'
      } ${className}`}
    >
      {/* Ambient hover sheen */}
      <span
        className={`pointer-events-none absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300 ${
          isDark
            ? 'bg-gradient-to-r from-amber-500/10 via-sky-500/10 to-violet-500/10'
            : 'bg-gradient-to-r from-indigo-500/10 via-sky-500/10 to-amber-500/10'
        }`}
      />

      <span className="relative flex h-5 w-5 items-center justify-center rounded-lg overflow-hidden">
        <AnimatePresence mode="wait" initial={false}>
          {isDark ? (
            <motion.span
              key="moon"
              initial={{ rotate: -65, scale: 0.5, opacity: 0 }}
              animate={{ rotate: 0, scale: 1, opacity: 1 }}
              exit={{ rotate: 65, scale: 0.5, opacity: 0 }}
              transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
              className="flex items-center justify-center text-sky-400 group-hover:text-amber-300 transition-colors"
            >
              <Moon className="w-4 h-4" />
            </motion.span>
          ) : (
            <motion.span
              key="sun"
              initial={{ rotate: 65, scale: 0.5, opacity: 0 }}
              animate={{ rotate: 0, scale: 1, opacity: 1 }}
              exit={{ rotate: -65, scale: 0.5, opacity: 0 }}
              transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
              className="flex items-center justify-center text-amber-500 group-hover:text-indigo-600 transition-colors"
            >
              <Sun className="w-4 h-4" />
            </motion.span>
          )}
        </AnimatePresence>
      </span>

      {!compact && (
        <span className="relative hidden md:inline text-[11px] font-mono font-semibold tracking-tight">
          {isDark ? 'Dark' : 'Light'}
        </span>
      )}
    </button>
  );
};
