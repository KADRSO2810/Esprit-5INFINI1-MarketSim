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
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { extractApiError } from '../api/client';
import {
  cancelPendingOrder,
  getPendingOrders,
  getPositions,
  getRiskMetrics,
  getTrades,
  removeSlTp,
  updateSlTp,
} from '../api/endpoints';
import { AmbientBackground } from '../components/AmbientBackground';
import { BrandLoader } from '../components/BrandLoader';
import { GlassCard } from '../components/GlassCard';
import { ServerStatusBanner } from '../components/ServerStatusBanner';
import { SubScreenHeader } from '../components/SubScreenHeader';
import { sharePortfolioCard } from '../components/TraderMatrixBadge';
import { useAuth } from '../context/AuthContext';
import { useMarket } from '../context/MarketContext';
import { useMobileFeatures } from '../context/MobileFeaturesContext';
import { useTheme } from '../context/ThemeContext';
import type { HubStackParamList } from '../navigation/types';
import {
  hapticError,
  hapticSuccess,
  hapticTap,
} from '../services/haptics';
import { getCachedSync } from '../services/apiCache';
import { Gradients, Radii, type ThemePalette } from '../theme/tokens';
import type {
  LimitOrder,
  PositionItem,
  RiskMetrics,
  TradeItem,
} from '../types/models';
import {
  formatCurrency,
  formatDisplaySymbol,
  formatPercent,
  formatPrice,
  formatQuantity,
  formatShortDateTime,
} from '../utils/format';

type Props = NativeStackScreenProps<HubStackParamList, 'PortfolioDetail'>;
type SubTab = 'positions' | 'pending' | 'history';

export const PortfolioScreen: React.FC<Props> = ({ navigation }) => {
  const { user, serverWaking } = useAuth();
  const { colors, heroGradient } = useTheme();
  const Colors = colors;
  const styles = useMemo(() => createStyles(Colors), [Colors]);
  const { summary, refreshMarketAndPortfolio, setTradePreset, quotes } = useMarket();
  const { privacyMode, togglePrivacyMode, maskValue } = useMobileFeatures();

  const [tab, setTab] = useState<SubTab>('positions');
  const [positions, setPositions] = useState<PositionItem[]>(
    () => getCachedSync<PositionItem[]>('positions:0') ?? []
  );
  const [pendingOrders, setPendingOrders] = useState<LimitOrder[]>(
    () => getCachedSync<LimitOrder[]>('pending:0') ?? []
  );
  const [trades, setTrades] = useState<TradeItem[]>(
    () => getCachedSync<TradeItem[]>('trades:0:40') ?? []
  );
  const [risk, setRisk] = useState<RiskMetrics | null>(
    () => getCachedSync<RiskMetrics>('risk:metrics')
  );
  const [loading, setLoading] = useState(() => !getCachedSync<PositionItem[]>('positions:0'));
  const [refreshing, setRefreshing] = useState(false);

  // Modale SL/TP rapide sur position
  const [editingPos, setEditingPos] = useState<PositionItem | null>(null);
  const [slInput, setSlInput] = useState('');
  const [tpInput, setTpInput] = useState('');
  const [savingSlTp, setSavingSlTp] = useState(false);

  const loadPortfolioDetails = useCallback(
    async (isRefresh = false, activeTab: SubTab = tab) => {
      const hasCached = Boolean(getCachedSync<PositionItem[]>('positions:0'));
      if (isRefresh) setRefreshing(true);
      else if (!hasCached) setLoading(true);

      try {
        // Ne lance refreshMarketAndPortfolio que sur pull-to-refresh (sinon déjà actif via MarketContext)
        if (isRefresh) {
          void refreshMarketAndPortfolio();
        }
        // Priorité immédiate : positions + onglet actif seulement (pas 7 appels simultanés)
        if (activeTab === 'positions') {
          const [pos, rsk] = await Promise.all([
            getPositions(0, isRefresh).catch(() => [] as PositionItem[]),
            getRiskMetrics(isRefresh).catch(() => null),
          ]);
          setPositions(pos);
          if (rsk) setRisk(rsk);
        } else if (activeTab === 'pending') {
          const pend = await getPendingOrders(0, isRefresh).catch(() => [] as LimitOrder[]);
          setPendingOrders(pend);
        } else {
          const tr = await getTrades(40, 0, isRefresh).catch(() => [] as TradeItem[]);
          setTrades(tr);
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [refreshMarketAndPortfolio, tab]
  );

  useFocusEffect(
    useCallback(() => {
      void loadPortfolioDetails(false, tab);
    }, [loadPortfolioDetails, tab])
  );

  const handleCancelOrder = (order: LimitOrder) => {
    Alert.alert(
      'Annuler l’ordre limite ?',
      `${order.side === 'BUY' ? 'Achat' : 'Vente'} ${formatQuantity(order.quantity)} ${formatDisplaySymbol(order.symbol)} @ ${formatPrice(order.limitPrice)}`,
      [
        { text: 'Non', style: 'cancel' },
        {
          text: 'Annuler l’ordre',
          style: 'destructive',
          onPress: async () => {
            try {
              await cancelPendingOrder(order.id);
              await hapticSuccess();
              await loadPortfolioDetails(true);
            } catch (err) {
              await hapticError();
              Alert.alert('Erreur', extractApiError(err));
            }
          },
        },
      ]
    );
  };

  const openSlTpModal = (pos: PositionItem) => {
    void hapticTap();
    setEditingPos(pos);
    setSlInput(pos.stopLoss ? String(pos.stopLoss) : '');
    setTpInput(pos.takeProfit ? String(pos.takeProfit) : '');
  };

  const saveSlTpChanges = async () => {
    if (!editingPos) return;
    setSavingSlTp(true);
    try {
      const sl = parseFloat(slInput.replace(',', '.')) || null;
      const tp = parseFloat(tpInput.replace(',', '.')) || null;
      if (!sl && !tp) {
        await removeSlTp(editingPos.symbol, 0);
      } else {
        await updateSlTp(editingPos.symbol, sl, tp, 0);
      }
      await hapticSuccess();
      setEditingPos(null);
      await loadPortfolioDetails(true);
    } catch (err) {
      await hapticError();
      Alert.alert('SL/TP refusé', extractApiError(err));
    } finally {
      setSavingSlTp(false);
    }
  };

  const unrealizedPos = (summary?.unrealizedPnl ?? 0) >= 0;
  const realizedPos = (summary?.realizedPnl ?? 0) >= 0;

  return (
    <View style={[styles.root, { backgroundColor: colors.surface0 }]}>
      <AmbientBackground />
      <SafeAreaView style={styles.flex} edges={['top']}>
        <SubScreenHeader
          title="Mon Portefeuille"
          subtitle="Positions, ordres & performance"
          onBack={() => navigation.goBack()}
          rightAction={
            <Pressable
              style={[styles.iconPill, { backgroundColor: colors.surface1, borderColor: colors.borderSubtle }]}
              onPress={() => {
                void hapticTap();
                void sharePortfolioCard({
                  pseudo: user?.pseudo || 'trader',
                  equity: formatCurrency(summary?.equity ?? 100000),
                  pnl: formatCurrency(summary?.unrealizedPnl ?? 0, true),
                  positionsCount: positions.length,
                });
              }}
              hitSlop={8}
            >
              <Ionicons name="share-social-outline" size={17} color={colors.accent} />
            </Pressable>
          }
        />
        <ServerStatusBanner serverWaking={serverWaking} />

        <ScrollView
          contentContainerStyle={styles.scroll}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void loadPortfolioDetails(true)}
              tintColor={Colors.accent}
              colors={[Colors.accent]}
            />
          }
        >

          {/* Hero Equity Card */}
          <LinearGradient colors={[...heroGradient]} style={styles.heroCard}>
            <View style={styles.heroTop}>
              <Text style={styles.heroLabel}>VALEUR TOTALE (EQUITY)</Text>
              <View style={styles.posCountPill}>
                <Text style={styles.posCountText}>
                  {positions.length} position{positions.length > 1 ? 's' : ''}
                </Text>
              </View>
            </View>
            <Text style={styles.heroEquity}>
              {maskValue(formatCurrency(summary?.equity ?? 100000))}
            </Text>

            <View style={styles.kpiGrid}>
              <View style={styles.kpiItem}>
                <Text style={styles.kpiLabel}>Liquidités (Cash)</Text>
                <Text style={styles.kpiValue}>
                  {maskValue(formatCurrency(summary?.cash ?? 0))}
                </Text>
              </View>
              <View style={styles.kpiItem}>
                <Text style={styles.kpiLabel}>PnL Latent</Text>
                <Text
                  style={[
                    styles.kpiValue,
                    { color: unrealizedPos ? '#4ADE80' : '#F87171' },
                  ]}
                >
                  {maskValue(formatCurrency(summary?.unrealizedPnl ?? 0, true))}
                </Text>
              </View>
              <View style={styles.kpiItem}>
                <Text style={styles.kpiLabel}>PnL Réalisé</Text>
                <Text
                  style={[
                    styles.kpiValue,
                    { color: realizedPos ? '#4ADE80' : '#F87171' },
                  ]}
                >
                  {maskValue(formatCurrency(summary?.realizedPnl ?? 0, true))}
                </Text>
              </View>
            </View>

            {risk ? (
              <View style={styles.riskStrip}>
                <View style={styles.riskChip}>
                  <Ionicons name="shield-half" size={13} color={Colors.accent} />
                  <Text style={styles.riskChipText}>
                    VaR 95% : {risk.var95 !== null ? formatCurrency(risk.var95) : 'N/A'}
                  </Text>
                </View>
                <View style={styles.riskChip}>
                  <Ionicons name="trending-down" size={13} color={Colors.warn} />
                  <Text style={styles.riskChipText}>
                    Max DD :{' '}
                    {risk.maxDrawdown !== null
                      ? `${(risk.maxDrawdown * 100).toFixed(2)}%`
                      : '0.00%'}
                  </Text>
                </View>
              </View>
            ) : null}
          </LinearGradient>

          {/* Onglets Positions / En attente / Historique */}
          <View
            style={[
              styles.segmentRow,
              { backgroundColor: colors.surface1, borderColor: colors.borderSubtle },
            ]}
          >
            {(
              [
                { key: 'positions', label: `Positions (${positions.length})` },
                { key: 'pending', label: `Limites (${pendingOrders.length})` },
                { key: 'history', label: `Trades (${trades.length})` },
              ] as const
            ).map((item) => {
              const active = tab === item.key;
              return (
                <Pressable
                  key={item.key}
                  style={[styles.segBtn, active && styles.segBtnActive]}
                  onPress={() => {
                    void hapticTap();
                    setTab(item.key);
                  }}
                >
                  <Text style={[styles.segText, active && styles.segTextActive]}>
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {loading ? (
            <View style={styles.loadingBox}>
              <BrandLoader label="Chargement de votre portefeuille..." />
            </View>
          ) : tab === 'positions' ? (
            positions.length === 0 ? (
              <GlassCard padding={22}>
                <View style={styles.emptyBox}>
                  <Ionicons name="briefcase-outline" size={32} color={Colors.textMuted} />
                  <Text style={styles.emptyTitle}>Aucune position ouverte</Text>
                  <Text style={styles.emptySub}>
                    Passez votre premier ordre dans l’onglet Marchés ou Trader.
                  </Text>
                </View>
              </GlassCard>
            ) : (
              positions.map((pos) => {
                const liveP = quotes[pos.symbol]?.price ?? pos.lastPrice;
                const pnl = (liveP - pos.avgPrice) * pos.quantity;
                const pnlPct =
                  pos.avgPrice > 0 ? ((liveP - pos.avgPrice) / pos.avgPrice) * 100 : 0;
                const isUp = pnl >= 0;

                return (
                  <GlassCard key={pos.symbol} padding={14}>
                    <View style={styles.posHead}>
                      <View>
                        <Text style={[styles.posSym, { color: colors.textPrimary }]}>
                          {formatDisplaySymbol(pos.symbol)}
                        </Text>
                        <Text style={[styles.posSub, { color: colors.textTertiary }]}>
                          {formatQuantity(pos.quantity)} unités · PRU {formatPrice(pos.avgPrice)}
                        </Text>
                      </View>
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text style={[styles.posVal, { color: colors.textPrimary }]}>
                          {maskValue(formatCurrency(liveP * pos.quantity))}
                        </Text>
                        <Text
                          style={[
                            styles.posPnl,
                            { color: isUp ? Colors.bull : Colors.bear },
                          ]}
                        >
                          {formatCurrency(pnl, true)} ({formatPercent(pnlPct)})
                        </Text>
                      </View>
                    </View>

                    {pos.stopLoss || pos.takeProfit ? (
                      <View style={styles.slTpBadges}>
                        {pos.stopLoss ? (
                          <View style={[styles.miniTag, { borderColor: Colors.bearBorder }]}>
                            <Text style={[styles.miniTagText, { color: Colors.bear }]}>
                              SL {formatPrice(pos.stopLoss)}
                            </Text>
                          </View>
                        ) : null}
                        {pos.takeProfit ? (
                          <View style={[styles.miniTag, { borderColor: Colors.bullBorder }]}>
                            <Text style={[styles.miniTagText, { color: Colors.bull }]}>
                              TP {formatPrice(pos.takeProfit)}
                            </Text>
                          </View>
                        ) : null}
                      </View>
                    ) : null}

                    <View style={styles.posActions}>
                      <Pressable
                        style={styles.posBtnSecondary}
                        onPress={() => openSlTpModal(pos)}
                      >
                        <Ionicons name="shield-outline" size={14} color={Colors.accent} />
                        <Text style={styles.posBtnSecText}>SL / TP</Text>
                      </Pressable>
                      <Pressable
                        style={styles.posBtnSell}
                        onPress={() => {
                          void hapticTap();
                          setTradePreset({ symbol: pos.symbol, side: 'SELL' });
                          navigation.getParent()?.navigate('Trade', { symbol: pos.symbol });
                        }}
                      >
                        <Text style={styles.posBtnSellText}>Vendre / Trader</Text>
                      </Pressable>
                    </View>
                  </GlassCard>
                );
              })
            )
          ) : tab === 'pending' ? (
            pendingOrders.length === 0 ? (
              <GlassCard padding={22}>
                <View style={styles.emptyBox}>
                  <Ionicons name="time-outline" size={32} color={Colors.textMuted} />
                  <Text style={styles.emptyTitle}>Aucun ordre limite en attente</Text>
                </View>
              </GlassCard>
            ) : (
              pendingOrders.map((ord) => (
                <GlassCard key={ord.id} padding={14}>
                  <View style={styles.posHead}>
                    <View>
                      <Text style={styles.posSym}>
                        {ord.side === 'BUY' ? 'ACHAT' : 'VENTE'} · {formatDisplaySymbol(ord.symbol)}
                      </Text>
                      <Text style={styles.posSub}>
                        Qté {formatQuantity(ord.quantity)} @ {formatPrice(ord.limitPrice)}
                      </Text>
                    </View>
                    <Pressable
                      style={styles.cancelBtn}
                      onPress={() => handleCancelOrder(ord)}
                    >
                      <Text style={styles.cancelBtnText}>Annuler</Text>
                    </Pressable>
                  </View>
                </GlassCard>
              ))
            )
          ) : trades.length === 0 ? (
            <GlassCard padding={22}>
              <View style={styles.emptyBox}>
                <Ionicons name="receipt-outline" size={32} color={Colors.textMuted} />
                <Text style={styles.emptyTitle}>Aucun trade dans l’historique</Text>
              </View>
            </GlassCard>
          ) : (
            trades.map((tr) => {
              const isBuy = tr.side === 'BUY';
              return (
                <GlassCard key={tr.id} padding={13}>
                  <View style={styles.posHead}>
                    <View>
                      <View style={styles.tradeTitleRow}>
                        <View
                          style={[
                            styles.sidePill,
                            { backgroundColor: isBuy ? Colors.bullSoft : Colors.bearSoft },
                          ]}
                        >
                          <Text
                            style={[
                              styles.sidePillText,
                              { color: isBuy ? Colors.bull : Colors.bear },
                            ]}
                          >
                            {isBuy ? 'ACHAT' : 'VENTE'}
                          </Text>
                        </View>
                        <Text style={styles.posSym}>{formatDisplaySymbol(tr.symbol)}</Text>
                      </View>
                      <Text style={styles.posSub}>
                        {formatQuantity(tr.quantity)} @ {formatPrice(tr.price)} ·{' '}
                        {formatShortDateTime(tr.ts)}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      {tr.realizedPnl !== null ? (
                        <Text
                          style={[
                            styles.posPnl,
                            { color: tr.realizedPnl >= 0 ? Colors.bull : Colors.bear },
                          ]}
                        >
                          {formatCurrency(tr.realizedPnl, true)}
                        </Text>
                      ) : (
                        <Text style={styles.posVal}>
                          {formatCurrency(tr.quantity * tr.price)}
                        </Text>
                      )}
                      <Text style={styles.feeText}>Frais {formatCurrency(tr.fee)}</Text>
                    </View>
                  </View>
                </GlassCard>
              );
            })
          )}
        </ScrollView>

        {/* Modale Modification SL / TP */}
        <Modal
          visible={!!editingPos}
          animationType="fade"
          transparent
          onRequestClose={() => setEditingPos(null)}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>
                Protection SL / TP · {editingPos ? formatDisplaySymbol(editingPos.symbol) : ''}
              </Text>
              <Text style={styles.modalSub}>
                Laissez vide pour retirer une protection.
              </Text>

              <Text style={[styles.inputLabel, { color: Colors.bear }]}>Stop-Loss ($)</Text>
              <TextInput
                style={styles.modalInput}
                value={slInput}
                onChangeText={setSlInput}
                keyboardType="decimal-pad"
                placeholder="ex: 90000"
                placeholderTextColor={Colors.textMuted}
              />

              <Text style={[styles.inputLabel, { color: Colors.bull, marginTop: 12 }]}>
                Take-Profit ($)
              </Text>
              <TextInput
                style={styles.modalInput}
                value={tpInput}
                onChangeText={setTpInput}
                keyboardType="decimal-pad"
                placeholder="ex: 105000"
                placeholderTextColor={Colors.textMuted}
              />

              <View style={styles.modalBtnRow}>
                <Pressable
                  style={styles.modalCancel}
                  onPress={() => setEditingPos(null)}
                >
                  <Text style={styles.modalCancelText}>Annuler</Text>
                </Pressable>
                <Pressable
                  style={styles.modalSave}
                  disabled={savingSlTp}
                  onPress={() => void saveSlTpChanges()}
                >
                  {savingSlTp ? (
                    <ActivityIndicator color={Colors.surface0} />
                  ) : (
                    <Text style={styles.modalSaveText}>Enregistrer</Text>
                  )}
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>
      </SafeAreaView>
    </View>
  );
};

const createStyles = (Colors: ThemePalette) => StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  scroll: { padding: 14, paddingBottom: 28, gap: 12 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  headerActions: { flexDirection: 'row', gap: 8 },
  iconPill: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: Colors.surface1,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  screenTitle: {
    fontSize: 22,
    fontWeight: '900',
    color: Colors.textPrimary,
    letterSpacing: -0.4,
  },
  heroCard: {
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: Colors.accentBorder,
    padding: 18,
  },
  heroTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  heroLabel: { fontSize: 10.5, fontWeight: '800', color: '#7DD3FC', letterSpacing: 0.7 },
  posCountPill: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: Radii.pill,
    backgroundColor: 'rgba(6,10,19,0.52)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
  },
  posCountText: { fontSize: 10.5, fontWeight: '700', color: '#E2E8F0' },
  heroEquity: {
    fontSize: 32,
    fontWeight: '900',
    color: '#FFFFFF',
    marginTop: 6,
    fontVariant: ['tabular-nums'],
  },
  kpiGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.16)',
    gap: 8,
  },
  kpiItem: { flex: 1 },
  kpiLabel: { fontSize: 10.5, color: '#CBD5E1' },
  kpiValue: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#FFFFFF',
    marginTop: 3,
    fontVariant: ['tabular-nums'],
  },
  riskStrip: { flexDirection: 'row', gap: 8, marginTop: 14 },
  riskChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(6,10,19,0.55)',
    borderRadius: Radii.sm,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
  },
  riskChipText: { fontSize: 11, fontWeight: '700', color: '#E2E8F0' },
  segmentRow: {
    flexDirection: 'row',
    backgroundColor: Colors.surface1,
    borderRadius: Radii.md,
    padding: 4,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
  },
  segBtn: { flex: 1, paddingVertical: 9, borderRadius: Radii.sm, alignItems: 'center' },
  segBtnActive: { backgroundColor: Colors.accentSoft },
  segText: { fontSize: 12, fontWeight: '700', color: Colors.textTertiary },
  segTextActive: { color: Colors.accent },
  loadingBox: { paddingVertical: 36, alignItems: 'center' },
  emptyBox: { alignItems: 'center', gap: 6 },
  emptyTitle: { fontSize: 14.5, fontWeight: '700', color: Colors.textSecondary },
  emptySub: { fontSize: 12, color: Colors.textMuted, textAlign: 'center' },
  posHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  posSym: { fontSize: 15, fontWeight: '800', color: Colors.textPrimary },
  posSub: { fontSize: 11.5, color: Colors.textTertiary, marginTop: 2 },
  posVal: {
    fontSize: 14.5,
    fontWeight: '800',
    color: Colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  posPnl: { fontSize: 12, fontWeight: '800', marginTop: 2, fontVariant: ['tabular-nums'] },
  slTpBadges: { flexDirection: 'row', gap: 8, marginTop: 10 },
  miniTag: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    backgroundColor: Colors.surface0,
  },
  miniTagText: { fontSize: 10.5, fontWeight: '700' },
  posActions: { flexDirection: 'row', gap: 8, marginTop: 12 },
  posBtnSecondary: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: Radii.sm,
    backgroundColor: Colors.accentSoft,
    borderWidth: 1,
    borderColor: Colors.accentBorder,
  },
  posBtnSecText: { fontSize: 12, fontWeight: '800', color: Colors.accent },
  posBtnSell: {
    flex: 1.4,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 9,
    borderRadius: Radii.sm,
    backgroundColor: Colors.surface3,
  },
  posBtnSellText: { fontSize: 12, fontWeight: '800', color: Colors.textPrimary },
  cancelBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: Radii.sm,
    backgroundColor: Colors.bearSoft,
    borderWidth: 1,
    borderColor: Colors.bearBorder,
  },
  cancelBtnText: { fontSize: 12, fontWeight: '800', color: Colors.bear },
  tradeTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  sidePill: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 5 },
  sidePillText: { fontSize: 9.5, fontWeight: '900' },
  feeText: { fontSize: 10.5, color: Colors.textMuted, marginTop: 2 },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: Colors.surface1,
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: Colors.accentBorder,
    padding: 18,
  },
  modalTitle: { fontSize: 16, fontWeight: '800', color: Colors.textPrimary },
  modalSub: { fontSize: 12, color: Colors.textTertiary, marginTop: 3, marginBottom: 14 },
  inputLabel: { fontSize: 11, fontWeight: '800', textTransform: 'uppercase', marginBottom: 5 },
  modalInput: {
    backgroundColor: Colors.surface0,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    borderRadius: Radii.md,
    height: 46,
    paddingHorizontal: 12,
    color: Colors.textPrimary,
    fontSize: 15,
    fontWeight: '700',
  },
  modalBtnRow: { flexDirection: 'row', gap: 10, marginTop: 18 },
  modalCancel: {
    flex: 1,
    height: 46,
    borderRadius: Radii.md,
    backgroundColor: Colors.surface3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelText: { fontSize: 13.5, fontWeight: '700', color: Colors.textSecondary },
  modalSave: {
    flex: 1,
    height: 46,
    borderRadius: Radii.md,
    backgroundColor: Colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSaveText: { fontSize: 13.5, fontWeight: '800', color: Colors.surface0 },
});
