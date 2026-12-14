import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { extractApiError } from '../../api/client';
import {
  BacktestRunItem,
  getBacktestRuns,
  getPortfolioRiskAnalytics,
  launchBacktest,
  PortfolioRiskAnalyticsItem,
} from '../../api/extendedEndpoints';
import { FadeSlideIn, ScalePressable, ShimmerSkeleton } from '../../components/AnimatedPrimitives';
import { AssetAvatar } from '../../components/AssetAvatar';
import { GlassCard } from '../../components/GlassCard';
import { SubScreenHeader } from '../../components/SubScreenHeader';
import { useMobileFeatures } from '../../context/MobileFeaturesContext';
import { useTheme } from '../../context/ThemeContext';
import type { HubStackParamList } from '../../navigation/types';
import { hapticError, hapticSuccess, hapticTap } from '../../services/haptics';
import { getCachedSync } from '../../services/apiCache';
import { Radii, type ThemePalette } from '../../theme/tokens';
import { formatCurrency, formatDisplaySymbol, formatPercent } from '../../utils/format';

type Props = NativeStackScreenProps<HubStackParamList, 'BacktestLab'>;

const BT_SYMBOLS = ['BINANCE:BTCUSDT', 'BINANCE:ETHUSDT', 'AAPL', 'NVDA', 'TSLA'];
const BT_STRATS = [
  { key: 'SMA_CROSS', label: 'Croisement SMA' },
  { key: 'RSI_MEAN_REVERSION', label: 'RSI Retour Moyenne' },
  { key: 'BOLLINGER_BANDS', label: 'Bandes de Bollinger' },
] as const;

export const QuantLabScreen: React.FC<Props> = ({ navigation }) => {
  const { maskValue } = useMobileFeatures();
  const { colors: Colors } = useTheme();
  const styles = useMemo(() => createStyles(Colors), [Colors]);

  const [tab, setTab] = useState<'backtest' | 'risk'>('backtest');
  const [btRuns, setBtRuns] = useState<BacktestRunItem[]>(
    () => getCachedSync<BacktestRunItem[]>('backtests:list') ?? []
  );
  const [btSymbol, setBtSymbol] = useState('BINANCE:BTCUSDT');
  const [btStrategy, setBtStrategy] = useState<(typeof BT_STRATS)[number]['key']>('SMA_CROSS');
  const [launching, setLaunching] = useState(false);

  const [analytics, setAnalytics] = useState<PortfolioRiskAnalyticsItem | null>(
    () => getCachedSync<PortfolioRiskAnalyticsItem>('risk:analytics')
  );
  const [loading, setLoading] = useState(
    () => !getCachedSync<BacktestRunItem[]>('backtests:list')
  );

  const loadAll = useCallback(async (forceRefresh = false) => {
    if (forceRefresh || (tab === 'backtest' && btRuns.length === 0) || (tab === 'risk' && !analytics)) {
      setLoading(true);
    }
    try {
      if (tab === 'backtest') {
        const bt = await getBacktestRuns(forceRefresh).catch(() => []);
        setBtRuns(bt);
      } else {
        const risk = await getPortfolioRiskAnalytics(forceRefresh).catch(() => null);
        if (risk) setAnalytics(risk);
      }
    } finally {
      setLoading(false);
    }
  }, [tab, btRuns.length, analytics]);

  useFocusEffect(
    useCallback(() => {
      void loadAll(false);
    }, [loadAll])
  );

  const handleLaunchBacktest = async () => {
    setLaunching(true);
    try {
      await launchBacktest({
        symbol: btSymbol,
        resolution: '60',
        strategy: btStrategy,
        days: 30,
      });
      await hapticSuccess();
      await loadAll();
    } catch (err) {
      await hapticError();
      Alert.alert('Backtest', extractApiError(err));
    } finally {
      setLaunching(false);
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <SubScreenHeader
        title="Backtesting & Risque"
        subtitle="Simulation historique & VaR portefeuille"
        onBack={() => navigation.goBack()}
      />

      <View style={styles.tabs}>
        {(
          [
            { k: 'backtest', l: 'Backtesting' },
            { k: 'risk', l: 'Risque Portefeuille' },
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

      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={loading}
            onRefresh={() => void loadAll(true)}
            tintColor={Colors.accent}
          />
        }
      >
        {tab === 'backtest' ? (
          <>
            <FadeSlideIn>
              <GlassCard elevated padding={16}>
                <Text style={styles.cardTitle}>Lancer une simulation (30 jours)</Text>

                <Text style={styles.fieldLbl}>Actif</Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.chipRow}
                >
                  {BT_SYMBOLS.map((s) => {
                    const active = btSymbol === s;
                    return (
                      <Pressable
                        key={s}
                        style={[styles.chip, active && styles.chipActive]}
                        onPress={() => {
                          void hapticTap();
                          setBtSymbol(s);
                        }}
                      >
                        <AssetAvatar symbol={s} size={22} />
                        <Text style={[styles.chipTxt, active && styles.chipTxtActive]}>
                          {formatDisplaySymbol(s)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>

                <Text style={styles.fieldLbl}>Stratégie</Text>
                <View style={styles.stratRow}>
                  {BT_STRATS.map((st) => {
                    const active = btStrategy === st.key;
                    return (
                      <Pressable
                        key={st.key}
                        style={[styles.stratChip, active && styles.chipActive]}
                        onPress={() => {
                          void hapticTap();
                          setBtStrategy(st.key);
                        }}
                      >
                        <Text style={[styles.chipTxt, active && styles.chipTxtActive]}>
                          {st.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <ScalePressable
                  style={[styles.primaryBtn, launching && { opacity: 0.6 }]}
                  disabled={launching}
                  onPress={() => void handleLaunchBacktest()}
                >
                  {launching ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <>
                      <Ionicons name="play" size={16} color="#FFFFFF" />
                      <Text style={styles.primaryTxt}>Exécuter le Backtest</Text>
                    </>
                  )}
                </ScalePressable>
              </GlassCard>
            </FadeSlideIn>

            <Text style={styles.secHeading}>Historique ({btRuns.length})</Text>

            {loading && btRuns.length === 0 ? (
              <ShimmerSkeleton height={110} />
            ) : btRuns.length === 0 ? (
              <GlassCard padding={20}>
                <Text style={styles.emptyTxt}>
                  Aucune simulation exécutée pour le moment. Choisissez un actif et lancez votre premier backtest.
                </Text>
              </GlassCard>
            ) : (
              btRuns.map((run, idx) => {
                const pos = (run.totalReturn ?? 0) >= 0;
                return (
                  <FadeSlideIn key={run.id} delay={40 + idx * 35}>
                    <GlassCard padding={15}>
                      <View style={styles.runHead}>
                        <View style={styles.runLeft}>
                          <AssetAvatar symbol={run.symbol} size={34} />
                          <View>
                            <Text style={styles.runSym}>{formatDisplaySymbol(run.symbol)}</Text>
                            <Text style={styles.runStrat}>{run.strategy}</Text>
                          </View>
                        </View>
                        <View
                          style={[
                            styles.retPill,
                            { backgroundColor: pos ? Colors.bullSoft : Colors.bearSoft },
                          ]}
                        >
                          <Text
                            style={[
                              styles.retTxt,
                              { color: pos ? Colors.bull : Colors.bear },
                            ]}
                          >
                            {formatPercent(run.totalReturn ?? 0)}
                          </Text>
                        </View>
                      </View>

                      <View style={styles.metricsRow}>
                        <View style={styles.metricBox}>
                          <Text style={styles.metricLbl}>Sharpe</Text>
                          <Text style={styles.metricVal}>
                            {run.sharpeRatio !== null && run.sharpeRatio !== undefined
                              ? run.sharpeRatio.toFixed(2)
                              : 'N/A'}
                          </Text>
                        </View>
                        <View style={styles.metricBox}>
                          <Text style={styles.metricLbl}>Drawdown</Text>
                          <Text style={[styles.metricVal, { color: Colors.bear }]}>
                            {run.maxDrawdown !== null && run.maxDrawdown !== undefined
                              ? `${run.maxDrawdown.toFixed(1)}%`
                              : 'N/A'}
                          </Text>
                        </View>
                        <View style={styles.metricBox}>
                          <Text style={styles.metricLbl}>Win Rate</Text>
                          <Text style={[styles.metricVal, { color: Colors.bull }]}>
                            {run.winRate !== null && run.winRate !== undefined
                              ? `${run.winRate.toFixed(0)}%`
                              : 'N/A'}
                          </Text>
                        </View>
                      </View>
                    </GlassCard>
                  </FadeSlideIn>
                );
              })
            )}
          </>
        ) : (
          <FadeSlideIn>
            {loading && !analytics ? (
              <ShimmerSkeleton height={180} />
            ) : analytics ? (
              <GlassCard elevated padding={16}>
                <Text style={styles.cardTitle}>Intelligence Risque Portefeuille</Text>
                <Text style={styles.subMuted}>
                  Concentration : {analytics.hhiLevel} · Exposition{' '}
                  {(analytics.totalExposurePct ?? 0).toFixed(1)}%
                </Text>

                <View style={styles.metricsRow}>
                  <View style={styles.metricBox}>
                    <Text style={styles.metricLbl}>VaR 95%</Text>
                    <Text style={[styles.metricVal, { color: Colors.warn }]}>
                      {maskValue(formatCurrency(analytics.var95Amount ?? 0))}
                    </Text>
                  </View>
                  <View style={styles.metricBox}>
                    <Text style={styles.metricLbl}>CVaR 95%</Text>
                    <Text style={[styles.metricVal, { color: Colors.bear }]}>
                      {maskValue(formatCurrency(analytics.cvar95Amount ?? 0))}
                    </Text>
                  </View>
                </View>

                <View style={styles.metricsRow}>
                  <View style={styles.metricBox}>
                    <Text style={styles.metricLbl}>Volatilité ann.</Text>
                    <Text style={styles.metricVal}>
                      {(analytics.annualizedVolatilityPct ?? 0).toFixed(1)}%
                    </Text>
                  </View>
                  <View style={styles.metricBox}>
                    <Text style={styles.metricLbl}>Indice HHI</Text>
                    <Text style={styles.metricVal}>
                      {(analytics.hhi ?? 0).toFixed(2)}
                    </Text>
                  </View>
                </View>
              </GlassCard>
            ) : (
              <GlassCard padding={22}>
                <Text style={styles.emptyTxt}>
                  Ouvrez au moins une position dans votre portefeuille pour visualiser votre analyse VaR / CVaR.
                </Text>
              </GlassCard>
            )}
          </FadeSlideIn>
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
    cardTitle: { fontSize: 16, fontWeight: '800', color: Colors.textPrimary, marginBottom: 4 },
    subMuted: { fontSize: 12.5, color: Colors.textTertiary, marginBottom: 12 },
    fieldLbl: {
      fontSize: 11,
      fontWeight: '800',
      color: Colors.textTertiary,
      textTransform: 'uppercase',
      marginTop: 12,
      marginBottom: 8,
    },
    chipRow: { gap: 8 },
    stratRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: Radii.pill,
      backgroundColor: Colors.surface0,
      borderWidth: 1,
      borderColor: Colors.borderSubtle,
    },
    stratChip: {
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: Radii.pill,
      backgroundColor: Colors.surface0,
      borderWidth: 1,
      borderColor: Colors.borderSubtle,
    },
    chipActive: { backgroundColor: Colors.accent, borderColor: Colors.accent },
    chipTxt: { fontSize: 12, fontWeight: '800', color: Colors.textSecondary },
    chipTxtActive: { color: '#FFFFFF' },
    primaryBtn: {
      marginTop: 16,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 7,
      height: 46,
      borderRadius: 14,
      backgroundColor: Colors.accent,
    },
    primaryTxt: { fontSize: 14, fontWeight: '800', color: '#FFFFFF' },
    secHeading: { fontSize: 15, fontWeight: '800', color: Colors.textPrimary, marginTop: 4 },
    emptyTxt: { fontSize: 13, color: Colors.textTertiary, textAlign: 'center', lineHeight: 19 },
    runHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    runLeft: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    runSym: { fontSize: 15, fontWeight: '800', color: Colors.textPrimary },
    runStrat: { fontSize: 11.5, color: Colors.textTertiary },
    retPill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: Radii.pill },
    retTxt: { fontSize: 12.5, fontWeight: '900', fontVariant: ['tabular-nums'] },
    metricsRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
    metricBox: {
      flex: 1,
      backgroundColor: Colors.surface0,
      borderRadius: 12,
      padding: 10,
    },
    metricLbl: { fontSize: 10.5, color: Colors.textMuted, fontWeight: '600' },
    metricVal: {
      fontSize: 14,
      fontWeight: '800',
      color: Colors.textPrimary,
      marginTop: 2,
      fontVariant: ['tabular-nums'],
    },
  });
