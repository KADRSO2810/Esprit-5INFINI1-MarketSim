import React, { useCallback, useMemo, useState } from 'react';
import {
  FlatList,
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
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import {
  FadeSlideIn,
  PulseLiveDot,
  ScalePressable,
  ShimmerSkeleton,
} from '../components/AnimatedPrimitives';
import { AmbientBackground } from '../components/AmbientBackground';
import { AssetAvatar } from '../components/AssetAvatar';
import { BrandLoader } from '../components/BrandLoader';
import { ServerStatusBanner } from '../components/ServerStatusBanner';
import { SparklineSvg } from '../components/SparklineSvg';
import { UpdateAvailableBanner } from '../components/UpdateAvailableBanner';
import { useAuth } from '../context/AuthContext';
import { useMarket } from '../context/MarketContext';
import { useMobileFeatures } from '../context/MobileFeaturesContext';
import { useTheme } from '../context/ThemeContext';
import type { HubStackParamList, MainTabParamList } from '../navigation/types';
import { hapticTap } from '../services/haptics';
import { Radii, ThemePalette } from '../theme/tokens';
import type { LiveQuote } from '../types/models';
import {
  formatCurrency,
  formatDisplaySymbol,
  formatPercent,
  formatPrice,
  getAssetCategory,
  getAssetName,
} from '../utils/format';

type Props = BottomTabScreenProps<MainTabParamList, 'Markets'>;
type FilterKey = 'ALL' | 'WATCHLIST' | 'CRYPTO' | 'EQUITY';

interface MarketRowProps {
  item: LiveQuote;
  sparkline: number[];
  isStarred: boolean;
  colors: ThemePalette;
  isDark: boolean;
  onPress: (symbol: string) => void;
  onToggleStar: (symbol: string) => void;
}

const MarketRowItem = React.memo<MarketRowProps>(
  ({ item, sparkline, isStarred, colors, isDark, onPress, onToggleStar }) => {
    const pct = item.changePercent ?? item.change24hPct ?? 0;
    const positive = pct >= 0;
    const shortSym = formatDisplaySymbol(item.symbol).replace(/\/USDT$/i, '');

    return (
      <Pressable
        style={({ pressed }) => [
          styles.rowCard,
          {
            backgroundColor: colors.surface1,
            borderColor:
              item.flash === 'up'
                ? colors.bullBorder
                : item.flash === 'down'
                  ? colors.bearBorder
                  : colors.borderSubtle,
            shadowColor: colors.shadowColor,
          },
          !isDark && styles.softShadow,
          pressed && { opacity: 0.88, transform: [{ scale: 0.992 }] },
        ]}
        onPress={() => onPress(item.symbol)}
      >
        <View style={styles.rowLeft}>
          <AssetAvatar symbol={item.symbol} size={40} />
          <View style={styles.nameBlock}>
            <View style={styles.symLine}>
              <Text style={[styles.symText, { color: colors.textPrimary }]} numberOfLines={1}>
                {shortSym}
              </Text>
              <Pressable
                onPress={() => onToggleStar(item.symbol)}
                hitSlop={10}
                style={styles.starInline}
              >
                <Ionicons
                  name={isStarred ? 'star' : 'star-outline'}
                  size={13}
                  color={isStarred ? colors.warn : colors.textMuted}
                />
              </Pressable>
            </View>
            <Text style={[styles.nameText, { color: colors.textTertiary }]} numberOfLines={1}>
              {getAssetName(item.symbol)}
            </Text>
          </View>
        </View>

        <View style={styles.sparkWrap}>
          <SparklineSvg data={sparkline} width={54} height={24} positive={positive} />
        </View>

        <View style={styles.priceCol}>
          <Text style={[styles.priceText, { color: colors.textPrimary }]} numberOfLines={1}>
            {formatPrice(item.price)}
          </Text>
          <View
            style={[
              styles.pctPill,
              { backgroundColor: positive ? colors.bullSoft : colors.bearSoft },
            ]}
          >
            <Text
              style={[
                styles.pctText,
                { color: positive ? colors.bull : colors.bear },
              ]}
            >
              {formatPercent(pct)}
            </Text>
          </View>
        </View>
      </Pressable>
    );
  },
  (prev, next) =>
    prev.item.price === next.item.price &&
    prev.item.changePercent === next.item.changePercent &&
    prev.item.flash === next.item.flash &&
    prev.isStarred === next.isStarred &&
    prev.isDark === next.isDark &&
    prev.sparkline.length === next.sparkline.length
);

const QUICK_ACTIONS: Array<{
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  screen: keyof HubStackParamList;
  tint: string;
}> = [
  { label: 'Portefeuille', icon: 'briefcase', screen: 'PortfolioDetail', tint: '#38BDF8' },
  { label: 'Cartes', icon: 'card', screen: 'WalletCards', tint: '#8B5CF6' },
  { label: 'Structurer', icon: 'pie-chart', screen: 'Structurer', tint: '#10B981' },
  { label: 'Duels', icon: 'trophy', screen: 'ArenaDuels', tint: '#F59E0B' },
];

export const MarketsScreen: React.FC<Props> = ({ navigation }) => {
  const { user, serverWaking, serverStatus, wakeServerNow } = useAuth();
  const { privacyMode, togglePrivacyMode, maskValue } = useMobileFeatures();
  const { colors, isDark, heroGradient, toggleTheme } = useTheme();
  const {
    quotes,
    sparklines,
    watchlist,
    summary,
    wsConnected,
    usingCache,
    refreshing,
    refreshMarketAndPortfolio,
    toggleWatchlistSymbol,
    setTradePreset,
  } = useMarket();

  const [filter, setFilter] = useState<FilterKey>('ALL');
  const [search, setSearch] = useState('');

  const watchlistSet = useMemo(() => new Set(watchlist), [watchlist]);

  const topMovers = useMemo(() => {
    const all = Object.values(quotes);
    return [...all]
      .sort(
        (a, b) =>
          Math.abs(b.changePercent ?? b.change24hPct ?? 0) -
          Math.abs(a.changePercent ?? a.change24hPct ?? 0)
      )
      .slice(0, 6);
  }, [quotes]);

  const filteredQuotes = useMemo(() => {
    const all = Object.values(quotes);
    const q = search.trim().toLowerCase();

    return all
      .filter((item) => {
        if (filter === 'WATCHLIST' && !watchlistSet.has(item.symbol)) return false;
        if (filter === 'CRYPTO' && getAssetCategory(item.symbol) !== 'CRYPTO') return false;
        if (filter === 'EQUITY' && getAssetCategory(item.symbol) !== 'EQUITY') return false;
        if (q) {
          const sym = item.symbol.toLowerCase();
          const disp = formatDisplaySymbol(item.symbol).toLowerCase();
          const name = getAssetName(item.symbol).toLowerCase();
          return sym.includes(q) || disp.includes(q) || name.includes(q);
        }
        return true;
      })
      .sort((a, b) => {
        const aStar = watchlistSet.has(a.symbol) ? 0 : 1;
        const bStar = watchlistSet.has(b.symbol) ? 0 : 1;
        if (aStar !== bStar) return aStar - bStar;
        return a.symbol.localeCompare(b.symbol);
      });
  }, [quotes, watchlistSet, filter, search]);

  const openAssetTrade = useCallback(
    (symbol: string) => {
      void hapticTap();
      setTradePreset({ symbol });
      navigation.navigate('Trade', { symbol });
    },
    [navigation, setTradePreset]
  );

  const openHubScreen = useCallback(
    (screen: keyof HubStackParamList) => {
      void hapticTap();
      navigation.navigate('Hub', { screen });
    },
    [navigation]
  );

  const handleStar = useCallback(
    (symbol: string) => {
      void toggleWatchlistSymbol(symbol);
    },
    [toggleWatchlistSymbol]
  );

  const renderItem = useCallback(
    ({ item }: { item: LiveQuote }) => (
      <MarketRowItem
        item={item}
        sparkline={sparklines[item.symbol] || []}
        isStarred={watchlistSet.has(item.symbol)}
        colors={colors}
        isDark={isDark}
        onPress={openAssetTrade}
        onToggleStar={handleStar}
      />
    ),
    [sparklines, watchlistSet, colors, isDark, openAssetTrade, handleStar]
  );

  const equity = summary?.equity ?? 100000;
  const pnl = summary?.unrealizedPnl ?? 0;
  const pnlPositive = pnl >= 0;
  const initial = (user?.pseudo || user?.email || 'M').charAt(0).toUpperCase();

  const ListHeader = (
    <View style={styles.headerBlock}>
      {/* Barre supérieure épurée */}
      <View style={styles.topBar}>
        <Pressable
          style={styles.userCluster}
          onPress={() => openHubScreen('ProfileSettings')}
        >
          <LinearGradient colors={['#0284C7', '#6366F1']} style={styles.userAvatar}>
            <Text style={styles.userAvatarTxt}>{initial}</Text>
          </LinearGradient>
          <View>
            <Text style={[styles.greetingSub, { color: colors.textTertiary }]}>
              Bonjour,
            </Text>
            <View style={styles.nameRow}>
              <Text style={[styles.greetingName, { color: colors.textPrimary }]}>
                @{user?.pseudo || 'trader'}
              </Text>
              <View
                style={[
                  styles.liveDotBadge,
                  {
                    backgroundColor: wsConnected ? colors.bullSoft : colors.warnSoft,
                  },
                ]}
              >
                <PulseLiveDot color={wsConnected ? colors.bull : colors.warn} size={6} />
                <Text
                  style={[
                    styles.liveDotTxt,
                    { color: wsConnected ? colors.bull : colors.warn },
                  ]}
                >
                  {wsConnected ? 'Live' : 'Sync'}
                </Text>
              </View>
            </View>
          </View>
        </Pressable>

        <View style={styles.topActions}>
          <Pressable
            style={[
              styles.roundBtn,
              { backgroundColor: colors.surface1, borderColor: colors.borderSubtle },
            ]}
            onPress={togglePrivacyMode}
            hitSlop={8}
          >
            <Ionicons
              name={privacyMode ? 'eye-off-outline' : 'eye-outline'}
              size={18}
              color={privacyMode ? colors.warn : colors.textSecondary}
            />
          </Pressable>
          <Pressable
            style={[
              styles.roundBtn,
              { backgroundColor: colors.surface1, borderColor: colors.borderSubtle },
            ]}
            onPress={toggleTheme}
            hitSlop={8}
          >
            <Ionicons
              name={isDark ? 'sunny-outline' : 'moon-outline'}
              size={18}
              color={isDark ? colors.warn : colors.accent2}
            />
          </Pressable>
        </View>
      </View>

      <ServerStatusBanner
        serverWaking={serverWaking}
        serverStatus={serverStatus}
        usingCache={usingCache}
        onRetry={() => {
          void wakeServerNow();
          void refreshMarketAndPortfolio();
        }}
      />

      <UpdateAvailableBanner />

      {/* Carte Patrimoine Hero (style Revolut / Trade Republic) */}
      <FadeSlideIn>
        <ScalePressable onPress={() => openHubScreen('PortfolioDetail')}>
          <LinearGradient
            colors={[...heroGradient]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.heroCard}
          >
            <View style={styles.heroTopRow}>
              <Text style={styles.heroEyebrow}>VALEUR DU PORTEFEUILLE</Text>
              <View style={styles.heroLink}>
                <Text style={styles.heroLinkTxt}>Détails</Text>
                <Ionicons name="chevron-forward" size={13} color="#CBD5E1" />
              </View>
            </View>

            <Text style={styles.heroAmount}>{maskValue(formatCurrency(equity))}</Text>

            <View style={styles.heroBottomRow}>
              <View
                style={[
                  styles.heroPnlPill,
                  {
                    backgroundColor: pnlPositive
                      ? 'rgba(16,185,129,0.22)'
                      : 'rgba(244,63,94,0.22)',
                  },
                ]}
              >
                <Ionicons
                  name={pnlPositive ? 'trending-up' : 'trending-down'}
                  size={13}
                  color={pnlPositive ? '#4ADE80' : '#FB7185'}
                />
                <Text
                  style={[
                    styles.heroPnlTxt,
                    { color: pnlPositive ? '#4ADE80' : '#FB7185' },
                  ]}
                >
                  {maskValue(formatCurrency(pnl, true))}
                </Text>
              </View>

              <Text style={styles.heroCashTxt}>
                Cash {maskValue(formatCurrency(summary?.cash ?? 0))}
              </Text>
            </View>
          </LinearGradient>
        </ScalePressable>
      </FadeSlideIn>

      {/* 4 raccourcis circulaires épurés */}
      <View style={styles.quickRow}>
        {QUICK_ACTIONS.map((a) => (
          <ScalePressable
            key={a.label}
            containerStyle={styles.quickSlot}
            style={styles.quickItem}
            onPress={() => openHubScreen(a.screen)}
          >
            <View
              style={[
                styles.quickCircle,
                {
                  backgroundColor: colors.surface1,
                  borderColor: colors.borderSubtle,
                  shadowColor: colors.shadowColor,
                },
                !isDark && styles.softShadow,
              ]}
            >
              <Ionicons name={a.icon} size={21} color={a.tint} />
            </View>
            <Text
              style={[styles.quickLbl, { color: colors.textSecondary }]}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {a.label}
            </Text>
          </ScalePressable>
        ))}
      </View>

      {/* Carrousel Tendances du moment */}
      {topMovers.length > 0 ? (
        <View style={styles.moversSection}>
          <View style={styles.secHeader}>
            <Text style={[styles.secTitle, { color: colors.textPrimary }]}>
              Tendances du jour
            </Text>
            <Pressable
              onPress={() => {
                void hapticTap();
                navigation.navigate('Journal');
              }}
            >
              <Text style={[styles.secLink, { color: colors.accent }]}>
                Lire le Journal ›
              </Text>
            </Pressable>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.moversStrip}
          >
            {topMovers.map((m) => {
              const pct = m.changePercent ?? m.change24hPct ?? 0;
              const pos = pct >= 0;
              return (
                <ScalePressable
                  key={m.symbol}
                  style={[
                    styles.moverCard,
                    {
                      backgroundColor: colors.surface1,
                      borderColor: colors.borderSubtle,
                      shadowColor: colors.shadowColor,
                    },
                    !isDark && styles.softShadow,
                  ]}
                  onPress={() => openAssetTrade(m.symbol)}
                >
                  <View style={styles.moverHead}>
                    <AssetAvatar symbol={m.symbol} size={32} />
                    <View
                      style={[
                        styles.moverBadge,
                        { backgroundColor: pos ? colors.bullSoft : colors.bearSoft },
                      ]}
                    >
                      <Text
                        style={[
                          styles.moverBadgeTxt,
                          { color: pos ? colors.bull : colors.bear },
                        ]}
                      >
                        {formatPercent(pct)}
                      </Text>
                    </View>
                  </View>
                  <Text
                    style={[styles.moverSym, { color: colors.textPrimary }]}
                    numberOfLines={1}
                  >
                    {formatDisplaySymbol(m.symbol).replace(/\/USDT$/i, '')}
                  </Text>
                  <Text style={[styles.moverPrice, { color: colors.textTertiary }]}>
                    {formatPrice(m.price)}
                  </Text>
                </ScalePressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}

      {/* Section Marchés Live + Recherche + Filtres */}
      <View style={styles.secHeader}>
        <Text style={[styles.secTitle, { color: colors.textPrimary }]}>
          Marchés en direct
        </Text>
        <Text style={[styles.secCount, { color: colors.textMuted }]}>
          {filteredQuotes.length} actifs
        </Text>
      </View>

      <View
        style={[
          styles.searchBar,
          { backgroundColor: colors.surface1, borderColor: colors.borderSubtle },
        ]}
      >
        <Ionicons name="search-outline" size={18} color={colors.textMuted} />
        <TextInput
          style={[styles.searchInput, { color: colors.textPrimary }]}
          value={search}
          onChangeText={setSearch}
          placeholder="Rechercher BTC, Apple, Nvidia..."
          placeholderTextColor={colors.textMuted}
          autoCapitalize="none"
          autoCorrect={false}
        />
        {search.length > 0 ? (
          <Pressable onPress={() => setSearch('')} hitSlop={8}>
            <Ionicons name="close-circle" size={18} color={colors.textMuted} />
          </Pressable>
        ) : null}
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterRow}
      >
        {(
          [
            { key: 'ALL', label: 'Tous' },
            { key: 'WATCHLIST', label: `Favoris (${watchlist.length})` },
            { key: 'CRYPTO', label: 'Crypto 24/7' },
            { key: 'EQUITY', label: 'Actions US' },
          ] as const
        ).map((f) => {
          const active = filter === f.key;
          return (
            <Pressable
              key={f.key}
              style={[
                styles.filterChip,
                {
                  backgroundColor: active ? colors.accent : colors.surface1,
                  borderColor: active ? colors.accent : colors.borderSubtle,
                },
              ]}
              onPress={() => {
                void hapticTap();
                setFilter(f.key);
              }}
            >
              <Text
                style={[
                  styles.filterText,
                  { color: active ? '#FFFFFF' : colors.textSecondary },
                ]}
              >
                {f.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );

  return (
    <View style={[styles.root, { backgroundColor: colors.surface0 }]}>
      <AmbientBackground />
      <SafeAreaView style={styles.flex} edges={['top']}>
        {refreshing && filteredQuotes.length === 0 ? (
          <ScrollView contentContainerStyle={styles.listContent}>
            {ListHeader}
            <BrandLoader
              label="Synchronisation des marchés en direct..."
              sublabel="Flux Finnhub & Binance 24/7"
            />
            <View style={{ gap: 10 }}>
              <ShimmerSkeleton height={68} />
              <ShimmerSkeleton height={68} />
            </View>
          </ScrollView>
        ) : (
          <FlatList
            data={filteredQuotes}
            keyExtractor={(item) => item.symbol}
            renderItem={renderItem}
            ListHeaderComponent={ListHeader}
            initialNumToRender={10}
            maxToRenderPerBatch={6}
            windowSize={5}
            removeClippedSubviews
            contentContainerStyle={styles.listContent}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => void refreshMarketAndPortfolio()}
                tintColor={colors.accent}
                colors={[colors.accent]}
              />
            }
            ListEmptyComponent={
              <View style={styles.emptyBox}>
                <Ionicons
                  name={serverStatus === 'offline' ? 'cloud-offline-outline' : 'search-outline'}
                  size={34}
                  color={colors.textMuted}
                />
                <Text style={[styles.emptyTitle, { color: colors.textSecondary }]}>
                  {serverStatus === 'offline'
                    ? 'Serveur MarketSim injoignable'
                    : 'Aucun actif trouvé'}
                </Text>
                <Text style={[styles.emptySub, { color: colors.textMuted }]}>
                  {serverStatus === 'offline'
                    ? 'Vérifiez votre connexion ou réveillez le serveur gratuit.'
                    : 'Tirez vers le bas pour actualiser les cotations live.'}
                </Text>
                <ScalePressable
                  style={[styles.retryEmptyBtn, { backgroundColor: colors.accent }]}
                  onPress={() => {
                    void wakeServerNow();
                    void refreshMarketAndPortfolio();
                  }}
                >
                  <Ionicons name="refresh" size={15} color="#FFFFFF" />
                  <Text style={styles.retryEmptyTxt}>Réessayer</Text>
                </ScalePressable>
              </View>
            }
          />
        )}
      </SafeAreaView>
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 28,
    gap: 10,
  },
  headerBlock: {
    paddingTop: 6,
    paddingBottom: 6,
    gap: 16,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  userCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  userAvatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  userAvatarTxt: {
    fontSize: 17,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  greetingSub: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  greetingName: {
    fontSize: 16.5,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  liveDotBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: Radii.pill,
  },
  liveDotTxt: {
    fontSize: 10,
    fontWeight: '800',
  },
  topActions: {
    flexDirection: 'row',
    gap: 8,
  },
  roundBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroCard: {
    borderRadius: 24,
    padding: 20,
    gap: 10,
  },
  heroTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  heroEyebrow: {
    fontSize: 11,
    fontWeight: '800',
    color: '#93C5FD',
    letterSpacing: 0.9,
  },
  heroLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(255,255,255,0.10)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radii.pill,
  },
  heroLinkTxt: {
    fontSize: 11,
    fontWeight: '700',
    color: '#E2E8F0',
  },
  heroAmount: {
    fontSize: 34,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: -0.8,
    fontVariant: ['tabular-nums'],
  },
  heroBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  heroPnlPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radii.pill,
  },
  heroPnlTxt: {
    fontSize: 12.5,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  heroCashTxt: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#CBD5E1',
    fontVariant: ['tabular-nums'],
  },
  quickRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  quickSlot: {
    flex: 1,
  },
  quickItem: {
    alignItems: 'center',
    gap: 7,
  },
  quickCircle: {
    width: 54,
    height: 54,
    borderRadius: 27,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickLbl: {
    fontSize: 11.5,
    fontWeight: '700',
    textAlign: 'center',
  },
  moversSection: {
    gap: 10,
  },
  secHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  secTitle: {
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  secLink: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  secCount: {
    fontSize: 12,
    fontWeight: '600',
  },
  moversStrip: {
    gap: 10,
    paddingRight: 4,
  },
  moverCard: {
    width: 138,
    borderRadius: 18,
    borderWidth: 1,
    padding: 13,
    gap: 8,
  },
  moverHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  moverBadge: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: Radii.pill,
  },
  moverBadgeTxt: {
    fontSize: 10.5,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  moverSym: {
    fontSize: 14,
    fontWeight: '800',
  },
  moverPrice: {
    fontSize: 12.5,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 14,
    height: 46,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
  },
  filterRow: {
    gap: 8,
  },
  filterChip: {
    paddingHorizontal: 15,
    paddingVertical: 8,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  filterText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  softShadow: {
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.045,
    shadowRadius: 10,
    elevation: 2,
  },
  rowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    minWidth: 0,
    gap: 11,
  },
  nameBlock: {
    flex: 1,
    minWidth: 0,
    overflow: 'hidden',
    gap: 2,
  },
  symLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  symText: {
    fontSize: 14.5,
    fontWeight: '800',
    letterSpacing: -0.2,
    flexShrink: 1,
  },
  starInline: {
    padding: 2,
    flexShrink: 0,
  },
  nameText: {
    fontSize: 11.5,
  },
  sparkWrap: {
    width: 58,
    marginHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  priceCol: {
    minWidth: 84,
    alignItems: 'flex-end',
    gap: 4,
  },
  priceText: {
    fontSize: 14.5,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  pctPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radii.pill,
  },
  pctText: {
    fontSize: 11,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  emptyBox: {
    alignItems: 'center',
    paddingVertical: 48,
    gap: 8,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  emptySub: {
    fontSize: 12.5,
    textAlign: 'center',
  },
  retryEmptyBtn: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: Radii.pill,
  },
  retryEmptyTxt: {
    fontSize: 13,
    fontWeight: '800',
    color: '#FFFFFF',
  },
});
