import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { formatDisplaySymbol } from '../utils/format';

const BRAND_COLORS: Record<string, { bg: string; fg: string }> = {
  BTC: { bg: '#F7931A', fg: '#FFFFFF' },
  ETH: { bg: '#627EEA', fg: '#FFFFFF' },
  SOL: { bg: '#8B5CF6', fg: '#FFFFFF' },
  BNB: { bg: '#EAB308', fg: '#0F172A' },
  XRP: { bg: '#0EA5E9', fg: '#FFFFFF' },
  ADA: { bg: '#2563EB', fg: '#FFFFFF' },
  DOGE: { bg: '#D97706', fg: '#FFFFFF' },
  AVAX: { bg: '#E11D48', fg: '#FFFFFF' },
  LINK: { bg: '#2563EB', fg: '#FFFFFF' },
  DOT: { bg: '#EC4899', fg: '#FFFFFF' },
  MATIC: { bg: '#7C3AED', fg: '#FFFFFF' },
  POL: { bg: '#7C3AED', fg: '#FFFFFF' },
  LTC: { bg: '#64748B', fg: '#FFFFFF' },
  AAPL: { bg: '#1E293B', fg: '#FFFFFF' },
  NVDA: { bg: '#16A34A', fg: '#FFFFFF' },
  TSLA: { bg: '#DC2626', fg: '#FFFFFF' },
  MSFT: { bg: '#0284C7', fg: '#FFFFFF' },
  AMZN: { bg: '#EA580C', fg: '#FFFFFF' },
  GOOGL: { bg: '#2563EB', fg: '#FFFFFF' },
  META: { bg: '#1D4ED8', fg: '#FFFFFF' },
  NFLX: { bg: '#B91C1C', fg: '#FFFFFF' },
  AMD: { bg: '#334155', fg: '#FFFFFF' },
  JPM: { bg: '#0F172A', fg: '#FFFFFF' },
  DIS: { bg: '#1E40AF', fg: '#FFFFFF' },
  INTC: { bg: '#0369A1', fg: '#FFFFFF' },
  BABA: { bg: '#EA580C', fg: '#FFFFFF' },
};

const FALLBACK_PALETTE = [
  '#0284C7',
  '#4F46E5',
  '#059669',
  '#D97706',
  '#DB2777',
  '#0D9488',
];

function resolveBadgeStyle(symbol: string): { bg: string; fg: string; label: string } {
  const disp = formatDisplaySymbol(symbol).toUpperCase().replace(/[^A-Z0-9]/g, '');
  const base = disp.replace(/USDT$|USD$/, '') || disp;
  const hit = BRAND_COLORS[base];
  if (hit) {
    return { ...hit, label: base.slice(0, 4) };
  }
  let h = 0;
  for (let i = 0; i < base.length; i += 1) {
    h = (h * 31 + base.charCodeAt(i)) >>> 0;
  }
  return {
    bg: FALLBACK_PALETTE[h % FALLBACK_PALETTE.length],
    fg: '#FFFFFF',
    label: base.slice(0, 4) || 'MS',
  };
}

export const AssetAvatar: React.FC<{ symbol: string; size?: number }> = ({
  symbol,
  size = 40,
}) => {
  const { bg, fg, label } = resolveBadgeStyle(symbol);
  const fontSize = label.length >= 4 ? Math.max(9.5, size * 0.25) : Math.max(11, size * 0.3);

  return (
    <View
      style={[
        styles.circle,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: bg,
        },
      ]}
    >
      <Text style={[styles.txt, { color: fg, fontSize }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  circle: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  txt: {
    fontWeight: '900',
    letterSpacing: -0.3,
  },
});
