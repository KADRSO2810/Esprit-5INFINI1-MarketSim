import React, { useEffect, useRef } from 'react';
import { Animated, Dimensions, Easing, StyleSheet, View } from 'react-native';
import { useTheme } from '../context/ThemeContext';

const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get('window');

/**
 * Arrière-plan vivant 60 FPS (useNativeDriver: true) :
 * Halos aurora doux dérivant lentement derrière l'interface, adapté Dark & Light Mode.
 */
export const AmbientBackground: React.FC<{ variant?: 'default' | 'ai' | 'auth' }> = ({
  variant = 'default',
}) => {
  const { isDark } = useTheme();
  const driftA = useRef(new Animated.Value(0)).current;
  const driftB = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loopA = Animated.loop(
      Animated.sequence([
        Animated.timing(driftA, {
          toValue: 1,
          duration: 9000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(driftA, {
          toValue: 0,
          duration: 9000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );

    const loopB = Animated.loop(
      Animated.sequence([
        Animated.timing(driftB, {
          toValue: 1,
          duration: 12000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(driftB, {
          toValue: 0,
          duration: 12000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );

    const loopPulse = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 5500,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 5500,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );

    loopA.start();
    loopB.start();
    loopPulse.start();
    return () => {
      loopA.stop();
      loopB.stop();
      loopPulse.stop();
    };
  }, [driftA, driftB, pulse]);

  const orb1Color =
    variant === 'ai'
      ? isDark
        ? 'rgba(139, 92, 246, 0.17)'
        : 'rgba(99, 102, 241, 0.11)'
      : isDark
        ? 'rgba(56, 189, 248, 0.13)'
        : 'rgba(2, 132, 199, 0.09)';

  const orb2Color =
    variant === 'ai'
      ? isDark
        ? 'rgba(56, 189, 248, 0.14)'
        : 'rgba(168, 85, 247, 0.09)'
      : isDark
        ? 'rgba(99, 102, 241, 0.13)'
        : 'rgba(124, 58, 237, 0.08)';

  const orb3Color = isDark
    ? 'rgba(16, 185, 129, 0.09)'
    : 'rgba(16, 185, 129, 0.07)';

  const tx1 = driftA.interpolate({ inputRange: [0, 1], outputRange: [-22, 28] });
  const ty1 = driftA.interpolate({ inputRange: [0, 1], outputRange: [-18, 24] });
  const tx2 = driftB.interpolate({ inputRange: [0, 1], outputRange: [24, -26] });
  const ty2 = driftB.interpolate({ inputRange: [0, 1], outputRange: [18, -22] });
  const sc = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1.09] });

  return (
    <View style={styles.container} pointerEvents="none">
      <Animated.View
        style={[
          styles.orb,
          {
            width: SCREEN_W * 0.78,
            height: SCREEN_W * 0.78,
            borderRadius: SCREEN_W * 0.39,
            backgroundColor: orb1Color,
            top: -SCREEN_W * 0.22,
            left: -SCREEN_W * 0.18,
            transform: [{ translateX: tx1 }, { translateY: ty1 }, { scale: sc }],
          },
        ]}
      />
      <Animated.View
        style={[
          styles.orb,
          {
            width: SCREEN_W * 0.72,
            height: SCREEN_W * 0.72,
            borderRadius: SCREEN_W * 0.36,
            backgroundColor: orb2Color,
            top: SCREEN_H * 0.28,
            right: -SCREEN_W * 0.26,
            transform: [{ translateX: tx2 }, { translateY: ty2 }],
          },
        ]}
      />
      <Animated.View
        style={[
          styles.orb,
          {
            width: SCREEN_W * 0.65,
            height: SCREEN_W * 0.65,
            borderRadius: SCREEN_W * 0.325,
            backgroundColor: orb3Color,
            bottom: -SCREEN_W * 0.18,
            left: SCREEN_W * 0.1,
            transform: [{ translateX: tx2 }, { scale: sc }],
          },
        ]}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    overflow: 'hidden',
  },
  orb: {
    position: 'absolute',
  },
});
