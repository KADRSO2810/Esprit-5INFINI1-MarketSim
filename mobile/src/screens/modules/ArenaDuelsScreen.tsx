import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { extractApiError } from '../../api/client';
import {
  ArenaPresetItem,
  createAiDuel,
  createFriendDuel,
  DuelFullScenario,
  DuelLeaderItem,
  DuelMatchItem,
  DuelScenarioItem,
  getArenaPresets,
  getDuelLeaderboard,
  getDuelScenarioDetail,
  getDuelScenarios,
  getMyDuels,
  submitDuelRun,
} from '../../api/extendedEndpoints';
import { GlassCard } from '../../components/GlassCard';
import { SparklineSvg } from '../../components/SparklineSvg';
import { SubScreenHeader } from '../../components/SubScreenHeader';
import { shareDuelInvitation, TraderMatrixBadge } from '../../components/TraderMatrixBadge';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import type { HubStackParamList } from '../../navigation/types';
import { hapticError, hapticImpact, hapticSuccess, hapticTap } from '../../services/haptics';
import { getCachedSync } from '../../services/apiCache';
import { Radii, type ThemePalette } from '../../theme/tokens';
import { formatCurrency, formatPercent, formatPrice } from '../../utils/format';

type Props = NativeStackScreenProps<HubStackParamList, 'ArenaDuels'>;

export const ArenaDuelsScreen: React.FC<Props> = ({ navigation }) => {
  const { user } = useAuth();
  const { colors } = useTheme();
  const Colors = colors;
  const styles = useMemo(() => createStyles(Colors), [Colors]);
  const [tab, setTab] = useState<'duels' | 'arena' | 'leaderboard'>('duels');
  const [scenarios, setScenarios] = useState<DuelScenarioItem[]>(
    () => getCachedSync<DuelScenarioItem[]>('duels:scenarios') ?? []
  );
  const [myDuels, setMyDuels] = useState<DuelMatchItem[]>(
    () => getCachedSync<DuelMatchItem[]>('duels:mine') ?? []
  );
  const [leaders, setLeaders] = useState<DuelLeaderItem[]>(
    () => getCachedSync<DuelLeaderItem[]>('duels:leaderboard') ?? []
  );
  const [presets, setPresets] = useState<ArenaPresetItem[]>(
    () => getCachedSync<ArenaPresetItem[]>('arena:presets') ?? []
  );
  const [selectedScenario, setSelectedScenario] = useState<string>(
    () => getCachedSync<DuelScenarioItem[]>('duels:scenarios')?.[0]?.id ?? ''
  );
  const [friendPseudo, setFriendPseudo] = useState('');
  const [loading, setLoading] = useState(
    () => !getCachedSync<DuelScenarioItem[]>('duels:scenarios')
  );
  const [busy, setBusy] = useState(false);

  // Mini-simulateur Duel 1v1 jouable en direct
  const [activeMatch, setActiveMatch] = useState<{
    match: DuelMatchItem;
    scenario: DuelFullScenario;
  } | null>(null);
  const [stepIdx, setStepIdx] = useState(4);
  const [simCash, setSimCash] = useState(50000);
  const [simUnits, setSimUnits] = useState(0);
  const [simTrades, setSimTrades] = useState(0);
  const [simCurve, setSimCurve] = useState<number[]>([]);

  // Charge uniquement l'onglet actif avec cache SWR instantané
  const loadTabData = useCallback(
    async (activeTab: 'duels' | 'arena' | 'leaderboard', forceRefresh = false) => {
      const hasData =
        (activeTab === 'duels' && scenarios.length > 0) ||
        (activeTab === 'arena' && presets.length > 0) ||
        (activeTab === 'leaderboard' && leaders.length > 0);
      if (!hasData || forceRefresh) setLoading(true);
      try {
        if (activeTab === 'duels') {
          const [sc, mine] = await Promise.all([
            getDuelScenarios().catch(() => []),
            getMyDuels(forceRefresh).catch(() => []),
          ]);
          setScenarios(sc);
          if (sc.length && !selectedScenario) setSelectedScenario(sc[0].id);
          setMyDuels(mine);
        } else if (activeTab === 'arena') {
          const pr = await getArenaPresets().catch(() => []);
          setPresets(pr);
        } else {
          const lb = await getDuelLeaderboard(forceRefresh).catch(() => []);
          setLeaders(lb);
        }
      } finally {
        setLoading(false);
      }
    },
    [scenarios.length, presets.length, leaders.length, selectedScenario]
  );

  const loadAll = useCallback(() => loadTabData(tab, true), [loadTabData, tab]);

  useFocusEffect(
    useCallback(() => {
      void loadTabData(tab, false);
    }, [loadTabData, tab])
  );

  const handleCreateFriendDuel = async () => {
    if (!selectedScenario) return;
    setBusy(true);
    try {
      const match = await createFriendDuel(selectedScenario, friendPseudo);
      await hapticSuccess();
      setFriendPseudo('');
      await loadAll();
      await shareDuelInvitation({
        scenarioTitle: match.scenarioTitle,
        inviteToken: match.inviteToken,
        challenger: user?.pseudo || 'trader',
      });
    } catch (err) {
      await hapticError();
      Alert.alert('Duel 1v1', extractApiError(err));
    } finally {
      setBusy(false);
    }
  };

  const openPlayableDuel = async (match: DuelMatchItem, scenarioId: string) => {
    try {
      const sc = await getDuelScenarioDetail(scenarioId);
      const cap = sc.initialCapital || 50000;
      setActiveMatch({ match, scenario: sc });
      setStepIdx(Math.min(4, Math.max(0, (sc.priceTrajectory?.length || 1) - 1)));
      setSimCash(cap);
      setSimUnits(0);
      setSimTrades(0);
      setSimCurve([cap]);
    } catch (err) {
      Alert.alert('Duel', extractApiError(err));
    }
  };

  React.useEffect(() => {
    if (!activeMatch) return;
    const pts = activeMatch.scenario.priceTrajectory || [];
    if (stepIdx >= pts.length - 1) return;
    const t = setInterval(() => {
      setStepIdx((prev) => {
        const next = Math.min(pts.length - 1, prev + 1);
        const p = pts[next]?.close || 100;
        setSimCurve((c) => [...c, simCash + simUnits * p]);
        return next;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [activeMatch, stepIdx, simCash, simUnits]);

  const handleCreateAiDuel = async () => {
    if (!selectedScenario) return;
    setBusy(true);
    try {
      const match = await createAiDuel(selectedScenario);
      await hapticSuccess();
      await loadAll();
      await openPlayableDuel(match, selectedScenario);
    } catch (err) {
      await hapticError();
      Alert.alert('Duel IA', extractApiError(err));
    } finally {
      setBusy(false);
    }
  };

  const simPrice = activeMatch?.scenario.priceTrajectory?.[stepIdx]?.close ?? 100;
  const simInit = activeMatch?.scenario.initialCapital || 50000;
  const simEq = simCash + simUnits * simPrice;
  const simPnl = simEq - simInit;
  const simRoi = (simPnl / simInit) * 100;

  const finishPlayableDuel = async () => {
    if (!activeMatch) return;
    setBusy(true);
    try {
      const updated = await submitDuelRun({
        matchId: activeMatch.match.id,
        netPnl: simPnl,
        returnPct: simRoi,
        maxDrawdownPct: Math.max(0, -simRoi),
        tradesCount: simTrades,
        equityCurve: simCurve.slice(-40),
      });
      await hapticSuccess();
      setActiveMatch(null);
      Alert.alert(
        'Duel terminé ! ⚔️',
        `Votre ROI : ${formatPercent(simRoi)} (${formatCurrency(simPnl, true)})\nVainqueur : ${updated.winnerName || 'En attente adversaire'}`
      );
      await loadAll();
    } catch (err) {
      await hapticError();
      Alert.alert('Soumission Duel', extractApiError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <SubScreenHeader
        title="Duels 1v1 & Arène"
        subtitle="Défis WhatsApp, Bots IA & Crises"
        onBack={() => navigation.goBack()}
        showPrivacyEye={false}
      />

      <View style={styles.tabs}>
        {(
          [
            { k: 'duels', l: 'Duels 1v1' },
            { k: 'arena', l: 'Arène Crises' },
            { k: 'leaderboard', l: 'Classement' },
          ] as const
        ).map((t) => (
          <Pressable
            key={t.k}
            style={[styles.tabBtn, tab === t.k && styles.tabActive]}
            onPress={() => {
              void hapticTap();
              setTab(t.k);
            }}
          >
            <Text style={[styles.tabTxt, tab === t.k && { color: Colors.accent }]}>{t.l}</Text>
          </Pressable>
        ))}
      </View>

      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl refreshing={loading} onRefresh={() => void loadAll()} tintColor={Colors.accent} />
        }
      >
        {loading && !scenarios.length && !presets.length ? (
          <ActivityIndicator color={Colors.accent} style={{ marginTop: 32 }} />
        ) : tab === 'duels' ? (
          <>
            <GlassCard accentBar padding={15}>
              <Text style={styles.cardTitle}>Lancer un Duel 1v1</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.scRow}>
                {scenarios.map((sc) => {
                  const active = selectedScenario === sc.id;
                  return (
                    <Pressable
                      key={sc.id}
                      style={[styles.scChip, active && styles.scActive]}
                      onPress={() => {
                        void hapticTap();
                        setSelectedScenario(sc.id);
                      }}
                    >
                      <Text style={[styles.scTxt, active && { color: Colors.accent }]}>
                        {sc.codeName}
                      </Text>
                      <Text style={styles.scDiff}>{sc.difficulty}</Text>
                    </Pressable>
                  );
                })}
              </ScrollView>

              <TextInput
                style={styles.input}
                value={friendPseudo}
                onChangeText={setFriendPseudo}
                placeholder="Pseudo de l’ami (optionnel, ex: @karim)"
                placeholderTextColor={Colors.textMuted}
                autoCapitalize="none"
              />

              <View style={styles.btnRow}>
                <Pressable
                  style={[styles.btnPrimary, busy && { opacity: 0.6 }]}
                  disabled={busy}
                  onPress={() => void handleCreateFriendDuel()}
                >
                  <Ionicons name="share-social" size={15} color={Colors.surface0} />
                  <Text style={styles.btnPrimaryTxt}>Défier & Partager</Text>
                </Pressable>
                <Pressable
                  style={[styles.btnSec, busy && { opacity: 0.6 }]}
                  disabled={busy}
                  onPress={() => void handleCreateAiDuel()}
                >
                  <Ionicons name="hardware-chip-outline" size={15} color={Colors.accent} />
                  <Text style={styles.btnSecTxt}>Vs Bot IA</Text>
                </Pressable>
              </View>
            </GlassCard>

            {myDuels.map((m) => (
              <GlassCard key={m.id} padding={14}>
                <View style={styles.row}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.matchTitle}>{m.scenarioTitle}</Text>
                    <Text style={styles.sub}>
                      {m.challengerName} vs {m.opponentName || 'En attente'} · {m.status}
                    </Text>
                    <Text style={styles.pnlLine}>
                      PnL : {formatCurrency(m.challengerPnl, true)} ({formatPercent(m.challengerRoi)})
                    </Text>
                  </View>
                  <View style={{ alignItems: 'center', gap: 6 }}>
                    <TraderMatrixBadge value={m.inviteToken.slice(0, 12)} size={66} />
                    <Pressable
                      onPress={() =>
                        void shareDuelInvitation({
                          scenarioTitle: m.scenarioTitle,
                          inviteToken: m.inviteToken,
                          challenger: m.challengerName,
                        })
                      }
                    >
                      <Text style={styles.shareLink}>Partager</Text>
                    </Pressable>
                    {m.status !== 'COMPLETED' ? (
                      <Pressable
                        onPress={() => void openPlayableDuel(m, selectedScenario || scenarios[0]?.id || 'covid_2020')}
                      >
                        <Text style={[styles.shareLink, { color: colors.bull }]}>Jouer ▶</Text>
                      </Pressable>
                    ) : null}
                  </View>
                </View>
              </GlassCard>
            ))}
          </>
        ) : tab === 'arena' ? (
          presets.map((p) => (
            <GlassCard key={p.id} accentBar padding={15}>
              <View style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.era}>{p.eraLabel} · {p.difficulty}</Text>
                  <Text style={styles.matchTitle}>{p.name}</Text>
                  <Text style={styles.sub}>{p.subtitle}</Text>
                </View>
                <View style={styles.vixPill}>
                  <Text style={styles.vixTxt}>VIX {p.vixPeak}</Text>
                </View>
              </View>
              <Text style={styles.lore}>{p.lore}</Text>
              <Text style={styles.ddTxt}>
                Drawdown historique : {p.historicalMaxDrawdown}% · Actifs : {p.assets.join(', ')}
              </Text>
            </GlassCard>
          ))
        ) : leaders.length === 0 ? (
          <GlassCard padding={20}>
            <Text style={styles.sub}>Aucun duel classé pour le moment. Lancez le 1ᵉʳ !</Text>
          </GlassCard>
        ) : (
          leaders.map((l) => (
            <GlassCard key={l.matchId} padding={13}>
              <View style={styles.row}>
                <View style={styles.rankBadge}>
                  <Text style={styles.rankNum}>#{l.rank}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.matchTitle}>
                    {l.winnerName} bat {l.loserName}
                  </Text>
                  <Text style={styles.sub}>{l.scenarioTitle}</Text>
                </View>
                <Text style={[styles.pnlLine, { color: Colors.bull }]}>
                  {formatPercent(l.winnerRoi)}
                </Text>
              </View>
            </GlassCard>
          ))
        )}
      </ScrollView>

      {/* Modale Duel 1v1 Jouable en Direct */}
      <Modal
        visible={!!activeMatch}
        animationType="slide"
        onRequestClose={() => setActiveMatch(null)}
      >
        <SafeAreaView style={[styles.root, { backgroundColor: colors.surface0 }]}>
          <SubScreenHeader
            title={`Duel · ${activeMatch?.match.scenarioTitle || ''}`}
            subtitle={`Bougie ${stepIdx + 1}/${activeMatch?.scenario.priceTrajectory?.length ?? 0}`}
            onBack={() => setActiveMatch(null)}
            showPrivacyEye={false}
          />
          <ScrollView contentContainerStyle={styles.scroll}>
            <GlassCard accentBar elevated padding={16}>
              <Text style={[styles.matchTitle, { fontSize: 24, color: colors.textPrimary }]}>
                {formatPrice(simPrice)}
              </Text>
              <Text
                style={[
                  styles.pnlLine,
                  { color: simPnl >= 0 ? colors.bull : colors.bear },
                ]}
              >
                Equity : {formatCurrency(simEq)} ({formatPercent(simRoi)})
              </Text>
              <View style={{ alignItems: 'center', marginVertical: 14 }}>
                <SparklineSvg
                  data={(activeMatch?.scenario.priceTrajectory || [])
                    .slice(0, stepIdx + 1)
                    .map((p) => p.close)}
                  width={290}
                  height={110}
                  positive={simPnl >= 0}
                />
              </View>
              <Text style={[styles.sub, { color: colors.textTertiary }]}>
                Cash : {formatCurrency(simCash)} · Position : {simUnits.toFixed(2)} · Trades : {simTrades}
              </Text>
              <View style={styles.btnRow}>
                <Pressable
                  style={[styles.btnPrimary, { backgroundColor: colors.bull }]}
                  onPress={() => {
                    const b = simCash * 0.5;
                    if (b < 10) return;
                    void hapticImpact('medium');
                    setSimUnits((u) => u + b / simPrice);
                    setSimCash((c) => c - b);
                    setSimTrades((t) => t + 1);
                  }}
                >
                  <Text style={[styles.btnPrimaryTxt, { color: '#FFFFFF' }]}>ACHETER 50%</Text>
                </Pressable>
                <Pressable
                  style={[styles.btnPrimary, { backgroundColor: colors.bear }]}
                  onPress={() => {
                    if (simUnits <= 0) return;
                    void hapticImpact('medium');
                    setSimCash((c) => c + simUnits * simPrice);
                    setSimUnits(0);
                    setSimTrades((t) => t + 1);
                  }}
                >
                  <Text style={[styles.btnPrimaryTxt, { color: '#FFFFFF' }]}>VENDRE TOUT</Text>
                </Pressable>
              </View>
              <Pressable
                style={[styles.btnPrimary, { marginTop: 12, backgroundColor: colors.accent }]}
                disabled={busy}
                onPress={() => void finishPlayableDuel()}
              >
                <Text style={styles.btnPrimaryTxt}>
                  {busy ? 'Soumission...' : 'Terminer & Valider mon Duel'}
                </Text>
              </Pressable>
            </GlassCard>
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
};

const createStyles = (Colors: ThemePalette) => StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.surface0 },
  tabs: {
    flexDirection: 'row',
    margin: 14,
    marginBottom: 4,
    backgroundColor: Colors.surface1,
    borderRadius: Radii.md,
    padding: 4,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
  },
  tabBtn: { flex: 1, paddingVertical: 8, borderRadius: Radii.sm, alignItems: 'center' },
  tabActive: { backgroundColor: Colors.accentSoft },
  tabTxt: { fontSize: 11.5, fontWeight: '800', color: Colors.textTertiary },
  scroll: { padding: 14, paddingBottom: 28, gap: 12 },
  cardTitle: { fontSize: 15, fontWeight: '800', color: Colors.textPrimary, marginBottom: 10 },
  scRow: { gap: 8, paddingBottom: 10 },
  scChip: {
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: Radii.md,
    backgroundColor: Colors.surface0,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
  },
  scActive: { backgroundColor: Colors.accentSoft, borderColor: Colors.accentBorder },
  scTxt: { fontSize: 12, fontWeight: '800', color: Colors.textPrimary },
  scDiff: { fontSize: 9.5, color: Colors.textMuted, marginTop: 2 },
  input: {
    height: 44,
    backgroundColor: Colors.surface0,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    borderRadius: Radii.md,
    paddingHorizontal: 12,
    color: Colors.textPrimary,
    fontSize: 13.5,
  },
  btnRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  btnPrimary: {
    flex: 1.2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 44,
    borderRadius: Radii.md,
    backgroundColor: Colors.accent,
  },
  btnPrimaryTxt: { fontSize: 12.5, fontWeight: '800', color: Colors.surface0 },
  btnSec: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 44,
    borderRadius: Radii.md,
    backgroundColor: Colors.accentSoft,
    borderWidth: 1,
    borderColor: Colors.accentBorder,
  },
  btnSecTxt: { fontSize: 12.5, fontWeight: '800', color: Colors.accent },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  matchTitle: { fontSize: 14.5, fontWeight: '800', color: Colors.textPrimary },
  sub: { fontSize: 11.5, color: Colors.textTertiary, marginTop: 2 },
  pnlLine: { fontSize: 12.5, fontWeight: '800', color: Colors.accent, marginTop: 5 },
  shareLink: { fontSize: 11, fontWeight: '800', color: Colors.accent },
  era: { fontSize: 10, fontWeight: '800', color: Colors.warn },
  vixPill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: Radii.sm,
    backgroundColor: Colors.bearSoft,
    borderWidth: 1,
    borderColor: Colors.bearBorder,
  },
  vixTxt: { fontSize: 11, fontWeight: '900', color: Colors.bear },
  lore: { fontSize: 12, color: Colors.textSecondary, marginTop: 8, lineHeight: 17 },
  ddTxt: { fontSize: 11, color: Colors.textMuted, marginTop: 8, fontWeight: '600' },
  rankBadge: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: Colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankNum: { fontSize: 13, fontWeight: '900', color: Colors.accent },
});
