import React, { useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';
import {
  type AppUpdateInfo,
  checkForAppUpdate,
  dismissUpdateTag,
  isTagDismissed,
} from '../services/appUpdateChecker';
import { hapticTap } from '../services/haptics';
import { Radii } from '../theme/tokens';

/**
 * Bandeau discret affiché sur l'accueil uniquement lorsqu'une version plus récente
 * est publiée sur GitHub Releases. Aucun téléchargement silencieux : le bouton ouvre
 * explicitement la page officielle `/telecharger` dans le navigateur.
 */
export const UpdateAvailableBanner: React.FC = () => {
  const { colors } = useTheme();
  const [info, setInfo] = useState<AppUpdateInfo | null>(null);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      const res = await checkForAppUpdate();
      if (!active || !res.updateAvailable) return;
      const dismissed = await isTagDismissed(res.tagName);
      if (active && !dismissed) {
        setInfo(res);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  if (!info || !info.updateAvailable || hidden) {
    return null;
  }

  const handleOpenDownload = () => {
    void hapticTap();
    void Linking.openURL(info.downloadPageUrl).catch(() => {
      void Linking.openURL(info.releaseUrl);
    });
  };

  const handleDismiss = () => {
    void hapticTap();
    setHidden(true);
    void dismissUpdateTag(info.tagName);
  };

  return (
    <View
      style={[
        styles.banner,
        {
          backgroundColor: colors.accentSoft,
          borderColor: colors.accentBorder,
        },
      ]}
    >
      <View style={styles.row}>
        <View style={[styles.iconWrap, { backgroundColor: colors.surface1 }]}>
          <Ionicons name="arrow-up-circle" size={18} color={colors.accent} />
        </View>
        <View style={styles.copy}>
          <Text style={[styles.title, { color: colors.textPrimary }]}>
            Mise à jour disponible ({info.tagName})
          </Text>
          <Text style={[styles.sub, { color: colors.textSecondary }]} numberOfLines={2}>
            Version installée : v{info.currentVersion}. Téléchargement manuel depuis la page officielle.
          </Text>
        </View>
        <Pressable onPress={handleDismiss} hitSlop={10} accessibilityLabel="Fermer l'avis de mise à jour">
          <Ionicons name="close" size={17} color={colors.textTertiary} />
        </Pressable>
      </View>

      <View style={styles.actions}>
        <Pressable
          style={[styles.ctaBtn, { backgroundColor: colors.accent }]}
          onPress={handleOpenDownload}
        >
          <Ionicons name="download-outline" size={14} color={colors.surface0} />
          <Text style={[styles.ctaText, { color: colors.surface0 }]}>
            Ouvrir la page de mise à jour
          </Text>
        </Pressable>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  banner: {
    borderWidth: 1,
    borderRadius: Radii.lg,
    padding: 12,
    marginBottom: 12,
    gap: 10,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  iconWrap: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copy: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  sub: {
    fontSize: 11,
    lineHeight: 15,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  ctaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: Radii.pill,
  },
  ctaText: {
    fontSize: 11.5,
    fontWeight: '800',
  },
});
