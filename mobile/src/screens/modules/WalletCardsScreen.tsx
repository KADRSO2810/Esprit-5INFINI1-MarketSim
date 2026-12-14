import React, { useCallback, useState } from 'react';
import {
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
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { extractApiError } from '../../api/client';
import {
  applyStructurerToWallet,
  createWalletCard,
  deleteWalletCard,
  fundWalletCard,
  getWalletDeck,
  WalletAssetClass,
  WalletCardItem,
  WalletDeck,
  withdrawAllFromWalletCard,
} from '../../api/extendedEndpoints';
import { FadeSlideIn, ScalePressable, ShimmerSkeleton } from '../../components/AnimatedPrimitives';
import { GlassCard } from '../../components/GlassCard';
import { SubScreenHeader } from '../../components/SubScreenHeader';
import { useMobileFeatures } from '../../context/MobileFeaturesContext';
import { useTheme } from '../../context/ThemeContext';
import type { HubStackParamList } from '../../navigation/types';
import { hapticError, hapticImpact, hapticSuccess, hapticTap } from '../../services/haptics';
import { getCachedSync } from '../../services/apiCache';
import { Radii } from '../../theme/tokens';
import { formatCurrency } from '../../utils/format';

type Props = NativeStackScreenProps<HubStackParamList, 'WalletCards'>;

const CARD_GRADIENTS: Record<string, readonly [string, string]> = {
  EQUITY: ['#0D2144', '#1E40AF'],
  CRYPTO: ['#1E1042', '#6D28D9'],
  FOREX: ['#052E16', '#047857'],
  COMMODITY: ['#451A03', '#B45309'],
  BOND: ['#3B0764', '#9D174D'],
};

export const WalletCardsScreen: React.FC<Props> = ({ navigation }) => {
  const { colors } = useTheme();
  const { maskValue } = useMobileFeatures();
  const [deck, setDeck] = useState<WalletDeck | null>(() => getCachedSync<WalletDeck>('wallet:deck'));
  const [loading, setLoading] = useState(() => !getCachedSync<WalletDeck>('wallet:deck'));
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);

  const [fundTarget, setFundTarget] = useState<WalletCardItem | null>(null);
  const [fundDirection, setFundDirection] = useState<'FROM_LIQUIDITY' | 'TO_LIQUIDITY'>(
    'FROM_LIQUIDITY'
  );
  const [fundAmount, setFundAmount] = useState('5000');

  const loadDeck = useCallback(async (isRefresh = false) => {
    const cached = getCachedSync<WalletDeck>('wallet:deck');
    if (isRefresh) setRefreshing(true);
    else if (!cached) setLoading(true);
    try {
      const data = await getWalletDeck(isRefresh);
      setDeck(data);
    } catch (err) {
      if (!cached) Alert.alert('Portefeuille', extractApiError(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadDeck(false);
    }, [loadDeck])
  );

  const handleCreateCard = async (assetClass: WalletAssetClass) => {
    setBusy(true);
    try {
      const updated = await createWalletCard(assetClass);
      setDeck(updated);
      await hapticSuccess();
    } catch (err) {
      await hapticError();
      Alert.alert('Création carte', extractApiError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitFund = async () => {
    if (!fundTarget) return;
    const amt = parseFloat(fundAmount.replace(',', '.'));
    if (!amt || amt <= 0) return;
    setBusy(true);
    try {
      const updated = await fundWalletCard(fundTarget.id, amt, fundDirection);
      setDeck(updated);
      setFundTarget(null);
      await hapticSuccess();
    } catch (err) {
      await hapticError();
      Alert.alert('Transfert refusé', extractApiError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleWithdrawAll = async (card: WalletCardItem) => {
    setBusy(true);
    try {
      const updated = await withdrawAllFromWalletCard(card.id);
      setDeck(updated);
      await hapticSuccess();
    } catch (err) {
      await hapticError();
      Alert.alert('Retrait', extractApiError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteCard = (card: WalletCardItem) => {
    Alert.alert(
      `Supprimer ${card.cardLabel} ?`,
      'Le cash alloué sera automatiquement restitué à votre carte de liquidité libre.',
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Supprimer',
          style: 'destructive',
          onPress: async () => {
            setBusy(true);
            try {
              const updated = await deleteWalletCard(card.id);
              setDeck(updated);
              await hapticSuccess();
            } catch (err) {
              await hapticError();
              Alert.alert('Suppression', extractApiError(err));
            } finally {
              setBusy(false);
            }
          },
        },
      ]
    );
  };

  const handleSyncStructurer = async () => {
    await hapticImpact('medium');
    setBusy(true);
    try {
      const updated = await applyStructurerToWallet();
      setDeck(updated);
      await hapticSuccess();
      Alert.alert('Synchronisé ✓', 'Vos cartes ont été alignées avec le Structurer HDSF.');
    } catch (err) {
      await hapticError();
      Alert.alert('Structurer HDSF', extractApiError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.surface0 }]} edges={['top']}>
      <SubScreenHeader
        title="Cartes Multi-Actifs"
        subtitle="Allocation physique & Structurer HDSF"
        onBack={() => navigation.goBack()}
      />

      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void loadDeck(true)}
            tintColor={colors.accent}
          />
        }
      >
        {loading && !deck ? (
          <View style={{ gap: 12 }}>
            <ShimmerSkeleton height={110} />
            <ShimmerSkeleton height={175} />
            <ShimmerSkeleton height={175} />
          </View>
        ) : deck ? (
          <>
            <FadeSlideIn>
              <GlassCard accentBar elevated padding={15}>
                <View style={styles.kpiRow}>
                  <View style={styles.kpiCol}>
                    <Text style={[styles.kpiLbl, { color: colors.textTertiary }]}>
                      Liquidité libre
                    </Text>
                    <Text style={[styles.kpiVal, { color: colors.textPrimary }]}>
                      {maskValue(formatCurrency(deck.freeLiquidityCash))}
                    </Text>
                  </View>
                  <View style={styles.kpiCol}>
                    <Text style={[styles.kpiLbl, { color: colors.textTertiary }]}>
                      Alloué sur cartes
                    </Text>
                    <Text style={[styles.kpiVal, { color: colors.accent }]}>
                      {maskValue(formatCurrency(deck.allocatedCardsTotal))}
                    </Text>
                  </View>
                </View>

                <View style={styles.topBtns}>
                  <ScalePressable
                    style={[
                      styles.syncBtn,
                      { backgroundColor: colors.accent, flex: 1.3 },
                      busy && { opacity: 0.6 },
                    ]}
                    disabled={busy}
                    onPress={() => void handleSyncStructurer()}
                  >
                    <Ionicons name="sparkles" size={15} color="#060A13" />
                    <Text style={styles.syncText}>Auto-répartir HDSF</Text>
                  </ScalePressable>
                  <ScalePressable
                    haptic
                    style={[
                      styles.syncSecBtn,
                      {
                        backgroundColor: colors.accentSoft,
                        borderColor: colors.accentBorder,
                      },
                    ]}
                    onPress={() => navigation.navigate('Structurer')}
                  >
                    <Ionicons name="options-outline" size={15} color={colors.accent} />
                    <Text style={[styles.syncSecTxt, { color: colors.accent }]}>Paramétrer</Text>
                  </ScalePressable>
                </View>
              </GlassCard>
            </FadeSlideIn>

            {deck.cards.map((card, idx) => {
              const grad = CARD_GRADIENTS[card.assetClass] || CARD_GRADIENTS.EQUITY;
              const pctRatio = Math.min(100, Math.round((card.exposurePct / (card.riskMaxPct || 100)) * 100));

              return (
                <FadeSlideIn key={card.id} delay={60 + idx * 50}>
                  <LinearGradient
                    colors={[grad[0], grad[1]]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.bankCard}
                  >
                    <View style={styles.cardTop}>
                      <View>
                        <Text style={styles.cardClass}>{card.assetClassLabel}</Text>
                        <Text style={styles.cardLabel}>{card.cardLabel}</Text>
                      </View>
                      <View style={{ alignItems: 'flex-end', gap: 4 }}>
                        <Text style={styles.cardLast4}>•••• {card.last4}</Text>
                        <Pressable onPress={() => handleDeleteCard(card)} hitSlop={8}>
                          <Ionicons name="trash-outline" size={15} color="rgba(255,255,255,0.65)" />
                        </Pressable>
                      </View>
                    </View>

                    <View style={styles.cardMid}>
                      <View>
                        <Text style={styles.cardSub}>Cash alloué</Text>
                        <Text style={styles.cardAmount}>
                          {maskValue(formatCurrency(card.allocatedCash))}
                        </Text>
                      </View>
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text style={styles.cardSub}>Investi · Expo</Text>
                        <Text style={styles.cardInvested}>
                          {maskValue(formatCurrency(card.investedValue))} ({card.exposurePct.toFixed(1)}%)
                        </Text>
                      </View>
                    </View>

                    {/* Jauge d'exposition vs limite risque */}
                    <View style={styles.gaugeBg}>
                      <View style={[styles.gaugeFill, { width: `${pctRatio}%` }]} />
                    </View>

                    <View style={styles.cardActions}>
                      <ScalePressable
                        style={styles.cardActionBtn}
                        onPress={() => {
                          void hapticTap();
                          setFundDirection('FROM_LIQUIDITY');
                          setFundTarget(card);
                        }}
                      >
                        <Ionicons name="add-circle-outline" size={14} color="#FFFFFF" />
                        <Text style={styles.cardActionTxt}>Alimenter</Text>
                      </ScalePressable>
                      <ScalePressable
                        style={styles.cardActionBtn}
                        onPress={() => {
                          void hapticTap();
                          setFundDirection('TO_LIQUIDITY');
                          setFundTarget(card);
                        }}
                      >
                        <Ionicons name="arrow-up-circle-outline" size={14} color="#FFFFFF" />
                        <Text style={styles.cardActionTxt}>Retirer</Text>
                      </ScalePressable>
                      <ScalePressable
                        style={styles.cardActionBtn}
                        disabled={busy || card.allocatedCash <= 0}
                        onPress={() => void handleWithdrawAll(card)}
                      >
                        <Ionicons name="return-down-back-outline" size={14} color="#FFFFFF" />
                        <Text style={styles.cardActionTxt}>100%</Text>
                      </ScalePressable>
                    </View>
                  </LinearGradient>
                </FadeSlideIn>
              );
            })}

            {deck.availableAssetClasses.length > 0 ? (
              <GlassCard padding={14}>
                <Text style={[styles.addTitle, { color: colors.textPrimary }]}>
                  Créer une nouvelle carte d’allocation
                </Text>
                <View style={styles.addGrid}>
                  {deck.availableAssetClasses.map((ac) => (
                    <ScalePressable
                      key={ac}
                      haptic
                      style={[
                        styles.addChip,
                        {
                          backgroundColor: colors.accentSoft,
                          borderColor: colors.accentBorder,
                        },
                      ]}
                      disabled={busy}
                      onPress={() => void handleCreateCard(ac)}
                    >
                      <Ionicons name="card-outline" size={15} color={colors.accent} />
                      <Text style={[styles.addChipTxt, { color: colors.accent }]}>+ {ac}</Text>
                    </ScalePressable>
                  ))}
                </View>
              </GlassCard>
            ) : null}
          </>
        ) : null}
      </ScrollView>

      <Modal
        visible={!!fundTarget}
        transparent
        animationType="fade"
        onRequestClose={() => setFundTarget(null)}
      >
        <View style={styles.overlay}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: colors.surface1, borderColor: colors.accentBorder },
            ]}
          >
            <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>
              {fundDirection === 'FROM_LIQUIDITY' ? 'Alimenter' : 'Retirer de'} ·{' '}
              {fundTarget?.cardLabel}
            </Text>
            <TextInput
              style={[
                styles.modalInput,
                {
                  backgroundColor: colors.inputBg,
                  borderColor: colors.borderStrong,
                  color: colors.textPrimary,
                },
              ]}
              value={fundAmount}
              onChangeText={setFundAmount}
              keyboardType="decimal-pad"
              placeholder="Montant ($)"
              placeholderTextColor={colors.textMuted}
            />
            <View style={styles.modalBtns}>
              <Pressable
                style={[styles.cancelBtn, { backgroundColor: colors.surface3 }]}
                onPress={() => setFundTarget(null)}
              >
                <Text style={[styles.cancelTxt, { color: colors.textSecondary }]}>Annuler</Text>
              </Pressable>
              <Pressable
                style={[styles.okBtn, { backgroundColor: colors.accent }]}
                disabled={busy}
                onPress={() => void handleSubmitFund()}
              >
                <Text style={styles.okTxt}>Confirmer</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { padding: 14, paddingBottom: 28, gap: 12 },
  kpiRow: { flexDirection: 'row', gap: 12 },
  kpiCol: { flex: 1 },
  kpiLbl: { fontSize: 11 },
  kpiVal: { fontSize: 18, fontWeight: '900', marginTop: 2 },
  topBtns: { flexDirection: 'row', gap: 8, marginTop: 14 },
  syncBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: Radii.md,
  },
  syncText: { fontSize: 12.5, fontWeight: '800', color: '#060A13' },
  syncSecBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: Radii.md,
    borderWidth: 1,
  },
  syncSecTxt: { fontSize: 12.5, fontWeight: '800' },
  bankCard: {
    borderRadius: Radii.xl,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
    gap: 13,
  },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  cardClass: { fontSize: 10.5, fontWeight: '800', color: 'rgba(255,255,255,0.75)', letterSpacing: 1 },
  cardLabel: { fontSize: 17, fontWeight: '900', color: '#FFFFFF', marginTop: 2 },
  cardLast4: { fontSize: 13, fontWeight: '800', color: 'rgba(255,255,255,0.88)' },
  cardMid: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  cardSub: { fontSize: 10.5, color: 'rgba(255,255,255,0.72)' },
  cardAmount: { fontSize: 22, fontWeight: '900', color: '#FFFFFF', marginTop: 2 },
  cardInvested: { fontSize: 13, fontWeight: '800', color: '#E0F2FE', marginTop: 2 },
  gaugeBg: {
    height: 5,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.18)',
    overflow: 'hidden',
  },
  gaugeFill: { height: '100%', backgroundColor: '#38BDF8', borderRadius: 3 },
  cardActions: { flexDirection: 'row', gap: 8 },
  cardActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 9,
    borderRadius: Radii.sm,
    backgroundColor: 'rgba(6,10,19,0.42)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  cardActionTxt: { fontSize: 11.5, fontWeight: '800', color: '#FFFFFF' },
  addTitle: { fontSize: 13, fontWeight: '800', marginBottom: 10 },
  addGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  addChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  addChipTxt: { fontSize: 12, fontWeight: '800' },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'center', padding: 20 },
  modalCard: { borderRadius: Radii.xl, borderWidth: 1, padding: 18, gap: 12 },
  modalTitle: { fontSize: 15.5, fontWeight: '800' },
  modalInput: {
    borderWidth: 1,
    borderRadius: Radii.md,
    height: 46,
    paddingHorizontal: 12,
    fontSize: 15,
    fontWeight: '700',
  },
  modalBtns: { flexDirection: 'row', gap: 10 },
  cancelBtn: { flex: 1, height: 44, borderRadius: Radii.md, alignItems: 'center', justifyContent: 'center' },
  cancelTxt: { fontSize: 13, fontWeight: '700' },
  okBtn: { flex: 1, height: 44, borderRadius: Radii.md, alignItems: 'center', justifyContent: 'center' },
  okTxt: { fontSize: 13, fontWeight: '800', color: '#060A13' },
});
