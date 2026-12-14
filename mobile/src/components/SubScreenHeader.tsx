import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useMobileFeatures } from '../context/MobileFeaturesContext';
import { useTheme } from '../context/ThemeContext';
import { hapticTap } from '../services/haptics';

interface SubScreenHeaderProps {
  title: string;
  subtitle?: string;
  onBack: () => void;
  rightAction?: React.ReactNode;
  showPrivacyEye?: boolean;
  showThemeToggle?: boolean;
}

export const SubScreenHeader: React.FC<SubScreenHeaderProps> = ({
  title,
  subtitle,
  onBack,
  rightAction,
  showPrivacyEye = true,
  showThemeToggle = true,
}) => {
  const { privacyMode, togglePrivacyMode } = useMobileFeatures();
  const { colors, isDark, toggleTheme } = useTheme();

  return (
    <View
      style={[
        styles.row,
        { backgroundColor: colors.surface0, borderBottomColor: colors.borderSubtle },
      ]}
    >
      <Pressable
        style={[
          styles.iconBtn,
          { backgroundColor: colors.surface1, borderColor: colors.borderSubtle },
        ]}
        onPress={() => {
          void hapticTap();
          onBack();
        }}
        hitSlop={10}
      >
        <Ionicons name="arrow-back" size={20} color={colors.textPrimary} />
      </Pressable>

      <View style={{ flex: 1 }}>
        <Text style={[styles.title, { color: colors.textPrimary }]} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={[styles.subtitle, { color: colors.textTertiary }]} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>

      <View style={styles.actions}>
        {showThemeToggle ? (
          <Pressable
            style={[
              styles.iconBtn,
              { backgroundColor: colors.surface1, borderColor: colors.borderSubtle },
            ]}
            onPress={toggleTheme}
            hitSlop={8}
          >
            <Ionicons
              name={isDark ? 'sunny-outline' : 'moon-outline'}
              size={18}
              color={isDark ? colors.warn : colors.accent2}
            />
          </Pressable>
        ) : null}
        {showPrivacyEye ? (
          <Pressable
            style={[
              styles.iconBtn,
              { backgroundColor: colors.surface1, borderColor: colors.borderSubtle },
            ]}
            onPress={togglePrivacyMode}
            hitSlop={8}
          >
            <Ionicons
              name={privacyMode ? 'eye-off' : 'eye-outline'}
              size={18}
              color={privacyMode ? colors.warn : colors.textSecondary}
            />
          </Pressable>
        ) : null}
        {rightAction}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  title: { fontSize: 18, fontWeight: '800', letterSpacing: -0.3 },
  subtitle: { fontSize: 12, marginTop: 1 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
