import React, { useEffect, useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { Gradients, Radii, type ThemePalette } from '../theme/tokens';

export const BiometricLockOverlay: React.FC = () => {
  const { user, biometricCapability, unlockWithBiometrics, signOut } = useAuth();
  const { colors: Colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(Colors), [Colors]);

  useEffect(() => {
    void unlockWithBiometrics();
  }, [unlockWithBiometrics]);

  return (
    <LinearGradient
      colors={[...(isDark ? Gradients.obsidian : Gradients.daylight)]}
      style={styles.container}
    >
      <View style={styles.card}>
        <LinearGradient colors={[...Gradients.energy]} style={styles.iconCircle}>
          <Ionicons name="finger-print" size={38} color="#FFFFFF" />
        </LinearGradient>

        <Text style={styles.title}>MarketSim Quant verrouillé</Text>
        <Text style={styles.subtitle}>
          Session protégée pour @{user?.pseudo || user?.email}
        </Text>
        <Text style={styles.hint}>{biometricCapability.label}</Text>

        <Pressable
          style={styles.unlockBtn}
          onPress={() => void unlockWithBiometrics()}
        >
          <Ionicons name="lock-open-outline" size={18} color={Colors.surface0} />
          <Text style={styles.unlockText}>Déverrouiller</Text>
        </Pressable>

        <Pressable
          style={styles.logoutBtn}
          onPress={() => void signOut(null)}
        >
          <Text style={styles.logoutText}>Changer de compte</Text>
        </Pressable>
      </View>
    </LinearGradient>
  );
};

const createStyles = (Colors: ThemePalette) => StyleSheet.create({
  container: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 999,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: Colors.surface1,
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: Colors.accentBorder,
    padding: 26,
    alignItems: 'center',
  },
  iconCircle: {
    width: 74,
    height: 74,
    borderRadius: 37,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: Colors.textPrimary,
    marginBottom: 6,
  },
  subtitle: {
    fontSize: 13,
    color: Colors.accent,
    fontWeight: '600',
    marginBottom: 4,
  },
  hint: {
    fontSize: 12,
    color: Colors.textTertiary,
    marginBottom: 24,
    textAlign: 'center',
  },
  unlockBtn: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.accent,
    borderRadius: Radii.md,
    paddingVertical: 14,
  },
  unlockText: {
    fontSize: 15,
    fontWeight: '800',
    color: Colors.surface0,
  },
  logoutBtn: {
    marginTop: 14,
    paddingVertical: 8,
    paddingHorizontal: 14,
  },
  logoutText: {
    fontSize: 13,
    color: Colors.textTertiary,
    fontWeight: '600',
  },
});
