import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { hapticTap } from '../services/haptics';
import { Radii, type ThemePalette } from '../theme/tokens';
import { BrandLoader } from './BrandLoader';

interface ServerStatusBannerProps {
  serverWaking: boolean;
  serverStatus?: 'checking' | 'online' | 'waking' | 'offline';
  usingCache?: boolean;
  onRetry?: () => void;
}

export const ServerStatusBanner: React.FC<ServerStatusBannerProps> = ({
  serverWaking,
  serverStatus: statusProp,
  usingCache = false,
  onRetry,
}) => {
  const { serverStatus: ctxStatus, wakeServerNow } = useAuth();
  const { colors: Colors } = useTheme();
  const styles = useMemo(() => createStyles(Colors), [Colors]);

  const effectiveStatus = statusProp ?? ctxStatus;
  const handleRetry = onRetry ?? (() => void wakeServerNow());

  const isWaking = serverWaking || effectiveStatus === 'waking';
  const isOffline = !isWaking && (effectiveStatus === 'offline' || usingCache);

  if (!isWaking && !isOffline) return null;

  return (
    <View style={[styles.banner, isWaking ? styles.waking : styles.cache]}>
      {isWaking ? (
        <View style={styles.wakingRow}>
          <BrandLoader compact label="" />
          <View style={{ flex: 1 }}>
            <Text style={styles.text}>Réveil du serveur MarketSim en cours…</Text>
            <Text style={styles.subText}>
              Le serveur gratuit peut prendre 30 à 60 s après inactivité.
            </Text>
          </View>
        </View>
      ) : (
        <>
          <Ionicons name="cloud-offline-outline" size={17} color={Colors.warn} />
          <Text style={[styles.text, { color: Colors.warn }]}>
            {usingCache
              ? 'Connexion instable · Cotations en cache affichées'
              : 'Serveur momentanément injoignable'}
          </Text>
          <Pressable
            style={styles.retryBtn}
            onPress={() => {
              void hapticTap();
              handleRetry();
            }}
            hitSlop={8}
          >
            <Ionicons name="refresh" size={13} color="#FFFFFF" />
            <Text style={styles.retryTxt}>Réessayer</Text>
          </Pressable>
        </>
      )}
    </View>
  );
};

const createStyles = (Colors: ThemePalette) =>
  StyleSheet.create({
    banner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 9,
      paddingHorizontal: 13,
      paddingVertical: 9,
      marginHorizontal: 14,
      marginTop: 6,
      borderRadius: Radii.md,
      borderWidth: 1,
    },
    wakingRow: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    waking: {
      backgroundColor: Colors.accentSoft,
      borderColor: Colors.accentBorder,
    },
    cache: {
      backgroundColor: Colors.warnSoft,
      borderColor: Colors.warnBorder,
    },
    text: {
      flex: 1,
      fontSize: 12,
      color: Colors.textPrimary,
      fontWeight: '700',
    },
    subText: {
      fontSize: 10.5,
      color: Colors.textTertiary,
      marginTop: 1,
    },
    retryBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: Colors.warn,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: Radii.pill,
    },
    retryTxt: {
      fontSize: 11,
      fontWeight: '800',
      color: '#FFFFFF',
    },
  });
