import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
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
  ChallengeLeaderRow,
  CustomChallengeItem,
  getActiveChallenges,
  getChallengeDetail,
  getChallengeLeaderboard,
  submitChallengeRun,
} from '../../api/extendedEndpoints';
import { FadeSlideIn, ScalePressable } from '../../components/AnimatedPrimitives';
import { GlassCard } from '../../components/GlassCard';
import { SparklineSvg } from '../../components/SparklineSvg';
import { SubScreenHeader } from '../../components/SubScreenHeader';
import { useTheme } from '../../context/ThemeContext';
import type { HubStackParamList } from '../../navigation/types';
import { hapticError, hapticImpact, hapticSuccess } from '../../services/haptics';
import { getCachedSync } from '../../services/apiCache';
import { Radii } from '../../theme/tokens';
import { formatCurrency, formatPercent, formatPrice } from '../../utils/format';

type Props = NativeStackScreenProps<HubStackParamList, 'Challenges'>;

export const ChallengesScreen: React.FC<Props> = ({ navigation }) => {
  const { colors } = useTheme();
  const [list, setList] = useState<CustomChallengeItem[]>(
    () => getCachedSync<CustomChallengeItem[]>('challenges:active') ?? []
  );
  const [loading, setLoading] = useState(
    () => !getCachedSync<CustomChallengeItem[]>('challenges:active')
  );
  const [leaderboard, setLeaderboard] = useState<ChallengeLeaderRow[]>([]);

  // Mini-moteur de trading défi jouable en direct
  const [playing, setPlaying] = useState<CustomChallengeItem | null>(null);
  const [stepIdx, setStepIdx] = useState(0);
  const [cash, setCash] = useState(50000);
  const [units, setUnits] = useState(0);
  const [tradesCount, setTradesCount] = useState(0);
  const [equityCurve, setEquityCurve] = useState<number[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const loadChallenges = useCallback(async (forceRefresh = false) => {
    if (!getCachedSync<CustomChallengeItem[]>('challenges:active') || forceRefresh) {
      setLoading(true);
    }
    try {
      const ch = await getActiveChallenges(forceRefresh);
      setList(ch);
      if (ch.length > 0) {
        void getChallengeLeaderboard(ch[0].id)
          .then(setLeaderboard)
          .catch(() => {});
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadChallenges();
    }, [loadChallenges])
  );

  const startPlay = async (ch: CustomChallengeItem) => {
    try {
      const full = await getChallengeDetail(ch.id);
      const traj = full.trajectory?.length
        ? full.trajectory
        : Array.from({ length: 40 }, (_, i) => {
            const p = full.initialPrice * (1 + Math.sin(i * 0.35) * 0.12 + i * 0.002);
            return { step: i + 1, open: p, high: p * 1.01, low: p * 0.99, close: p, volume: 1000 };
          });
      setPlaying({ ...full, trajectory: traj });
      setStepIdx(5);
      setCash(full.initialCapital || 50000);
      setUnits(0);
      setTradesCount(0);
      setEquityCurve([full.initialCapital || 50000]);
    } catch (err) {
      Alert.alert('Défi', extractApiError(err));
    }
  };

  // Avance automatique des bougies pendant la partie (1 tick / 1.2s)
  useEffect(() => {
    if (!playing?.trajectory?.length) return;
    const traj = playing.trajectory;
    if (stepIdx >= traj.length - 1) return;

    const timer = setInterval(() => {
      setStepIdx((prev) => {
        const next = Math.min(traj.length - 1, prev + 1);
        const price = traj[next].close;
        setEquityCurve((ec) => [...ec, cash + units * price]);
        return next;
      });
    }, 1200);
    return () => clearInterval(timer);
  }, [playing, stepIdx, cash, units]);

  const currentPrice = playing?.trajectory?.[stepIdx]?.close ?? playing?.initialPrice ?? 100;
  const currentHint = playing?.trajectory?.[stepIdx]?.hint;
  const currentEquity = cash + units * currentPrice;
  const initialCap = playing?.initialCapital || 50000;
  const netPnl = currentEquity - initialCap;
  const returnPct = (netPnl / initialCap) * 100;

  const buyHalf = () => {
    const budget = cash * 0.5;
    if (budget < 10) return;
    void hapticImpact('medium');
    setUnits((u) => u + budget / currentPrice);
    setCash((c) => c - budget);
    setTradesCount((t) => t + 1);
  };

  const sellAll = () => {
    if (units <= 0) return;
    void hapticImpact('medium');
    setCash((c) => c + units * currentPrice);
    setUnits(0);
    setTradesCount((t) => t + 1);
  };

  const finishAndSubmit = async () => {
    if (!playing) return;
    setSubmitting(true);
    try {
      await submitChallengeRun(playing.id, {
        netPnl,
        returnPct,
        maxDrawdownPct: Math.max(0, -returnPct),
        tradesCount,
        equityCurve: equityCurve.slice(-40),
      });
      await hapticSuccess();
      setPlaying(null);
      Alert.alert(
        'Score enregistré ! 🏆',
        `PnL : ${formatCurrency(netPnl, true)} (${formatPercent(returnPct)})`
      );
      await loadChallenges();
    } catch (err) {
      await hapticError();
      Alert.alert('Soumission', extractApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.surface0 }]} edges={['top']}>
      <SubScreenHeader
        title="Défis & Challenges"
        subtitle="Compétitions de trading en direct"
        onBack={() => navigation.goBack()}
        showPrivacyEye={false}
      />

      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl refreshing={loading} onRefresh={() => void loadChallenges()} tintColor={colors.accent} />
        }
      >
        {loading && !list.length ? (
          <ActivityIndicator color={colors.accent} style={{ marginTop: 32 }} />
        ) : !list.length ? (
          <GlassCard padding={20}>
            <Text style={[styles.sub, { color: colors.textTertiary, textAlign: 'center' }]}>
              Aucun défi actif pour le moment.
            </Text>
          </GlassCard>
        ) : (
          list.map((ch, idx) => (
            <FadeSlideIn key={ch.id} delay={idx * 45}>
              <GlassCard accentBar elevated padding={15}>
                <Text style={[styles.cat, { color: colors.accent }]}>
                  {ch.category} · Levier max {ch.maxLeverage}x
                </Text>
                <Text style={[styles.title, { color: colors.textPrimary }]}>
                  {ch.assetName} ({ch.assetSymbol})
                </Text>
                <Text style={[styles.sub, { color: colors.textSecondary }]}>{ch.description}</Text>
                <Text style={[styles.meta, { color: colors.textMuted }]}>
                  Capital : {formatCurrency(ch.initialCapital)} · Durée : {ch.durationMinutes} min
                </Text>
                <ScalePressable
                  haptic
                  style={[styles.playBtn, { backgroundColor: colors.accent }]}
                  onPress={() => void startPlay(ch)}
                >
                  <Ionicons name="play" size={16} color="#060A13" />
                  <Text style={styles.playTxt}>Jouer ce Défi maintenant</Text>
                </ScalePressable>
              </GlassCard>
            </FadeSlideIn>
          ))
        )}

        {leaderboard.length > 0 ? (
          <GlassCard padding={14}>
            <Text style={[styles.title, { color: colors.textPrimary, marginBottom: 8 }]}>
              Classement du Défi
            </Text>
            {leaderboard.slice(0, 8).map((row, i) => (
              <View key={i} style={[styles.lbRow, { borderTopColor: colors.borderSubtle }]}>
                <Text style={[styles.lbName, { color: colors.textPrimary }]}>
                  #{row.rank || i + 1} {row.pseudo || row.userName || 'Trader'}
                </Text>
                <Text
                  style={[
                    styles.lbVal,
                    { color: row.returnPct >= 0 ? colors.bull : colors.bear },
                  ]}
                >
                  {formatPercent(row.returnPct)}
                </Text>
              </View>
            ))}
          </GlassCard>
        ) : null}
      </ScrollView>

      {/* Modale de jeu Live Challenge */}
      <Modal visible={!!playing} animationType="slide" onRequestClose={() => setPlaying(null)}>
        <SafeAreaView style={[styles.root, { backgroundColor: colors.surface0 }]}>
          <SubScreenHeader
            title={playing ? `${playing.assetSymbol} · Live` : 'Défi'}
            subtitle={`Bougie ${stepIdx + 1}/${playing?.trajectory?.length ?? 0}`}
            onBack={() => setPlaying(null)}
            showPrivacyEye={false}
          />
          <ScrollView contentContainerStyle={styles.scroll}>
            <GlassCard accentBar elevated padding={16}>
              <Text style={[styles.bigPrice, { color: colors.textPrimary }]}>
                {formatPrice(currentPrice)}
              </Text>
              <Text
                style={[
                  styles.pnl,
                  { color: netPnl >= 0 ? colors.bull : colors.bear },
                ]}
              >
                Equity : {formatCurrency(currentEquity)} ({formatPercent(returnPct)})
              </Text>
              {currentHint ? (
                <View style={[styles.hintBox, { backgroundColor: colors.warnSoft }]}>
                  <Text style={{ color: colors.warn, fontSize: 12, fontWeight: '700' }}>
                    {currentHint}
                  </Text>
                </View>
              ) : null}
              <View style={{ alignItems: 'center', marginVertical: 14 }}>
                <SparklineSvg
                  data={(playing?.trajectory || []).slice(0, stepIdx + 1).map((c) => c.close)}
                  width={290}
                  height={110}
                  positive={netPnl >= 0}
                />
              </View>
              <Text style={[styles.meta, { color: colors.textTertiary }]}>
                Cash : {formatCurrency(cash)} · Position : {units.toFixed(2)} {playing?.assetSymbol} · Trades : {tradesCount}
              </Text>

              <View style={styles.tradeRow}>
                <ScalePressable
                  style={[styles.buyBtn, { backgroundColor: colors.bull }]}
                  onPress={buyHalf}
                >
                  <Text style={styles.tradeTxt}>ACHETER 50%</Text>
                </ScalePressable>
                <ScalePressable
                  style={[styles.buyBtn, { backgroundColor: colors.bear }]}
                  onPress={sellAll}
                >
                  <Text style={styles.tradeTxt}>TOUT VENDRE</Text>
                </ScalePressable>
              </View>

              <ScalePressable
                style={[styles.playBtn, { backgroundColor: colors.accent, marginTop: 12 }]}
                disabled={submitting}
                onPress={() => void finishAndSubmit()}
              >
                <Text style={styles.playTxt}>
                  {submitting ? 'Enregistrement...' : 'Terminer & Soumettre mon Score'}
                </Text>
              </ScalePressable>
            </GlassCard>
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { padding: 14, paddingBottom: 28, gap: 12 },
  cat: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.5 },
  title: { fontSize: 16, fontWeight: '900', marginTop: 2 },
  sub: { fontSize: 12.5, marginTop: 5, lineHeight: 18 },
  meta: { fontSize: 11.5, marginTop: 8, fontWeight: '600' },
  playBtn: {
    marginTop: 12,
    height: 44,
    borderRadius: Radii.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  playTxt: { fontSize: 13.5, fontWeight: '800', color: '#060A13' },
  lbRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderTopWidth: 1,
  },
  lbName: { fontSize: 13, fontWeight: '700' },
  lbVal: { fontSize: 13, fontWeight: '900' },
  bigPrice: { fontSize: 28, fontWeight: '900' },
  pnl: { fontSize: 14, fontWeight: '800', marginTop: 4 },
  hintBox: { marginTop: 10, padding: 10, borderRadius: Radii.sm },
  tradeRow: { flexDirection: 'row', gap: 10, marginTop: 14 },
  buyBtn: { flex: 1, height: 48, borderRadius: Radii.md, alignItems: 'center', justifyContent: 'center' },
  tradeTxt: { color: '#FFFFFF', fontWeight: '900', fontSize: 13 },
});
