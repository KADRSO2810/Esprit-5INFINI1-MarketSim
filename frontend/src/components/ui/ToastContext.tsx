import React, { createContext, useContext, useState, useCallback, useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useTheme } from '../../context/ThemeContext';
import { Info, AlertTriangle, X, Zap, Sparkles } from 'lucide-react';

export type ToastType = 'success' | 'error' | 'info' | 'warning' | 'trade' | 'ai';

interface ToastItem {
  id: string;
  type: ToastType;
  title: string;
  message?: string;
  durationMs: number;
}

interface ToastContextValue {
  notify: (type: ToastType, title: string, message?: string) => void;
  success: (title: string, message?: string) => void;
  error: (title: string, message?: string) => void;
  info: (title: string, message?: string) => void;
  warning: (title: string, message?: string) => void;
  trade: (title: string, message?: string) => void;
  ai: (title: string, message?: string) => void;
}

const ToastContext = createContext<ToastContextValue | undefined>(undefined);

interface ToastThemeMeta {
  chip: string;
  chipStyle: string;
  border: string;
  bgDark: string;
  bgLight: string;
  leftBar: string;
  topGlow: string;
  radial: string;
  bar: string;
  badge: string;
  halo: string;
}

const TOAST_STYLES: Record<ToastType, ToastThemeMeta> = {
  success: {
    chip: 'SUCCÈS',
    chipStyle: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/35',
    border: 'border-emerald-500/40',
    bgDark: 'bg-[#081A16]/96',
    bgLight: 'bg-white/96',
    leftBar: 'bg-gradient-to-b from-emerald-300 via-emerald-500 to-teal-500',
    topGlow: 'via-emerald-400/75',
    radial: 'radial-gradient(240px circle at 0% 0%, rgba(16,185,129,0.20), transparent 70%)',
    bar: 'bg-gradient-to-r from-emerald-400 to-teal-300',
    badge: 'bg-emerald-500/20 border border-emerald-400/45 text-emerald-300',
    halo: 'border-emerald-400/65',
  },
  error: {
    chip: 'ERREUR',
    chipStyle: 'bg-rose-500/20 text-rose-300 border-rose-400/35',
    border: 'border-rose-500/45',
    bgDark: 'bg-[#1C0B12]/96',
    bgLight: 'bg-white/96',
    leftBar: 'bg-gradient-to-b from-rose-300 via-rose-500 to-red-600',
    topGlow: 'via-rose-400/75',
    radial: 'radial-gradient(240px circle at 0% 0%, rgba(244,63,94,0.22), transparent 70%)',
    bar: 'bg-gradient-to-r from-rose-500 to-orange-400',
    badge: 'bg-rose-500/20 border border-rose-400/45 text-rose-300',
    halo: 'border-rose-400/65',
  },
  warning: {
    chip: 'ALERTE',
    chipStyle: 'bg-amber-500/20 text-amber-300 border-amber-400/35',
    border: 'border-amber-500/40',
    bgDark: 'bg-[#1A1308]/96',
    bgLight: 'bg-white/96',
    leftBar: 'bg-gradient-to-b from-amber-300 via-amber-500 to-orange-500',
    topGlow: 'via-amber-400/75',
    radial: 'radial-gradient(240px circle at 0% 0%, rgba(245,158,11,0.20), transparent 70%)',
    bar: 'bg-gradient-to-r from-amber-400 to-yellow-300',
    badge: 'bg-amber-500/20 border border-amber-400/45 text-amber-300',
    halo: 'border-amber-400/65',
  },
  info: {
    chip: 'INFO',
    chipStyle: 'bg-sky-500/20 text-sky-300 border-sky-400/35',
    border: 'border-sky-500/40',
    bgDark: 'bg-[#091526]/96',
    bgLight: 'bg-white/96',
    leftBar: 'bg-gradient-to-b from-sky-300 via-sky-500 to-blue-600',
    topGlow: 'via-sky-400/75',
    radial: 'radial-gradient(240px circle at 0% 0%, rgba(56,189,248,0.18), transparent 70%)',
    bar: 'bg-gradient-to-r from-sky-400 to-cyan-300',
    badge: 'bg-sky-500/20 border border-sky-400/45 text-sky-300',
    halo: 'border-sky-400/65',
  },
  trade: {
    chip: 'ORDRE EXÉCUTÉ',
    chipStyle: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/35',
    border: 'border-emerald-400/45',
    bgDark: 'bg-[#081A1B]/96',
    bgLight: 'bg-white/96',
    leftBar: 'bg-gradient-to-b from-emerald-300 via-teal-400 to-sky-500',
    topGlow: 'via-emerald-300/75',
    radial: 'radial-gradient(240px circle at 0% 0%, rgba(16,185,129,0.22), transparent 70%)',
    bar: 'bg-gradient-to-r from-emerald-400 via-teal-300 to-sky-400',
    badge: 'bg-emerald-500/20 border border-emerald-400/45 text-emerald-300',
    halo: 'border-emerald-400/65',
  },
  ai: {
    chip: 'IA QUANT',
    chipStyle: 'bg-violet-500/20 text-violet-300 border-violet-400/35',
    border: 'border-violet-400/45',
    bgDark: 'bg-[#120D24]/96',
    bgLight: 'bg-white/96',
    leftBar: 'bg-gradient-to-b from-violet-300 via-violet-500 to-sky-500',
    topGlow: 'via-violet-400/75',
    radial: 'radial-gradient(240px circle at 0% 0%, rgba(139,92,246,0.22), transparent 70%)',
    bar: 'bg-gradient-to-r from-violet-400 via-indigo-400 to-sky-400',
    badge: 'bg-violet-500/20 border border-violet-400/45 text-violet-300',
    halo: 'border-violet-400/65',
  },
};

const ToastGlyph: React.FC<{ type: ToastType; st: ToastThemeMeta }> = ({ type, st }) => (
  <div className={`relative w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${st.badge}`}>
    <motion.span
      aria-hidden="true"
      initial={{ scale: 0.85, opacity: 0.65 }}
      animate={{ scale: 1.5, opacity: 0 }}
      transition={{ duration: 0.5, ease: 'easeOut' }}
      className={`pointer-events-none absolute inset-0 rounded-[inherit] border ${st.halo}`}
    />
    {type === 'success' ? (
      <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none">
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
    ) : type === 'error' ? (
      <motion.svg
        viewBox="0 0 24 24"
        className="w-4 h-4"
        fill="none"
        initial={{ rotate: 0 }}
        animate={{ rotate: [0, -8, 8, -4, 0] }}
        transition={{ duration: 0.34, ease: 'easeOut' }}
      >
        <motion.path
          d="M7 7 L17 17"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
        />
        <motion.path
          d="M17 7 L7 17"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.2, delay: 0.08, ease: 'easeOut' }}
        />
      </motion.svg>
    ) : type === 'warning' ? (
      <AlertTriangle className="w-4 h-4" />
    ) : type === 'trade' ? (
      <Zap className="w-4 h-4" />
    ) : type === 'ai' ? (
      <Sparkles className="w-4 h-4" />
    ) : (
      <Info className="w-4 h-4" />
    )}
  </div>
);

const ToastCard: React.FC<{
  item: ToastItem;
  isDark: boolean;
  onRemove: (id: string) => void;
}> = ({ item, isDark, onRemove }) => {
  const st = TOAST_STYLES[item.type];
  const [hovered, setHovered] = useState(false);
  const remainingRef = useRef(item.durationMs);
  const startedAtRef = useRef(Date.now());

  useEffect(() => {
    if (hovered) {
      const elapsed = Date.now() - startedAtRef.current;
      remainingRef.current = Math.max(300, remainingRef.current - elapsed);
      return;
    }
    startedAtRef.current = Date.now();
    const timer = window.setTimeout(() => {
      onRemove(item.id);
    }, remainingRef.current);
    return () => window.clearTimeout(timer);
  }, [hovered, item.id, onRemove]);

  return (
    <motion.div
      role={item.type === 'error' ? 'alert' : 'status'}
      initial={{ opacity: 0, x: 32, scale: 0.96 }}
      animate={
        item.type === 'error'
          ? { opacity: 1, x: [20, -4, 4, -2, 0], scale: 1 }
          : { opacity: 1, x: 0, scale: 1 }
      }
      exit={{ opacity: 0, x: 28, scale: 0.96 }}
      transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className={`pointer-events-auto relative overflow-hidden flex items-start gap-3 p-3.5 pl-4 rounded-2xl border backdrop-blur-md shadow-[0_20px_48px_-12px_rgba(2,6,23,0.75)] ${
        isDark ? st.bgDark : st.bgLight
      } ${st.border}`}
    >
      {/* Top specular highlight */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent ${st.topGlow} to-transparent`}
      />

      {/* Corner radial sheen (zero blur filter cost) */}
      <span
        aria-hidden="true"
        style={{ background: st.radial }}
        className="pointer-events-none absolute inset-0"
      />

      {/* Left glowing edge bar */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute left-0 top-2.5 bottom-2.5 w-1 rounded-r-full ${st.leftBar}`}
      />

      <ToastGlyph type={item.type} st={st} />

      <div className="relative z-10 flex-1 min-w-0">
        <div className="flex items-center gap-1.5 mb-0.5">
          <span
            className={`text-[9px] font-mono font-bold tracking-wider px-1.5 py-0.2 rounded border ${st.chipStyle}`}
          >
            {st.chip}
          </span>
          <span className="text-[10px] font-mono text-slate-400">
            {hovered ? 'En pause' : 'Live'}
          </span>
        </div>
        <p className={`text-xs font-bold leading-snug ${isDark ? 'text-white' : 'text-slate-900'}`}>
          {item.title}
        </p>
        {item.message && (
          <p
            className={`text-[11px] mt-0.5 leading-relaxed break-words ${
              isDark ? 'text-slate-300' : 'text-slate-600'
            }`}
          >
            {item.message}
          </p>
        )}
      </div>

      <button
        type="button"
        onClick={() => onRemove(item.id)}
        className={`relative z-10 transition-colors duration-150 p-1 rounded-lg ${
          isDark
            ? 'text-slate-500 hover:text-white hover:bg-white/10'
            : 'text-slate-400 hover:text-slate-800 hover:bg-black/5'
        }`}
        aria-label="Fermer la notification"
      >
        <X className="w-3.5 h-3.5" />
      </button>

      {/* Auto-dismiss countdown progress (pauses smoothly on hover) */}
      <span
        style={{
          animationName: 'toastCountdown',
          animationDuration: `${item.durationMs}ms`,
          animationTimingFunction: 'linear',
          animationFillMode: 'forwards',
          animationPlayState: hovered ? 'paused' : 'running',
        }}
        className={`absolute bottom-0 left-0 right-0 h-[2.5px] origin-left ${st.bar}`}
      />
    </motion.div>
  );
};

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isDark } = useTheme();
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const remove = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback((type: ToastType, title: string, message?: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const durationMs = type === 'error' || type === 'warning' ? 6200 : 4400;
    setToasts((prev) => [...prev.slice(-3), { id, type, title, message, durationMs }]);
  }, []);

  const value: ToastContextValue = {
    notify,
    success: (title, msg) => notify('success', title, msg),
    error: (title, msg) => notify('error', title, msg),
    info: (title, msg) => notify('info', title, msg),
    warning: (title, msg) => notify('warning', title, msg),
    trade: (title, msg) => notify('trade', title, msg),
    ai: (title, msg) => notify('ai', title, msg),
  };

  return (
    <ToastContext.Provider value={value}>
      {children}
      {/* Toast viewport — top-right below header bar, never collides with bottom panels */}
      <div
        aria-live="polite"
        className="fixed top-16 right-4 z-[200] flex flex-col gap-2.5 w-full max-w-[390px] pointer-events-none px-4 sm:px-0"
      >
        <AnimatePresence initial={false}>
          {toasts.map((t) => (
            <ToastCard key={t.id} item={t} isDark={isDark} onRemove={remove} />
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
};

export const useToast = () => {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
};
