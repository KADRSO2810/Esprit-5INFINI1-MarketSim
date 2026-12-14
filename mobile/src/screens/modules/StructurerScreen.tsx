import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { extractApiError } from '../../api/client';
import {
  applyStructurerToWallet,
  runPortfolioStructurer,
  StructurerResponse,
} from '../../api/extendedEndpoints';
import { FadeSlideIn, ScalePressable } from '../../components/AnimatedPrimitives';
import { GlassCard } from '../../components/GlassCard';
import { SubScreenHeader } from '../../components/SubScreenHeader';
import { useMobileFeatures } from '../../context/MobileFeaturesContext';
import { useTheme } from '../../context/ThemeContext';
import type { HubStackParamList } from '../../navigation/types';
import { hapticError, hapticImpact, hapticSuccess } from '../../services/haptics';
import { Gradients, Radii } from '../../theme/tokens';
import { formatCurrency, formatDisplaySymbol } from '../../utils/format';

type Props = NativeStackScreenProps<HubStackParamList, 'Structurer'>;

const PROFILES = [
  { id: 'SAFE', label: 'Prudent', cash: 30, maxAsset: 15, maxTail: 3.5 },
  { id: 'BALANCED', label: 'Équilibré', cash: 18, maxAsset: 22, maxTail: 5.5 },
  { id: 'DYNAMIC', label: 'Dynamique', cash: 10, maxAsset: 30, maxTail: 8.0 },
] as const;

export const StructurerScreen: React.FC<Props> = ({ navigation }) => {
  const { colors, heroGradient } = useTheme();
  const { maskValue } = useMobileFeatures();

  const [profileId, setProfileId] = useState<'SAFE' | 'BALANCED' | 'DYNAMIC'>('BALANCED');
  const [result, setResult] = useState<StructurerResponse | null>(null);
  const [running, setRunning] = useState(false);
  const [applying, setApplying] = useState(false);

  const activeProfile = PROFILES.find((p) => p.id === profileId) || PROFILES[1];

  const handleCompute = async () => {
    await hapticImpact('medium');
    setRunning(true);
    try {
      const res = await runPortfolioStructurer({
        minCashFloorPct: activeProfile.cash,
        maxSingleAssetWeightPct: activeProfile.maxAsset,
        maxAcceptableTailLossPct: activeProfile.maxTail,
        lookbackDays: 60,
      });
      setResult(res);
      await hapticSuccess();
    } catch (err) {
      await hapticError();
      Alert.alert('Portfolio Structurer', extractApiError(err));
    } finally {
      setRunning(false);
    }
  };

  const handleApplyToWallet = async () => {
    await hapticImpact('medium');
    setApplying(true);
    try {
      await applyStructurerToWallet();
      await hapticSuccess();
      Alert.alert(
        'Allocation appliquée',
        'Vos cartes multi-actifs ont été rééquilibrées selon le modèle HDSF.'
      );
    } catch (err) {
      await hapticError();
      Alert.alert('Application Wallet', extractApiError(err));
    } finally {
      setApplying(false);
    }
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.surface0 }]} edges={['top']}>
      <SubScreenHeader
        title="Portfolio Structurer HDSF"
        subtitle="Optimisation GMV + ERC + Min-CVaR"
        onBack={() => navigation.goBack()}
      />

      <ScrollView contentContainerStyle={styles.scroll}>
        <FadeSlideIn>
          <GlassCard accentBar elevated padding={16}>
            <Text style={[styles.title, { color: colors.textPrimary }]}>
              Profil de risque cible
            </Text>
            <Text style={[styles.sub, { color: colors.textTertiary }]}>
              Calcule la répartition optimale multi-actifs et réduit la perte extrême (CVaR 95%).
            </Text>

            <View style={styles.profRow}>
              {PROFILES.map((p) => {
                const active = profileId === p.id;
                return (
                  <ScalePressable
                    key={p.id}
                    haptic
                    style={[
                      styles.profBtn,
                      {
                        backgroundColor: active ? colors.accentSoft : colors.inputBg,
                        borderColor: active ? colors.accentBorder : colors.borderSubtle,
                      },
                    ]}
                    onPress={() => setProfileId(p.id)}
                  >
                    <Text
                      style={[
                        styles.profLbl,
                        { color: active ? colors.accent : colors.textPrimary },
                      ]}
                    >
                      {p.label}
                    </Text>
                    <Text style={[styles.profMeta, { color: colors.textMuted }]}>
                      Cash ≥ {p.cash}%
                    </Text>
                  </ScalePressable>
                );
              })}
            </View>

            <ScalePressable
              style={[styles.primaryBtn, running && { opacity: 0.7 }]}
              disabled={running}
              onPress={() => void handleCompute()}
            >
              <LinearGradient
                colors={[...Gradients.energy]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.primaryGrad}
              >
                {running ? (
                  <ActivityIndicator color="#060A13" />
                ) : (
                  <>
                    <Ionicons name="sparkles" size={17} color="#060A13" />
                    <Text style={styles.primaryTxt}>Calculer la structure optimale</Text>
                  </>
                )}
              </LinearGradient>
            </ScalePressable>
          </GlassCard>
        </FadeSlideIn>

        {result ? (
          <>
            <FadeSlideIn delay={60}>
              <LinearGradient colors={[...heroGradient]} style={styles.heroCard}>
                <Text style={styles.heroTag}>RÉDUCTION DE PERTE EXTRÊME (HDSF)</Text>
                <Text style={styles.heroBig}>
                  -{result.lossReduction.cvarReductionPct.toFixed(1)}% CVaR
                </Text>
                <Text style={styles.heroSub}>
                  Économie potentielle en crise :{' '}
                  {maskValue(formatCurrency(result.lossReduction.savedTailLossAmount))} · Bouclier
                  Cash {result.cashShieldPct.toFixed(1)}%
                </Text>

                <View style={styles.kpiRow}>
                  <View style={styles.kpi}>
                    <Text style={styles.kpiL}>Sharpe</Text>
                    <Text style={styles.kpiV}>
                      {result.structuredMetrics.sharpeRatio.toFixed(2)}
                    </Text>
                  </View>
                  <View style={styles.kpi}>
                    <Text style={styles.kpiL}>Volatilité</Text>
                    <Text style={styles.kpiV}>
                      {result.structuredMetrics.annualVolatilityPct.toFixed(1)}%
                    </Text>
                  </View>
                  <View style={styles.kpi}>
                    <Text style={styles.kpiL}>Diversif.</Text>
                    <Text style={styles.kpiV}>
                      {result.lossReduction.diversificationScore.toFixed(0)}/100
                    </Text>
                  </View>
                </View>

                <ScalePressable
                  style={[styles.applyBtn, applying && { opacity: 0.7 }]}
                  disabled={applying}
                  onPress={() => void handleApplyToWallet()}
                >
                  <Ionicons name="card" size={15} color="#060A13" />
                  <Text style={styles.applyTxt}>
                    {applying ? 'Synchronisation...' : 'Appliquer aux Cartes Multi-Actifs'}
                  </Text>
                </ScalePressable>
              </LinearGradient>
            </FadeSlideIn>

            {result.allocations.map((a, idx) => (
              <FadeSlideIn key={a.symbol} delay={100 + idx * 35}>
                <GlassCard padding={13}>
                  <View style={styles.allocRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.sym, { color: colors.textPrimary }]}>
                        {formatDisplaySymbol(a.symbol)} · {a.assetClass}
                      </Text>
                      <Text style={[styles.allocSub, { color: colors.textTertiary }]}>
                        {a.sectorDomain} · Vol {a.annualVolatilityPct.toFixed(1)}%
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={[styles.weight, { color: colors.accent }]}>
                        {a.finalWeightPct.toFixed(1)}%
                      </Text>
                      <Text style={[styles.allocSub, { color: colors.textSecondary }]}>
                        {maskValue(formatCurrency(a.targetValue))} · {a.rebalanceAction}
                      </Text>
                    </View>
                  </View>
                </GlassCard>
              </FadeSlideIn>
            ))}
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { padding: 14, paddingBottom: 30, gap: 12 },
  title: { fontSize: 16, fontWeight: '800' },
  sub: { fontSize: 12, marginTop: 4, lineHeight: 17 },
  profRow: { flexDirection: 'row', gap: 8, marginTop: 14 },
  profBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: Radii.md,
    borderWidth: 1,
    alignItems: 'center',
  },
  profLbl: { fontSize: 13, fontWeight: '800' },
  profMeta: { fontSize: 10.5, marginTop: 2 },
  primaryBtn: { marginTop: 14, borderRadius: Radii.md, overflow: 'hidden' },
  primaryGrad: {
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryTxt: { fontSize: 14, fontWeight: '900', color: '#060A13' },
  heroCard: { borderRadius: Radii.xl, padding: 18 },
  heroTag: { fontSize: 10, fontWeight: '800', color: '#7DD3FC', letterSpacing: 0.7 },
  heroBig: { fontSize: 30, fontWeight: '900', color: '#FFFFFF', marginTop: 4 },
  heroSub: { fontSize: 12, color: '#E2E8F0', marginTop: 4 },
  kpiRow: {
    flexDirection: 'row',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.16)',
  },
  kpi: { flex: 1 },
  kpiL: { fontSize: 10.5, color: '#CBD5E1' },
  kpiV: { fontSize: 16, fontWeight: '900', color: '#FFFFFF', marginTop: 2 },
  applyBtn: {
    marginTop: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: '#38BDF8',
    height: 44,
    borderRadius: Radii.md,
  },
  applyTxt: { fontSize: 13, fontWeight: '800', color: '#060A13' },
  allocRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sym: { fontSize: 14, fontWeight: '800' },
  allocSub: { fontSize: 11.5, marginTop: 2 },
  weight: { fontSize: 16, fontWeight: '900' },
});
