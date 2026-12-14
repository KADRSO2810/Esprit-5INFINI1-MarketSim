import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  CompanyCompareData,
  CompanyProfileData,
  compareTwoCompanies,
  FundamentalRatiosResponse,
  getCompanyProfile,
  getFundamentalRatios,
} from '../../api/extendedEndpoints';
import { FadeSlideIn, ShimmerSkeleton } from '../../components/AnimatedPrimitives';
import { AssetAvatar } from '../../components/AssetAvatar';
import { GlassCard } from '../../components/GlassCard';
import { SubScreenHeader } from '../../components/SubScreenHeader';
import { useTheme } from '../../context/ThemeContext';
import type { HubStackParamList } from '../../navigation/types';
import { hapticTap } from '../../services/haptics';
import { getCachedSync } from '../../services/apiCache';
import { Radii, type ThemePalette } from '../../theme/tokens';

type Props = NativeStackScreenProps<HubStackParamList, 'Fundamentals'>;
const STOCKS = ['AAPL', 'MSFT', 'NVDA', 'TSLA', 'AMZN', 'GOOGL', 'META', 'JPM'];

export const FundamentalActuaryScreen: React.FC<Props> = ({ navigation }) => {
  const { colors: Colors } = useTheme();
  const styles = useMemo(() => createStyles(Colors), [Colors]);

  const [tab, setTab] = useState<'fundamentals' | 'compare'>('fundamentals');
  const [symbol, setSymbol] = useState('AAPL');
  const [compareSym, setCompareSym] = useState('NVDA');
  const [profile, setProfile] = useState<CompanyProfileData | null>(
    () => getCachedSync<CompanyProfileData>('fund:profile:AAPL')
  );
  const [ratios, setRatios] = useState<FundamentalRatiosResponse | null>(
    () => getCachedSync<FundamentalRatiosResponse>('fund:ratios:AAPL')
  );
  const [comparison, setComparison] = useState<CompanyCompareData | null>(null);
  const [loading, setLoading] = useState(
    () => !getCachedSync<CompanyProfileData>('fund:profile:AAPL')
  );

  const loadData = useCallback(async () => {
    if (tab === 'fundamentals') {
      const cachedProf = getCachedSync<CompanyProfileData>(`fund:profile:${symbol}`);
      const cachedRat = getCachedSync<FundamentalRatiosResponse>(`fund:ratios:${symbol}`);
      if (cachedProf) setProfile(cachedProf);
      if (cachedRat) setRatios(cachedRat);
      if (!cachedProf && !cachedRat) setLoading(true);
    } else {
      const key = [symbol, compareSym].map((s) => s.toUpperCase()).sort().join(':');
      const cachedCmp = getCachedSync<CompanyCompareData>(`fund:cmp:${key}`);
      if (cachedCmp) setComparison(cachedCmp);
      else setLoading(true);
    }
    try {
      if (tab === 'fundamentals') {
        const [prof, rat] = await Promise.all([
          getCompanyProfile(symbol).catch(() => null),
          getFundamentalRatios(symbol).catch(() => null),
        ]);
        if (prof) setProfile(prof);
        if (rat) setRatios(rat);
      } else {
        const cmp = await compareTwoCompanies([symbol, compareSym]).catch(() => null);
        if (cmp) setComparison(cmp);
      }
    } finally {
      setLoading(false);
    }
  }, [tab, symbol, compareSym]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <SubScreenHeader
        title="Analyse Fondamentale"
        subtitle="Profils sociétés, ratios & comparateur"
        onBack={() => navigation.goBack()}
        showPrivacyEye={false}
      />

      <View style={styles.tabs}>
        {(
          [
            { k: 'fundamentals', l: 'Fondamentaux' },
            { k: 'compare', l: 'Comparateur' },
          ] as const
        ).map((t) => {
          const active = tab === t.k;
          return (
            <Pressable
              key={t.k}
              style={[styles.tab, active && styles.tabActive]}
              onPress={() => {
                void hapticTap();
                setTab(t.k);
              }}
            >
              <Text style={[styles.tabTxt, active && styles.tabTxtActive]}>{t.l}</Text>
            </Pressable>
          );
        })}
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8 }}
        >
          {STOCKS.map((s) => {
            const active = symbol === s;
            return (
              <Pressable
                key={s}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => {
                  void hapticTap();
                  setSymbol(s);
                }}
              >
                <AssetAvatar symbol={s} size={22} />
                <Text style={[styles.chipTxt, active && styles.chipTxtActive]}>{s}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {tab === 'compare' ? (
          <View style={styles.vsBlock}>
            <Text style={styles.vsLbl}>Comparer {symbol} face à :</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 8 }}
            >
              {STOCKS.filter((s) => s !== symbol).map((s) => {
                const active = compareSym === s;
                return (
                  <Pressable
                    key={s}
                    style={[styles.chip, active && styles.chipAltActive]}
                    onPress={() => {
                      void hapticTap();
                      setCompareSym(s);
                    }}
                  >
                    <AssetAvatar symbol={s} size={22} />
                    <Text style={[styles.chipTxt, active && styles.chipTxtActive]}>{s}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        ) : null}

        {loading ? (
          <View style={{ gap: 12 }}>
            <ShimmerSkeleton height={130} />
            <ShimmerSkeleton height={180} />
          </View>
        ) : tab === 'fundamentals' ? (
          <>
            {profile ? (
              <FadeSlideIn>
                <GlassCard elevated padding={16}>
                  <View style={styles.companyHead}>
                    <AssetAvatar symbol={symbol} size={46} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.companyName}>{profile.name || symbol}</Text>
                      <Text style={styles.companyMeta}>
                        {profile.finnhubIndustry || profile.sector || 'Actions US'} ·{' '}
                        {profile.exchange || 'NASDAQ'}
                        {profile.country ? ` · ${profile.country}` : ''}
                      </Text>
                    </View>
                  </View>
                  {profile.marketCapitalization ? (
                    <Text style={styles.descTxt}>
                      Capitalisation boursière : {(profile.marketCapitalization / 1000).toFixed(1)} Md $
                    </Text>
                  ) : null}
                </GlassCard>
              </FadeSlideIn>
            ) : null}

            {ratios?.ratios?.length ? (
              <FadeSlideIn delay={50}>
                <GlassCard padding={16}>
                  <Text style={styles.secTitle}>Ratios Financiers Clés</Text>
                  <View style={styles.ratioGrid}>
                    {ratios.ratios.slice(0, 12).map((r) => (
                      <View key={r.key} style={styles.ratioTile}>
                        <Text style={styles.ratioName} numberOfLines={1}>
                          {r.label}
                        </Text>
                        <Text style={styles.ratioVal}>{r.formattedValue || 'N/A'}</Text>
                      </View>
                    ))}
                  </View>
                </GlassCard>
              </FadeSlideIn>
            ) : (
              <GlassCard padding={20}>
                <Text style={styles.emptyTxt}>
                  Ratios fondamentaux temporairement indisponibles pour {symbol}.
                </Text>
              </GlassCard>
            )}
          </>
        ) : comparison?.comparisonRows?.length ? (
          <FadeSlideIn>
            <GlassCard elevated padding={16}>
              <Text style={styles.secTitle}>
                Duel Fondamental : {symbol} vs {compareSym}
              </Text>
              {comparison.comparisonRows.map((row) => (
                <View key={row.label} style={styles.cmpCard}>
                  <Text style={styles.cmpName}>{row.label}</Text>
                  <View style={styles.cmpRow}>
                    {[symbol, compareSym].map((sym) => {
                      const isBest = row.bestSymbol === sym;
                      return (
                        <View key={sym} style={styles.cmpMetric}>
                          <Text style={styles.ratioName}>{sym}</Text>
                          <Text
                            style={[
                              styles.ratioVal,
                              isBest && { color: Colors.bull },
                            ]}
                          >
                            {row.formattedValues?.[sym] ?? 'N/A'}
                          </Text>
                        </View>
                      );
                    })}
                  </View>
                </View>
              ))}
            </GlassCard>
          </FadeSlideIn>
        ) : (
          <GlassCard padding={20}>
            <Text style={styles.emptyTxt}>
              Comparaison indisponible pour {symbol} et {compareSym}.
            </Text>
          </GlassCard>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const createStyles = (Colors: ThemePalette) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: Colors.surface0 },
    tabs: {
      flexDirection: 'row',
      marginHorizontal: 16,
      marginTop: 12,
      backgroundColor: Colors.surface1,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: Colors.borderSubtle,
      padding: 4,
      gap: 4,
    },
    tab: { flex: 1, paddingVertical: 9, borderRadius: 12, alignItems: 'center' },
    tabActive: { backgroundColor: Colors.accent },
    tabTxt: { fontSize: 12.5, fontWeight: '800', color: Colors.textTertiary },
    tabTxtActive: { color: '#FFFFFF' },
    scroll: { padding: 16, paddingBottom: 32, gap: 14 },
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: Radii.pill,
      backgroundColor: Colors.surface1,
      borderWidth: 1,
      borderColor: Colors.borderSubtle,
    },
    chipActive: { backgroundColor: Colors.accent, borderColor: Colors.accent },
    chipAltActive: { backgroundColor: Colors.accent2, borderColor: Colors.accent2 },
    chipTxt: { fontSize: 12.5, fontWeight: '800', color: Colors.textSecondary },
    chipTxtActive: { color: '#FFFFFF' },
    vsBlock: { gap: 8 },
    vsLbl: { fontSize: 12, fontWeight: '700', color: Colors.textTertiary },
    companyHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    companyName: { fontSize: 17, fontWeight: '900', color: Colors.textPrimary },
    companyMeta: { fontSize: 12, color: Colors.textTertiary, marginTop: 2 },
    descTxt: { fontSize: 12.5, color: Colors.textSecondary, marginTop: 12, lineHeight: 19 },
    secTitle: { fontSize: 15.5, fontWeight: '800', color: Colors.textPrimary, marginBottom: 12 },
    ratioGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 9 },
    ratioTile: {
      width: '48.2%',
      backgroundColor: Colors.surface0,
      borderRadius: 14,
      padding: 12,
    },
    ratioName: { fontSize: 11, color: Colors.textMuted, fontWeight: '600' },
    ratioVal: {
      fontSize: 15,
      fontWeight: '800',
      color: Colors.textPrimary,
      marginTop: 3,
      fontVariant: ['tabular-nums'],
    },
    cmpCard: {
      backgroundColor: Colors.surface0,
      borderRadius: 16,
      padding: 13,
      marginBottom: 10,
      gap: 10,
    },
    cmpHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    cmpSym: { fontSize: 15, fontWeight: '900', color: Colors.textPrimary },
    cmpName: { fontSize: 11.5, color: Colors.textTertiary },
    cmpRow: { flexDirection: 'row', gap: 8 },
    cmpMetric: {
      flex: 1,
      backgroundColor: Colors.surface1,
      borderRadius: 10,
      padding: 9,
    },
    emptyTxt: { fontSize: 13, color: Colors.textTertiary, textAlign: 'center', lineHeight: 19 },
  });
