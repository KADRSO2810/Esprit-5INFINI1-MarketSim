import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  BondItem,
  CommodityItem,
  convertForex,
  ForexQuoteItem,
  getBondQuotes,
  getCommodityQuotes,
  getForexQuotes,
} from '../../api/extendedEndpoints';
import { GlassCard } from '../../components/GlassCard';
import { SubScreenHeader } from '../../components/SubScreenHeader';
import { useMarket } from '../../context/MarketContext';
import { useTheme } from '../../context/ThemeContext';
import type { HubStackParamList } from '../../navigation/types';
import { hapticSuccess, hapticTap } from '../../services/haptics';
import { getCachedSync } from '../../services/apiCache';
import { Radii, type ThemePalette } from '../../theme/tokens';
import { formatPercent, formatPrice } from '../../utils/format';

type Props = NativeStackScreenProps<HubStackParamList, 'MultiAsset'>;

export const MultiAssetScreen: React.FC<Props> = ({ navigation }) => {
  const { setTradePreset } = useMarket();
  const { colors: Colors } = useTheme();
  const styles = useMemo(() => createStyles(Colors), [Colors]);
  const [tab, setTab] = useState<'forex' | 'commodities' | 'bonds'>('forex');
  const [forex, setForex] = useState<ForexQuoteItem[]>(
    () => getCachedSync<ForexQuoteItem[]>('ma:forex') ?? []
  );
  const [commodities, setCommodities] = useState<CommodityItem[]>(
    () => getCachedSync<CommodityItem[]>('ma:commodities') ?? []
  );
  const [bonds, setBonds] = useState<BondItem[]>(
    () => getCachedSync<BondItem[]>('ma:bonds') ?? []
  );
  const [loading, setLoading] = useState(() => !getCachedSync<ForexQuoteItem[]>('ma:forex'));

  const [convAmt, setConvAmt] = useState('1000');
  const [convFrom, setConvFrom] = useState('EUR');
  const [convTo, setConvTo] = useState('USD');
  const [convResult, setConvResult] = useState<string | null>(null);

  // Charge UNIQUEMENT l'onglet actif (division par 3 du temps de chargement initial)
  const loadTab = useCallback(
    async (activeTab: 'forex' | 'commodities' | 'bonds', forceRefresh = false) => {
      const hasData =
        (activeTab === 'forex' && (getCachedSync('ma:forex') !== null || forex.length > 0)) ||
        (activeTab === 'commodities' &&
          (getCachedSync('ma:commodities') !== null || commodities.length > 0)) ||
        (activeTab === 'bonds' && (getCachedSync('ma:bonds') !== null || bonds.length > 0));
      if (!hasData || forceRefresh) setLoading(true);
      try {
        if (activeTab === 'forex') {
          setForex(await getForexQuotes(forceRefresh).catch(() => []));
        } else if (activeTab === 'commodities') {
          setCommodities(await getCommodityQuotes(forceRefresh).catch(() => []));
        } else {
          setBonds(await getBondQuotes(forceRefresh).catch(() => []));
        }
      } finally {
        setLoading(false);
      }
    },
    [forex.length, commodities.length, bonds.length]
  );

  const loadAll = useCallback(() => loadTab(tab, true), [loadTab, tab]);

  useFocusEffect(
    useCallback(() => {
      void loadTab(tab, false);
    }, [loadTab, tab])
  );

  const runConversion = async () => {
    const val = parseFloat(convAmt.replace(',', '.')) || 0;
    if (val <= 0) return;
    try {
      const r = await convertForex(val, convFrom.toUpperCase(), convTo.toUpperCase());
      setConvResult(`${val} ${convFrom.toUpperCase()} = ${r.convertedAmount.toFixed(2)} ${convTo.toUpperCase()} (taux ${r.exchangeRate.toFixed(4)})`);
      await hapticSuccess();
    } catch {
      setConvResult('Paire non supportée.');
    }
  };

  const tradeInstrument = (symbol: string) => {
    void hapticTap();
    setTradePreset({ symbol });
    navigation.getParent()?.navigate('Trade', { symbol });
  };

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <SubScreenHeader
        title="Hub Multi-Actifs"
        subtitle="Forex, Or/Pétrole & Obligations"
        onBack={() => navigation.goBack()}
        showPrivacyEye={false}
      />

      <View style={styles.tabs}>
        {(
          [
            { k: 'forex', l: `Forex (${forex.length})` },
            { k: 'commodities', l: `Matières (${commodities.length})` },
            { k: 'bonds', l: `Obligations (${bonds.length})` },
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
            <Text style={[styles.tabTxt, tab === t.k && { color: Colors.accent }]}>
              {t.l}
            </Text>
          </Pressable>
        ))}
      </View>

      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl refreshing={loading} onRefresh={() => void loadAll()} tintColor={Colors.accent} />
        }
      >
        {loading && !forex.length && !commodities.length ? (
          <ActivityIndicator color={Colors.accent} style={{ marginTop: 32 }} />
        ) : tab === 'forex' ? (
          <>
            <GlassCard accentBar padding={13}>
              <Text style={styles.convTitle}>Convertisseur de devises live</Text>
              <View style={styles.convRow}>
                <TextInput
                  style={[styles.convInput, { flex: 1.3 }]}
                  value={convAmt}
                  onChangeText={setConvAmt}
                  keyboardType="decimal-pad"
                />
                <TextInput
                  style={styles.convInput}
                  value={convFrom}
                  onChangeText={setConvFrom}
                  autoCapitalize="characters"
                  maxLength={3}
                />
                <Text style={styles.arrow}>→</Text>
                <TextInput
                  style={styles.convInput}
                  value={convTo}
                  onChangeText={setConvTo}
                  autoCapitalize="characters"
                  maxLength={3}
                />
                <Pressable style={styles.convBtn} onPress={() => void runConversion()}>
                  <Text style={styles.convBtnTxt}>OK</Text>
                </Pressable>
              </View>
              {convResult ? <Text style={styles.convRes}>{convResult}</Text> : null}
            </GlassCard>

            {forex.map((fx) => (
              <GlassCard key={fx.symbol} padding={13}>
                <View style={styles.row}>
                  <View>
                    <Text style={styles.sym}>{fx.displayName || fx.symbol}</Text>
                    <Text style={styles.sub}>
                      Bid {fx.bid.toFixed(4)} · Ask {fx.ask.toFixed(4)} · {fx.spreadPips.toFixed(1)} pips
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={styles.price}>{fx.midPrice.toFixed(4)}</Text>
                    <Text
                      style={[
                        styles.pct,
                        { color: fx.change24hPct >= 0 ? Colors.bull : Colors.bear },
                      ]}
                    >
                      {formatPercent(fx.change24hPct)}
                    </Text>
                  </View>
                </View>
              </GlassCard>
            ))}
          </>
        ) : tab === 'commodities' ? (
          commodities.map((c) => (
            <Pressable key={c.symbol} onPress={() => tradeInstrument(c.symbol)}>
              <GlassCard padding={13}>
                <View style={styles.row}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.sym}>{c.displayName} ({c.symbol})</Text>
                    <Text style={styles.sub}>{c.commodityGroup} · {c.unit}</Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={styles.price}>{formatPrice(c.currentPrice)}</Text>
                    <Text
                      style={[
                        styles.pct,
                        { color: c.change24hPct >= 0 ? Colors.bull : Colors.bear },
                      ]}
                    >
                      {formatPercent(c.change24hPct)}
                    </Text>
                  </View>
                </View>
              </GlassCard>
            </Pressable>
          ))
        ) : (
          bonds.map((b) => (
            <Pressable key={b.symbol} onPress={() => tradeInstrument(b.symbol)}>
              <GlassCard padding={13}>
                <View style={styles.row}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.sym}>{b.displayName} ({b.symbol})</Text>
                    <Text style={styles.sub}>
                      {b.issuerName} · YTM {b.yieldToMaturity.toFixed(2)}% · {b.maturityYears} ans
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={styles.price}>{formatPrice(b.cleanPrice)}</Text>
                    <Text
                      style={[
                        styles.pct,
                        { color: b.change24hPct >= 0 ? Colors.bull : Colors.bear },
                      ]}
                    >
                      {formatPercent(b.change24hPct)}
                    </Text>
                  </View>
                </View>
              </GlassCard>
            </Pressable>
          ))
        )}
      </ScrollView>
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
  scroll: { padding: 14, paddingBottom: 28, gap: 10 },
  convTitle: { fontSize: 12.5, fontWeight: '800', color: Colors.textPrimary, marginBottom: 8 },
  convRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  convInput: {
    flex: 1,
    height: 40,
    backgroundColor: Colors.surface0,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    borderRadius: Radii.sm,
    paddingHorizontal: 8,
    color: Colors.textPrimary,
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
  },
  arrow: { color: Colors.accent, fontWeight: '900' },
  convBtn: {
    height: 40,
    paddingHorizontal: 14,
    borderRadius: Radii.sm,
    backgroundColor: Colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  convBtnTxt: { color: Colors.surface0, fontWeight: '900', fontSize: 12.5 },
  convRes: { marginTop: 8, fontSize: 12.5, fontWeight: '800', color: Colors.bull },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  sym: { fontSize: 14, fontWeight: '800', color: Colors.textPrimary },
  sub: { fontSize: 11, color: Colors.textTertiary, marginTop: 2 },
  price: { fontSize: 14.5, fontWeight: '800', color: Colors.textPrimary },
  pct: { fontSize: 11.5, fontWeight: '800', marginTop: 2 },
});
