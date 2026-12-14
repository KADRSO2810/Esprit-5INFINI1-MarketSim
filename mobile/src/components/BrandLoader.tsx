import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient as SvgGrad, Stop } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';

/**
 * Loader MarketSim Quant sur-mesure : anneau orbital rotatif + barres de marché animées (60 FPS).
 */
export const BrandLoader: React.FC<{
  label?: string;
  sublabel?: string;
  size?: number;
  compact?: boolean;
}> = ({
  label = 'Chargement MarketSim...',
  sublabel,
  size = 64,
  compact = false,
}) => {
  const { colors } = useTheme();
  const spin = useRef(new Animated.Value(0)).current;
  const bar1 = useRef(new Animated.Value(0.35)).current;
  const bar2 = useRef(new Animated.Value(0.85)).current;
  const bar3 = useRef(new Animated.Value(0.55)).current;

  useEffect(() => {
    const spinLoop = Animated.loop(
      Animated.timing(spin, {
        toValue: 1,
        duration: 1400,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );

    const makeBar = (val: Animated.Value, delay: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(val, {
            toValue: 1,
            duration: 420,
            delay,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
          Animated.timing(val, {
            toValue: 0.3,
            duration: 420,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
        ])
      );

    const b1 = makeBar(bar1, 0);
    const b2 = makeBar(bar2, 140);
    const b3 = makeBar(bar3, 280);

    spinLoop.start();
    b1.start();
    b2.start();
    b3.start();
    return () => {
      spinLoop.stop();
      b1.stop();
      b2.stop();
      b3.stop();
    };
  }, [spin, bar1, bar2, bar3]);

  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const r = (size - 8) / 2;
  const circum = 2 * Math.PI * r;

  if (compact) {
    return (
      <View style={styles.compactRow}>
        <View style={styles.eqWrap}>
          {[bar1, bar2, bar3].map((b, i) => (
            <Animated.View
              key={i}
              style={[
                styles.eqBar,
                {
                  backgroundColor: i === 1 ? colors.accent2 : colors.accent,
                  transform: [{ scaleY: b }],
                },
              ]}
            />
          ))}
        </View>
        {label ? (
          <Text style={[styles.compactLabel, { color: colors.textTertiary }]}>{label}</Text>
        ) : null}
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
        <Animated.View
          style={{
            position: 'absolute',
            width: size,
            height: size,
            transform: [{ rotate }],
          }}
        >
          <Svg width={size} height={size}>
            <Defs>
              <SvgGrad id="msRingGrad" x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0%" stopColor={colors.accent} stopOpacity="1" />
                <Stop offset="60%" stopColor={colors.accent2} stopOpacity="0.9" />
                <Stop offset="100%" stopColor={colors.accent} stopOpacity="0.08" />
              </SvgGrad>
            </Defs>
            <Circle
              cx={size / 2}
              cy={size / 2}
              r={r}
              stroke={colors.borderSubtle}
              strokeWidth={3.5}
              fill="none"
            />
            <Circle
              cx={size / 2}
              cy={size / 2}
              r={r}
              stroke="url(#msRingGrad)"
              strokeWidth={3.5}
              strokeLinecap="round"
              strokeDasharray={`${circum * 0.62} ${circum * 0.38}`}
              fill="none"
            />
          </Svg>
        </Animated.View>

        <View
          style={[
            styles.core,
            {
              width: size * 0.56,
              height: size * 0.56,
              borderRadius: size * 0.28,
              backgroundColor: colors.accentSoft,
            },
          ]}
        >
          <Ionicons name="trending-up" size={size * 0.3} color={colors.accent} />
        </View>
      </View>

      <View style={styles.eqWrap}>
        {[bar1, bar2, bar3].map((b, i) => (
          <Animated.View
            key={i}
            style={[
              styles.eqBar,
              {
                backgroundColor: i === 1 ? colors.accent2 : colors.accent,
                transform: [{ scaleY: b }],
              },
            ]}
          />
        ))}
      </View>

      {label ? (
        <Text style={[styles.label, { color: colors.textPrimary }]}>{label}</Text>
      ) : null}
      {sublabel ? (
        <Text style={[styles.sublabel, { color: colors.textTertiary }]}>{sublabel}</Text>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 28,
    gap: 10,
  },
  core: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  eqWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 16,
  },
  eqBar: {
    width: 3.5,
    height: 14,
    borderRadius: 2,
  },
  label: {
    fontSize: 13.5,
    fontWeight: '800',
    letterSpacing: -0.1,
  },
  sublabel: {
    fontSize: 12,
    textAlign: 'center',
    maxWidth: 260,
  },
  compactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  compactLabel: {
    fontSize: 12.5,
    fontWeight: '600',
  },
});
