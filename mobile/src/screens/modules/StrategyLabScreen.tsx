import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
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
  createStrategy,
  deleteStrategy,
  listStrategies,
  startStrategy,
  stopStrategy,
  StrategyItem,
  StrategyType,
} from '../../api/extendedEndpoints';
import { FadeSlideIn, ScalePressable } from '../../components/AnimatedPrimitives';
import { GlassCard } from '../../components/GlassCard';
import { SubScreenHeader } from '../../components/SubScreenHeader';
import { useTheme } from '../../context/ThemeContext';
import type { HubStackParamList } from '../../navigation/types';
import { hapticError, hapticSuccess, hapticTap } from '../../services/haptics';
import { getCachedSync } from '../../services/apiCache';
import { Radii } from '../../theme/tokens';
import { formatDisplaySymbol } from '../../utils/format';

type Props = NativeStackScreenProps<HubStackParamList, 'StrategyLab'>;

const STRATEGY_TYPES: Array<{ key: StrategyType; label: string }> = [
  { key: 'SMA_CROSS', label: 'Croisement SMA' },
  { key: 'RSI', label: 'RSI Mean Rev.' },
  { key: 'TREND_MACD_ADX', label: 'MACD + ADX' },
  { key: 'BOLLINGER_MEAN_REVERSION', label: 'Bollinger' },
  { key: 'DUAL_MOMENTUM_QUALITY', label: 'Dual Momentum' },
];

const QUICK_SYMS = ['BINANCE:BTCUSDT', 'BINANCE:ETHUSDT', 'AAPL', 'NVDA', 'TSLA'];

export const StrategyLabScreen: React.FC<Props> = ({ navigation }) => {
  const { colors } = useTheme();
  const [items, setItems] = useState<StrategyItem[]>(
    () => getCachedSync<StrategyItem[]>('strategies:list') ?? []
  );
  const [loading, setLoading] = useState(() => !getCachedSync<StrategyItem[]>('strategies:list'));
  const [modalOpen, setModalOpen] = useState(false);

  const [name, setName] = useState('Bot Momentum BTC');
  const [type, setType] = useState<StrategyType>('SMA_CROSS');
  const [symbol, setSymbol] = useState('BINANCE:BTCUSDT');
  const [autoTrade, setAutoTrade] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadList = useCallback(async (forceRefresh = false) => {
    if (!getCachedSync<StrategyItem[]>('strategies:list') || forceRefresh) setLoading(true);
    try {
      const data = await listStrategies(forceRefresh);
      setItems(data);
    } catch {
      if (!getCachedSync<StrategyItem[]>('strategies:list')) setItems([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadList();
    }, [loadList])
  );

  const handleToggleRun = async (st: StrategyItem) => {
    try {
      if (st.status === 'RUNNING') await stopStrategy(st.id);
      else await startStrategy(st.id);
      await hapticSuccess();
      await loadList();
    } catch (err) {
      await hapticError();
      Alert.alert('Stratégie', extractApiError(err));
    }
  };

  const handleDelete = (st: StrategyItem) => {
    Alert.alert('Supprimer la stratégie ?', st.name, [
      { text: 'Annuler', style: 'cancel' },
      {
        text: 'Supprimer',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteStrategy(st.id);
            await hapticSuccess();
            await loadList();
          } catch (err) {
            Alert.alert('Erreur', extractApiError(err));
          }
        },
      },
    ]);
  };

  const handleCreate = async () => {
    if (!name.trim()) return;
    setSaving(true);
    try {
      await createStrategy({
        name: name.trim(),
        strategyType: type,
        symbols: [symbol],
        resolution: '15',
        autoTrade,
        sizingValue: 10,
      });
      await hapticSuccess();
      setModalOpen(false);
      await loadList();
    } catch (err) {
      await hapticError();
      Alert.alert('Création stratégie', extractApiError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.surface0 }]} edges={['top']}>
      <SubScreenHeader
        title="Strategy Lab"
        subtitle="Bots algorithmiques temps réel"
        onBack={() => navigation.goBack()}
        showPrivacyEye={false}
        rightAction={
          <ScalePressable
            haptic
            style={[styles.newBtn, { backgroundColor: colors.accent }]}
            onPress={() => setModalOpen(true)}
          >
            <Ionicons name="add" size={18} color="#060A13" />
          </ScalePressable>
        }
      />

      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl refreshing={loading} onRefresh={() => void loadList()} tintColor={colors.accent} />
        }
      >
        {loading && !items.length ? (
          <ActivityIndicator color={colors.accent} style={{ marginTop: 32 }} />
        ) : !items.length ? (
          <GlassCard accentBar padding={20}>
            <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>
              Aucune stratégie automatisée
            </Text>
            <Text style={[styles.emptySub, { color: colors.textTertiary }]}>
              Touchez le bouton « + » en haut à droite pour créer votre premier bot algorithmique.
            </Text>
          </GlassCard>
        ) : (
          items.map((st, idx) => {
            const running = st.status === 'RUNNING';
            return (
              <FadeSlideIn key={st.id} delay={idx * 40}>
                <GlassCard elevated padding={14}>
                  <View style={styles.row}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.name, { color: colors.textPrimary }]}>{st.name}</Text>
                      <Text style={[styles.meta, { color: colors.textTertiary }]}>
                        {st.strategyType} · {st.symbols.map(formatDisplaySymbol).join(', ')} ·{' '}
                        {st.autoTrade ? 'Auto-Trade ON' : 'Signaux seuls'}
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.stBadge,
                        { backgroundColor: running ? colors.bullSoft : colors.surface3 },
                      ]}
                    >
                      <Text
                        style={[
                          styles.stTxt,
                          { color: running ? colors.bull : colors.textMuted },
                        ]}
                      >
                        {running ? 'ACTIF' : 'ARRÊTÉ'}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.btnRow}>
                    <ScalePressable
                      haptic
                      style={[
                        styles.ctrlBtn,
                        {
                          backgroundColor: running ? colors.warnSoft : colors.bullSoft,
                          borderColor: running ? colors.warnBorder : colors.bullBorder,
                        },
                      ]}
                      onPress={() => void handleToggleRun(st)}
                    >
                      <Ionicons
                        name={running ? 'pause' : 'play'}
                        size={14}
                        color={running ? colors.warn : colors.bull}
                      />
                      <Text
                        style={[
                          styles.ctrlTxt,
                          { color: running ? colors.warn : colors.bull },
                        ]}
                      >
                        {running ? 'Stopper' : 'Démarrer'}
                      </Text>
                    </ScalePressable>

                    <Pressable style={styles.delBtn} onPress={() => handleDelete(st)}>
                      <Ionicons name="trash-outline" size={17} color={colors.bear} />
                    </Pressable>
                  </View>
                </GlassCard>
              </FadeSlideIn>
            );
          })
        )}
      </ScrollView>

      <Modal visible={modalOpen} transparent animationType="fade" onRequestClose={() => setModalOpen(false)}>
        <View style={styles.overlay}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: colors.surface1, borderColor: colors.accentBorder },
            ]}
          >
            <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>
              Nouvelle stratégie algo
            </Text>

            <TextInput
              style={[
                styles.input,
                {
                  backgroundColor: colors.inputBg,
                  borderColor: colors.borderStrong,
                  color: colors.textPrimary,
                },
              ]}
              value={name}
              onChangeText={setName}
              placeholder="Nom de la stratégie"
              placeholderTextColor={colors.textMuted}
            />

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
              {STRATEGY_TYPES.map((t) => (
                <Pressable
                  key={t.key}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: type === t.key ? colors.accentSoft : colors.inputBg,
                      borderColor: type === t.key ? colors.accentBorder : colors.borderSubtle,
                    },
                  ]}
                  onPress={() => {
                    void hapticTap();
                    setType(t.key);
                  }}
                >
                  <Text
                    style={[
                      styles.chipTxt,
                      { color: type === t.key ? colors.accent : colors.textTertiary },
                    ]}
                  >
                    {t.label}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
              {QUICK_SYMS.map((s) => (
                <Pressable
                  key={s}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: symbol === s ? colors.accentSoft : colors.inputBg,
                      borderColor: symbol === s ? colors.accentBorder : colors.borderSubtle,
                    },
                  ]}
                  onPress={() => setSymbol(s)}
                >
                  <Text
                    style={[
                      styles.chipTxt,
                      { color: symbol === s ? colors.accent : colors.textTertiary },
                    ]}
                  >
                    {formatDisplaySymbol(s)}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>

            <View style={styles.switchRow}>
              <Text style={[styles.switchLbl, { color: colors.textSecondary }]}>
                Auto-Trade (exécute les ordres seul)
              </Text>
              <Switch value={autoTrade} onValueChange={setAutoTrade} />
            </View>

            <View style={styles.btnRow}>
              <Pressable
                style={[styles.cancelBtn, { backgroundColor: colors.surface3 }]}
                onPress={() => setModalOpen(false)}
              >
                <Text style={{ color: colors.textSecondary, fontWeight: '700' }}>Annuler</Text>
              </Pressable>
              <Pressable
                style={[styles.okBtn, { backgroundColor: colors.accent }]}
                disabled={saving}
                onPress={() => void handleCreate()}
              >
                <Text style={{ color: '#060A13', fontWeight: '800' }}>
                  {saving ? '...' : 'Créer'}
                </Text>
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
  newBtn: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: { padding: 14, paddingBottom: 28, gap: 12 },
  emptyTitle: { fontSize: 15, fontWeight: '800', textAlign: 'center' },
  emptySub: { fontSize: 12, textAlign: 'center', marginTop: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  name: { fontSize: 15, fontWeight: '800' },
  meta: { fontSize: 11.5, marginTop: 2 },
  stBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  stTxt: { fontSize: 10, fontWeight: '900' },
  btnRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12 },
  ctrlBtn: {
    flex: 1,
    height: 40,
    borderRadius: Radii.sm,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  ctrlTxt: { fontSize: 12.5, fontWeight: '800' },
  delBtn: { padding: 8 },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'center', padding: 20 },
  modalCard: { borderRadius: Radii.xl, borderWidth: 1, padding: 18, gap: 12 },
  modalTitle: { fontSize: 16, fontWeight: '800' },
  input: { height: 44, borderRadius: Radii.md, borderWidth: 1, paddingHorizontal: 12, fontSize: 14 },
  chips: { gap: 7 },
  chip: { paddingHorizontal: 11, paddingVertical: 7, borderRadius: Radii.pill, borderWidth: 1 },
  chipTxt: { fontSize: 11.5, fontWeight: '800' },
  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  switchLbl: { fontSize: 12.5, fontWeight: '700', flex: 1 },
  cancelBtn: { flex: 1, height: 44, borderRadius: Radii.md, alignItems: 'center', justifyContent: 'center' },
  okBtn: { flex: 1, height: 44, borderRadius: Radii.md, alignItems: 'center', justifyContent: 'center' },
});
