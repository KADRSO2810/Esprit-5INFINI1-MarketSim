/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      colors: {
        obsidian: {
          950: '#070B14',
          900: '#0B1220',
          850: '#101A2B',
          800: '#142035',
          750: '#192841',
        },
        quant: {
          cyan: '#38BDF8',
          blue: '#3B82F6',
          violet: '#8B5CF6',
          bullish: '#22C55E',
          bearish: '#EF4444',
          neutral: '#94A3B8',
          warning: '#F59E0B',
        },
        market: {
          dark: '#070B14',
          card: '#101A2B',
          accent: '#38BDF8',
          success: '#22C55E',
          danger: '#EF4444',
          warning: '#F59E0B',
        }
      },
      borderColor: {
        subtle: 'rgba(148, 163, 184, 0.12)',
        strong: 'rgba(148, 163, 184, 0.24)',
      },
      boxShadow: {
        'panel': '0 10px 30px -10px rgba(0, 0, 0, 0.65), inset 0 1px 0 0 rgba(255, 255, 255, 0.04)',
        'panel-hover': '0 16px 36px -12px rgba(0, 0, 0, 0.78), inset 0 1px 0 0 rgba(255, 255, 255, 0.07)',
        'glow-cyan': '0 0 26px -6px rgba(56, 189, 248, 0.34)',
        'glow-violet': '0 0 26px -6px rgba(139, 92, 246, 0.34)',
        'glow-bull': '0 0 22px -6px rgba(34, 197, 94, 0.3)',
        'glow-bear': '0 0 22px -6px rgba(239, 68, 68, 0.3)',
      },
      keyframes: {
        shimmer: {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' },
        },
        fadeSlideUp: {
          '0%': { opacity: '0', transform: 'translateY(8px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        toastIn: {
          '0%': { opacity: '0', transform: 'translateY(12px) scale(0.96)' },
          '100%': { opacity: '1', transform: 'translateY(0) scale(1)' },
        },
        toastProgress: {
          '0%': { transform: 'scaleX(1)' },
          '100%': { transform: 'scaleX(0)' },
        },
        marquee: {
          '0%': { transform: 'translateX(0%)' },
          '100%': { transform: 'translateX(-50%)' },
        },
        orbitalSpin: {
          '0%': { transform: 'rotate(0deg)' },
          '100%': { transform: 'rotate(360deg)' },
        },
        orbitalReverse: {
          '0%': { transform: 'rotate(360deg)' },
          '100%': { transform: 'rotate(0deg)' },
        },
        aiBarSweep: {
          '0%': { transform: 'translateX(-100%)' },
          '100%': { transform: 'translateX(260%)' },
        },
        drawLine: {
          '0%': { strokeDashoffset: '1000' },
          '100%': { strokeDashoffset: '0' },
        },
        pulseGlowBull: {
          '0%, 100%': { boxShadow: '0 0 8px rgba(34, 197, 94, 0.25), inset 0 0 4px rgba(34, 197, 94, 0.15)' },
          '50%': { boxShadow: '0 0 22px rgba(34, 197, 94, 0.65), inset 0 0 10px rgba(34, 197, 94, 0.35)' },
        },
        pulseGlowBear: {
          '0%, 100%': { boxShadow: '0 0 8px rgba(239, 68, 68, 0.25), inset 0 0 4px rgba(239, 68, 68, 0.15)' },
          '50%': { boxShadow: '0 0 22px rgba(239, 68, 68, 0.65), inset 0 0 10px rgba(239, 68, 68, 0.35)' },
        },
        pulseGlowActuary: {
          '0%, 100%': { boxShadow: '0 0 8px rgba(168, 85, 247, 0.25), inset 0 0 4px rgba(168, 85, 247, 0.15)' },
          '50%': { boxShadow: '0 0 24px rgba(168, 85, 247, 0.6), inset 0 0 12px rgba(168, 85, 247, 0.3)' },
        },
        pulseGlowGold: {
          '0%, 100%': { boxShadow: '0 0 8px rgba(245, 158, 11, 0.25), inset 0 0 4px rgba(245, 158, 11, 0.15)' },
          '50%': { boxShadow: '0 0 24px rgba(245, 158, 11, 0.65), inset 0 0 12px rgba(245, 158, 11, 0.35)' },
        },
        pulseGlowCyan: {
          '0%, 100%': { boxShadow: '0 0 8px rgba(56, 189, 248, 0.25), inset 0 0 4px rgba(56, 189, 248, 0.15)' },
          '50%': { boxShadow: '0 0 22px rgba(56, 189, 248, 0.6), inset 0 0 10px rgba(56, 189, 248, 0.3)' },
        },
        radarSweep: {
          '0%': { transform: 'rotate(0deg)' },
          '100%': { transform: 'rotate(360deg)' },
        },
        floatSlow: {
          '0%, 100%': { transform: 'translateY(0px)' },
          '50%': { transform: 'translateY(-6px)' },
        },
        seismicRipple: {
          '0%': { transform: 'scale(0.98)', opacity: '0.8' },
          '50%': { transform: 'scale(1.02)', opacity: '1' },
          '100%': { transform: 'scale(1)', opacity: '0.9' },
        },
        borderGlowShift: {
          '0%, 100%': { backgroundPosition: '0% 50%' },
          '50%': { backgroundPosition: '100% 50%' },
        },
        auroraDrift1: {
          '0%, 100%': { transform: 'translate3d(0px, 0px, 0) scale(1)' },
          '33%': { transform: 'translate3d(60px, -40px, 0) scale(1.12)' },
          '66%': { transform: 'translate3d(-40px, 35px, 0) scale(0.95)' },
        },
        auroraDrift2: {
          '0%, 100%': { transform: 'translate3d(0px, 0px, 0) scale(1.05)' },
          '33%': { transform: 'translate3d(-70px, 45px, 0) scale(0.92)' },
          '66%': { transform: 'translate3d(45px, -30px, 0) scale(1.15)' },
        },
        auroraDrift3: {
          '0%, 100%': { transform: 'translate3d(0px, 0px, 0) scale(1)' },
          '50%': { transform: 'translate3d(50px, -55px, 0) scale(1.18)' },
        },
        scanSweep: {
          '0%': { transform: 'translateY(-15vh)', opacity: '0' },
          '15%': { opacity: '0.65' },
          '85%': { opacity: '0.65' },
          '100%': { transform: 'translateY(115vh)', opacity: '0' },
        },
      },
      animation: {
        shimmer: 'shimmer 1.8s linear infinite',
        'fade-slide-up': 'fadeSlideUp 0.28s cubic-bezier(0.16, 1, 0.3, 1) forwards',
        'fade-in': 'fadeIn 0.22s ease-out forwards',
        'toast-in': 'toastIn 0.25s cubic-bezier(0.16, 1, 0.3, 1) forwards',
        'toast-progress': 'toastProgress 4.5s linear forwards',
        marquee: 'marquee 48s linear infinite',
        'marquee-fast': 'marquee 28s linear infinite',
        'orbital-spin': 'orbitalSpin 2.2s linear infinite',
        'pulse-glow-bull': 'pulseGlowBull 2.4s ease-in-out infinite',
        'pulse-glow-bear': 'pulseGlowBear 2.4s ease-in-out infinite',
        'pulse-glow-actuary': 'pulseGlowActuary 2.8s ease-in-out infinite',
        'pulse-glow-gold': 'pulseGlowGold 2.5s ease-in-out infinite',
        'pulse-glow-cyan': 'pulseGlowCyan 2.5s ease-in-out infinite',
        'radar-sweep': 'radarSweep 4s linear infinite',
        'float-slow': 'floatSlow 4s ease-in-out infinite',
        'seismic-ripple': 'seismicRipple 0.8s ease-out',
        'border-glow-shift': 'borderGlowShift 4s ease infinite',
        'orbital-reverse': 'orbitalReverse 3.1s linear infinite',
        'ai-sweep': 'aiBarSweep 2.4s ease-in-out infinite',
        'draw-line': 'drawLine 0.85s cubic-bezier(0.16, 1, 0.3, 1) forwards',
        'aurora-1': 'auroraDrift1 18s ease-in-out infinite',
        'aurora-2': 'auroraDrift2 22s ease-in-out infinite',
        'aurora-3': 'auroraDrift3 26s ease-in-out infinite',
        'scan-sweep': 'scanSweep 9s ease-in-out infinite',
      }
    },
  },
  plugins: [],
}
