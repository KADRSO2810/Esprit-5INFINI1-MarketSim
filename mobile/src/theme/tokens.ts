/**
 * Quantum Glass / Neon Obsidian (Dark) & Alpine Daylight (Light)
 * Palette alignée au pixel près avec MarketSim Quant Web (`frontend/src/index.css`).
 */

export interface ThemePalette {
  surface0: string;
  surface1: string;
  surface2: string;
  surface3: string;
  surface4: string;
  textPrimary: string;
  textSecondary: string;
  textTertiary: string;
  textMuted: string;
  accent: string;
  accentDark: string;
  accent2: string;
  accentMagenta: string;
  bull: string;
  bullSoft: string;
  bullBorder: string;
  bear: string;
  bearSoft: string;
  bearBorder: string;
  warn: string;
  warnSoft: string;
  warnBorder: string;
  accentSoft: string;
  accentBorder: string;
  violetSoft: string;
  violetBorder: string;
  borderSubtle: string;
  borderStrong: string;
  borderGlass: string;
  inputBg: string;
  tabBarBg: string;
  shadowColor: string;
}

export const DarkColors: ThemePalette = {
  surface0: '#070B14',
  surface1: '#101726',
  surface2: '#162033',
  surface3: '#1E2B42',
  surface4: '#273652',

  textPrimary: '#F8FAFC',
  textSecondary: '#CBD5E1',
  textTertiary: '#94A3B8',
  textMuted: '#64748B',

  accent: '#38BDF8',
  accentDark: '#0284C7',
  accent2: '#6366F1',
  accentMagenta: '#A855F7',
  bull: '#10B981',
  bullSoft: 'rgba(16, 185, 129, 0.13)',
  bullBorder: 'rgba(16, 185, 129, 0.30)',
  bear: '#F43F5E',
  bearSoft: 'rgba(244, 63, 94, 0.13)',
  bearBorder: 'rgba(244, 63, 94, 0.30)',
  warn: '#F59E0B',
  warnSoft: 'rgba(245, 158, 11, 0.14)',
  warnBorder: 'rgba(245, 158, 11, 0.32)',
  accentSoft: 'rgba(56, 189, 248, 0.12)',
  accentBorder: 'rgba(56, 189, 248, 0.28)',
  violetSoft: 'rgba(99, 102, 241, 0.14)',
  violetBorder: 'rgba(99, 102, 241, 0.32)',

  borderSubtle: 'rgba(148, 163, 184, 0.10)',
  borderStrong: 'rgba(148, 163, 184, 0.22)',
  borderGlass: 'rgba(226, 232, 240, 0.12)',
  inputBg: '#0B111E',
  tabBarBg: '#0C1220',
  shadowColor: '#000000',
};

export const LightColors: ThemePalette = {
  surface0: '#F4F6FA',
  surface1: '#FFFFFF',
  surface2: '#F8FAFC',
  surface3: '#E8EEF5',
  surface4: '#CBD5E1',

  textPrimary: '#0B1220',
  textSecondary: '#334155',
  textTertiary: '#64748B',
  textMuted: '#94A3B8',

  accent: '#0284C7',
  accentDark: '#0369A1',
  accent2: '#4F46E5',
  accentMagenta: '#9333EA',
  bull: '#059669',
  bullSoft: 'rgba(5, 150, 105, 0.10)',
  bullBorder: 'rgba(5, 150, 105, 0.26)',
  bear: '#E11D48',
  bearSoft: 'rgba(225, 29, 72, 0.09)',
  bearBorder: 'rgba(225, 29, 72, 0.26)',
  warn: '#D97706',
  warnSoft: 'rgba(217, 119, 6, 0.11)',
  warnBorder: 'rgba(217, 119, 6, 0.28)',
  accentSoft: 'rgba(2, 132, 199, 0.09)',
  accentBorder: 'rgba(2, 132, 199, 0.24)',
  violetSoft: 'rgba(79, 70, 229, 0.09)',
  violetBorder: 'rgba(79, 70, 229, 0.24)',

  borderSubtle: 'rgba(15, 23, 42, 0.06)',
  borderStrong: 'rgba(15, 23, 42, 0.14)',
  borderGlass: 'rgba(15, 23, 42, 0.08)',
  inputBg: '#F1F5F9',
  tabBarBg: '#FFFFFF',
  shadowColor: '#0F172A',
};

// Compatibilité ascendante par défaut (Dark Hero)
export const Colors = DarkColors;

export const Gradients = {
  energy: ['#38BDF8', '#6366F1', '#A855F7'] as const,
  heroCard: ['#0F172A', '#13213D', '#0B162C'] as const,
  heroCardLight: ['#0F172A', '#1E3A8A', '#2563EB'] as const,
  newspaperHero: ['#111827', '#1F2937', '#1E1B4B'] as const,
  aiHero: ['#0F172A', '#1E1B4B', '#312E81'] as const,
  obsidian: ['#0C1220', '#070B14'] as const,
  daylight: ['#FFFFFF', '#F4F6FA'] as const,
  bullAction: ['#059669', '#10B981'] as const,
  bearAction: ['#E11D48', '#F43F5E'] as const,
  cyanAction: ['#0284C7', '#38BDF8'] as const,
};

export const Radii = {
  xs: 6,
  sm: 10,
  md: 14,
  lg: 20,
  xl: 26,
  pill: 999,
} as const;

export const Spacing = {
  xs: 6,
  sm: 10,
  md: 14,
  lg: 18,
  xl: 24,
} as const;
