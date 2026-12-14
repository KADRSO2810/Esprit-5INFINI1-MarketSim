import React from 'react';
import { StyleSheet, View, ViewProps } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useTheme } from '../context/ThemeContext';
import { Gradients, Radii } from '../theme/tokens';

interface GlassCardProps extends ViewProps {
  accentBar?: boolean;
  elevated?: boolean;
  padding?: number;
}

export const GlassCard: React.FC<GlassCardProps> = ({
  children,
  style,
  accentBar = false,
  elevated = false,
  padding = 16,
  ...rest
}) => {
  const { colors, isDark } = useTheme();

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: elevated && isDark ? colors.surface2 : colors.surface1,
          borderColor: colors.borderSubtle,
          shadowColor: colors.shadowColor,
        },
        elevated && (isDark ? styles.elevatedDark : styles.elevatedLight),
        !elevated && !isDark && styles.softLightShadow,
        style,
      ]}
      {...rest}
    >
      {accentBar && (
        <LinearGradient
          colors={[...Gradients.energy]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={styles.accentBar}
        />
      )}
      <View style={{ padding }}>{children}</View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: 20,
    borderWidth: 1,
    overflow: 'hidden',
  },
  elevatedDark: {
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.28,
    shadowRadius: 16,
    elevation: 5,
  },
  elevatedLight: {
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.07,
    shadowRadius: 16,
    elevation: 3,
  },
  softLightShadow: {
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 1,
  },
  accentBar: {
    height: 2.5,
    width: '100%',
  },
});
