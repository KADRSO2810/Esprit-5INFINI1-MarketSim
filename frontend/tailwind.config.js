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
        display: ['Space Grotesk', 'Inter', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
        sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      colors: {
        /* Semantic Quantum Glass / Neon Obsidian tokens (Dark & Light reactive with alpha support) */
        surface: {
          0: 'rgb(var(--surface-0-rgb) / <alpha-value>)',
          1: 'rgb(var(--surface-1-rgb) / <alpha-value>)',
          2: 'rgb(var(--surface-2-rgb) / <alpha-value>)',
          3: 'rgb(var(--surface-3-rgb) / <alpha-value>)',
          4: 'rgb(var(--surface-4-rgb) / <alpha-value>)',
        },
        ink: {
          primary: 'rgb(var(--text-primary-rgb) / <alpha-value>)',
          secondary: 'rgb(var(--text-secondary-rgb) / <alpha-value>)',
          tertiary: 'rgb(var(--text-tertiary-rgb) / <alpha-value>)',
          muted: 'rgb(var(--text-muted-rgb) / <alpha-value>)',
        },
        accent: {
          DEFAULT: 'rgb(var(--accent-rgb) / <alpha-value>)',
          2: 'rgb(var(--accent-2-rgb) / <alpha-value>)',
          magenta: 'rgb(var(--accent-magenta-rgb) / <alpha-value>)',
        },
        bull: 'rgb(var(--bull-rgb) / <alpha-value>)',
        bear: 'rgb(var(--bear-rgb) / <alpha-value>)',
        warn: 'rgb(var(--warn-rgb) / <alpha-value>)',

        /* Legacy palette tokens preserved for 100% backwards compatibility */
        obsidian: {
          950: 'rgb(var(--surface-0-rgb) / <alpha-value>)',
          900: 'rgb(var(--surface-1-rgb) / <alpha-value>)',
          850: 'rgb(var(--surface-2-rgb) / <alpha-value>)',
          800: 'rgb(var(--surface-3-rgb) / <alpha-value>)',
          750: 'rgb(var(--surface-4-rgb) / <alpha-value>)',
        },
        quant: {
          cyan: 'rgb(var(--accent-rgb) / <alpha-value>)',
          blue: '#3B82F6',
          violet: 'rgb(var(--accent-2-rgb) / <alpha-value>)',
          bullish: 'rgb(var(--bull-rgb) / <alpha-value>)',
          bearish: 'rgb(var(--bear-rgb) / <alpha-value>)',
          neutral: 'rgb(var(--text-tertiary-rgb) / <alpha-value>)',
          warning: 'rgb(var(--warn-rgb) / <alpha-value>)',
        },
        market: {
          dark: 'rgb(var(--surface-0-rgb) / <alpha-value>)',
          card: 'rgb(var(--surface-2-rgb) / <alpha-value>)',
          accent: 'rgb(var(--accent-rgb) / <alpha-value>)',
          success: 'rgb(var(--bull-rgb) / <alpha-value>)',
          danger: 'rgb(var(--bear-rgb) / <alpha-value>)',
          warning: 'rgb(var(--warn-rgb) / <alpha-value>)',
        },
      },
      borderColor: {
        subtle: 'var(--border-subtle)',
        strong: 'var(--border-strong)',
        glass: 'var(--border-glass)',
        accent: 'var(--border-accent)',
      },
      borderRadius: {
        'q-xs': 'var(--radius-xs)',
        'q-sm': 'var(--radius-sm)',
        'q-md': 'var(--radius-md)',
        'q-lg': 'var(--radius-lg)',
        'q-xl': 'var(--radius-xl)',
      },
      boxShadow: {
        'elev-1': 'var(--elev-1)',
        'elev-2': 'var(--elev-2)',
        'elev-3': 'var(--elev-3)',
        'elev-4': 'var(--elev-4)',
        'panel': 'var(--elev-1)',
        'panel-hover': 'var(--elev-2)',
        'glow-cyan': 'var(--glow-cyan)',
        'glow-violet': 'var(--glow-violet)',
        'glow-energy': 'var(--glow-energy)',
        'glow-bull': 'var(--glow-bull)',
        'glow-bear': 'var(--glow-bear)',
        'focus-ring': 'var(--focus-ring)',
      },
      zIndex: {
        sticky: 'var(--z-sticky)',
        header: 'var(--z-header)',
        sidebar: 'var(--z-sidebar)',
        dropdown: 'var(--z-dropdown)',
        drawer: 'var(--z-drawer)',
        modal: 'var(--z-modal)',
        toast: 'var(--z-toast)',
        command: 'var(--z-command)',
        cursor: 'var(--z-cursor)',
      },
      transitionDuration: {
        instant: 'var(--dur-instant)',
        fast: 'var(--dur-fast)',
        base: 'var(--dur-base)',
        slow: 'var(--dur-slow)',
        cinematic: 'var(--dur-cinematic)',
      },
      transitionTimingFunction: {
        'out-expo': 'var(--ease-out-expo)',
        emphasized: 'var(--ease-emphasized)',
        spring: 'var(--ease-spring)',
      },
      keyframes: {
        shimmer: {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' },
        },
        fadeSlideUp: {
          '0%': { opacity: '0', transform: 'translate3d(0, 8px, 0)' },
          '100%': { opacity: '1', transform: 'translate3d(0, 0, 0)' },
        },
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        toastIn: {
          '0%': { opacity: '0', transform: 'translate3d(0, 12px, 0) scale(0.96)' },
          '100%': { opacity: '1', transform: 'translate3d(0, 0, 0) scale(1)' },
        },
        toastProgress: {
          '0%': { transform: 'scaleX(1)' },
          '100%': { transform: 'scaleX(0)' },
        },
        marquee: {
          '0%': { transform: 'translate3d(0%, 0, 0)' },
          '100%': { transform: 'translate3d(-50%, 0, 0)' },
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
          '0%': { transform: 'translate3d(-100%, 0, 0)' },
          '100%': { transform: 'translate3d(260%, 0, 0)' },
        },
        drawLine: {
          '0%': { strokeDashoffset: '1000' },
          '100%': { strokeDashoffset: '0' },
        },
        /* GPU-composited soft pulse (replaces paint-heavy box-shadow keyframes) */
        quantumPulse: {
          '0%, 100%': { opacity: '0.78', transform: 'scale(1)' },
          '50%': { opacity: '1', transform: 'scale(1.015)' },
        },
        quantumConicSpin: {
          '0%': { '--quantum-angle': '0deg' },
          '100%': { '--quantum-angle': '360deg' },
        },
        radarSweep: {
          '0%': { transform: 'rotate(0deg)' },
          '100%': { transform: 'rotate(360deg)' },
        },
        floatSlow: {
          '0%, 100%': { transform: 'translate3d(0, 0px, 0)' },
          '50%': { transform: 'translate3d(0, -6px, 0)' },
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
          '0%': { transform: 'translate3d(0, -15vh, 0)', opacity: '0' },
          '15%': { opacity: '0.65' },
          '85%': { opacity: '0.65' },
          '100%': { transform: 'translate3d(0, 115vh, 0)', opacity: '0' },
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
        'orbital-reverse': 'orbitalReverse 3.1s linear infinite',
        'pulse-glow-bull': 'quantumPulse 2.4s ease-in-out infinite',
        'pulse-glow-bear': 'quantumPulse 2.4s ease-in-out infinite',
        'pulse-glow-actuary': 'quantumPulse 2.8s ease-in-out infinite',
        'pulse-glow-gold': 'quantumPulse 2.5s ease-in-out infinite',
        'pulse-glow-cyan': 'quantumPulse 2.5s ease-in-out infinite',
        'quantum-conic': 'quantumConicSpin 5.5s linear infinite',
        'radar-sweep': 'radarSweep 4s linear infinite',
        'float-slow': 'floatSlow 4s ease-in-out infinite',
        'seismic-ripple': 'seismicRipple 0.8s ease-out',
        'border-glow-shift': 'borderGlowShift 4s ease infinite',
        'ai-sweep': 'aiBarSweep 2.4s ease-in-out infinite',
        'draw-line': 'drawLine 0.85s cubic-bezier(0.16, 1, 0.3, 1) forwards',
        'aurora-1': 'auroraDrift1 18s ease-in-out infinite',
        'aurora-2': 'auroraDrift2 22s ease-in-out infinite',
        'aurora-3': 'auroraDrift3 26s ease-in-out infinite',
        'scan-sweep': 'scanSweep 9s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
