import React, { useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Sparkles, Trophy, ShieldCheck, X } from 'lucide-react';

interface TradeCelebrationFXProps {
  show: boolean;
  message?: string;
  amount?: number;
  type?: 'PROFIT' | 'TAKE_PROFIT' | 'SOLVENCY' | 'VICTORY';
  onComplete?: () => void;
}

export const TradeCelebrationFX: React.FC<TradeCelebrationFXProps> = ({
  show,
  message = 'Take-Profit Atteint !',
  amount,
  type = 'PROFIT',
  onComplete,
}) => {
  useEffect(() => {
    if (!show || !onComplete) return;
    const timer = window.setTimeout(onComplete, 3200);
    return () => window.clearTimeout(timer);
  }, [show, onComplete]);

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          initial={{ opacity: 0, scale: 0.9, y: 18 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.94, y: -12 }}
          transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
          className="fixed bottom-6 right-6 z-[180] select-none max-w-sm"
        >
          <div className="relative overflow-hidden rounded-2xl border border-emerald-400/55 bg-gradient-to-br from-[#08201A]/96 via-[#0B1220]/96 to-[#071923]/96 p-4 shadow-[0_20px_48px_-10px_rgba(16,185,129,0.45)] backdrop-blur-md flex items-center gap-3.5">
            {/* Top specular hairline */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent via-emerald-300/80 to-transparent"
            />

            {/* Single one-shot celebrate pulse ring (zero infinite loop cost) */}
            <motion.span
              aria-hidden="true"
              initial={{ scale: 0.9, opacity: 0.65 }}
              animate={{ scale: 1.45, opacity: 0 }}
              transition={{ duration: 0.65, ease: 'easeOut' }}
              className="pointer-events-none absolute inset-0 rounded-2xl border border-emerald-400/50"
            />

            {/* Animated Vector Icon Badge */}
            <div className="relative w-11 h-11 rounded-xl bg-emerald-500/20 border border-emerald-400/50 flex items-center justify-center text-emerald-300 shadow-inner shrink-0">
              {type === 'VICTORY' ? (
                <Trophy className="w-6 h-6 text-amber-400" />
              ) : type === 'SOLVENCY' ? (
                <ShieldCheck className="w-6 h-6 text-violet-300" />
              ) : (
                <svg viewBox="0 0 24 24" className="w-6 h-6 text-emerald-300" fill="none">
                  <motion.path
                    d="M5 13 L9.5 17.5 L19 7"
                    stroke="currentColor"
                    strokeWidth="2.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    initial={{ pathLength: 0 }}
                    animate={{ pathLength: 1 }}
                    transition={{ duration: 0.38, ease: [0.16, 1, 0.3, 1] }}
                  />
                </svg>
              )}
            </div>

            {/* Notification Text */}
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5 text-[10px] font-mono font-bold uppercase tracking-wider text-emerald-400">
                <Sparkles className="w-3 h-3 text-emerald-300" />
                <span>EXÉCUTION CONFIRMÉE</span>
              </div>
              <h4 className="text-sm font-bold text-white tracking-tight truncate">{message}</h4>
              {amount != null && amount !== 0 && (
                <div className="text-base font-mono font-black text-emerald-300 tabular-nums mt-0.5">
                  {amount > 0 ? '+' : '-'}$
                  {Math.abs(amount).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </div>
              )}
            </div>

            {onComplete && (
              <button
                type="button"
                onClick={onComplete}
                aria-label="Fermer"
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}

            {/* Smooth 3.2s progress bar */}
            <span
              style={{
                animationName: 'toastCountdown',
                animationDuration: '3200ms',
                animationTimingFunction: 'linear',
                animationFillMode: 'forwards',
              }}
              className="absolute bottom-0 left-0 right-0 h-[2.5px] origin-left bg-gradient-to-r from-emerald-400 to-sky-400"
            />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
