import React, { useMemo } from 'react';
import { Share, StyleSheet, Text, View } from 'react-native';
import Svg, { Rect } from 'react-native-svg';
import { WEB_APP_URL } from '../config/env';
import { Radii } from '../theme/tokens';

/**
 * Génère une matrice visuelle déterministe type QR-badge pour identifier rapidement
 * un trader `@pseudo` ou un code Duel 1v1 en présentiel, complétée par le partage natif OS.
 */
export const TraderMatrixBadge: React.FC<{ value: string; size?: number }> = ({
  value,
  size = 128,
}) => {
  const cells = useMemo(() => {
    const grid = 15;
    let hash = 2166136261;
    for (let i = 0; i < value.length; i += 1) {
      hash ^= value.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }

    const active: Array<{ x: number; y: number }> = [];
    const isFinder = (x: number, y: number) =>
      (x < 4 && y < 4) || (x >= grid - 4 && y < 4) || (x < 4 && y >= grid - 4);

    for (let y = 0; y < grid; y += 1) {
      for (let x = 0; x < grid; x += 1) {
        if (isFinder(x, y)) {
          const lx = x < 4 ? x : x - (grid - 4);
          const ly = y < 4 ? y : y - (grid - 4);
          const border = lx === 0 || lx === 3 || ly === 0 || ly === 3;
          const center = (lx === 1 || lx === 2) && (ly === 1 || ly === 2);
          if (border || center) active.push({ x, y });
          continue;
        }
        const mirrorX = x < grid / 2 ? x : grid - 1 - x;
        const seed = (hash ^ (mirrorX * 73856093) ^ (y * 19349663)) >>> 0;
        if (seed % 3 !== 0) active.push({ x, y });
      }
    }
    return { grid, active };
  }, [value]);

  const cellSize = (size - 16) / cells.grid;

  return (
    <View style={[styles.wrap, { width: size, height: size }]}>
      <Svg width={size - 16} height={size - 16}>
        {cells.active.map((c, i) => (
          <Rect
            key={i}
            x={c.x * cellSize}
            y={c.y * cellSize}
            width={cellSize - 0.6}
            height={cellSize - 0.6}
            rx={1.5}
            fill="#060A13"
          />
        ))}
      </Svg>
      <Text style={styles.caption} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
};

export async function sharePortfolioCard(params: {
  pseudo: string;
  equity: string;
  pnl: string;
  positionsCount: number;
}): Promise<void> {
  await Share.share({
    title: 'Ma performance MarketSim Quant',
    message: `📈 MarketSim Quant · @${params.pseudo}\nEquity : ${params.equity}\nPnL Latent : ${params.pnl}\nPositions actives : ${params.positionsCount}\n\nRejoins-moi sur ${WEB_APP_URL}`,
  });
}

export async function shareDuelInvitation(params: {
  scenarioTitle: string;
  inviteToken: string;
  challenger: string;
}): Promise<void> {
  const link = `${WEB_APP_URL}/app/duel?invite=${encodeURIComponent(params.inviteToken)}`;
  await Share.share({
    title: 'Défi Duel 1v1 MarketSim Quant',
    message: `⚔️ @${params.challenger} te défie sur MarketSim Quant !\nScénario : ${params.scenarioTitle}\nCode Duel : ${params.inviteToken}\nRejoins le duel : ${link}`,
  });
}

export async function shareExpertSignal(params: {
  symbol: string;
  side: string;
  grade: string;
  entry: string;
  sl: string;
  tp1: string;
}): Promise<void> {
  await Share.share({
    title: `Signal IA ${params.grade} · ${params.symbol}`,
    message: `⚡ Signal IA MarketSim (${params.grade})\n${params.side} ${params.symbol}\nEntrée : ${params.entry} | SL : ${params.sl} | TP1 : ${params.tp1}\n\nAnalysé sur MarketSim Quant Mobile (${WEB_APP_URL})`,
  });
}

const styles = StyleSheet.create({
  wrap: {
    backgroundColor: '#F8FAFC',
    borderRadius: Radii.md,
    padding: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  caption: {
    position: 'absolute',
    bottom: 2,
    fontSize: 8,
    fontWeight: '800',
    color: '#060A13',
  },
});
