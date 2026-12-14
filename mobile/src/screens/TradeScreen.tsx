import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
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
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import { extractApiError } from '../api/client';
import {
  assessPreTradeRisk,
  getCandles,
  getOrderBook,
  getPositions,
  placeOrder,
} from '../api/endpoints';
import {
  createWalletCard,
  fundWalletCard,
  getWalletDeck,
  WalletAssetClass,
  WalletDeck,
} from '../api/extendedEndpoints';
import { AmbientBackground } from '../components/AmbientBackground';
import { AssetAvatar } from '../components/AssetAvatar';
import { GlassCard } from '../components/GlassCard';
import { InteractiveChart } from '../components/InteractiveChart';
import { ServerStatusBanner } from '../components/ServerStatusBanner';
import { useAuth } from '../context/AuthContext';
import { useMarket } from '../context/MarketContext';
import { useMobileFeatures } from '../context/MobileFeaturesContext';
import { useTheme } from '../context/ThemeContext';
import type { MainTabParamList } from '../navigation/types';
import { authenticateWithBiometrics } from '../services/biometrics';
import {
  hapticError,
  hapticImpact,
  hapticSuccess,
  hapticTap,
} from '../services/haptics';
import { getCachedSync } from '../services/apiCache';
import { Gradients, Radii, type ThemePalette } from '../theme/tokens';
import type {
  CandleItem,
  OrderBook,
  PositionItem,
  PreTradeRiskResponse,
} from '../types/models';
import {
  formatCurrency,
  formatDisplaySymbol,
  formatPercent,
  formatPrice,
  formatQuantity,
  getAssetName,
} from '../utils/format';

type Props = BottomTabScreenProps<MainTabParamList, 'Trade'>;

const RESOLUTIONS = [
  { key: '1', label: '1m' },
  { key: '5', label: '5m' },
  { key: '15', label: '15m' },
  { key: '60', label: '1h' },
  { key: 'D', label: '1J' },
] as const;

function resolveWalletAssetClass(symbol: string): WalletAssetClass {
  const up = symbol.toUpperCase();
  if (up.startsWith('BINANCE:') || up.endsWith('USDT') || up.includes('BTC') || up.includes('ETH')) {
    return 'CRYPTO';
  }
  if (up.includes('/') || up.startsWith('FX:') || /^(EUR|GBP|JPY|CHF|CAD|AUD|USD)[A-Z]{3}$/.test(up)) {
    return 'FOREX';
  }
  if (['GLD', 'SLV', 'USO', 'BNO', 'CPER', 'UNG', 'DBA', 'XAUUSD', 'WTI'].includes(up)) {
    return 'COMMODITY';
  }
  if (['TLT', 'IEF', 'LQD', 'HYG', 'TIP', 'SHY', 'BND'].includes(up)) {
    return 'BOND';
  }
  return 'EQUITY';
}

export const TradeScreen: React.FC<Props> = ({ route }) => {
  const { serverWaking } = useAuth();
  const { colors } = useTheme();
  const Colors = colors;
  const styles = useMemo(() => createStyles(Colors), [Colors]);
  const { biometricTradeGuard, maskValue } = useMobileFeatures();
  const {
    quotes,
    summary,
    refreshMarketAndPortfolio,
    addPriceAlert,
    consumeTradePreset,
    tradePreset,
  } = useMarket();

  const [symbol, setSymbol] = useState<string>(route.params?.symbol || 'BINANCE:BTCUSDT');
  const [resolution, setResolution] = useState<string>('15');
  const [chartMode, setChartMode] = useState<'candles' | 'line'>('candles');
  const [candles, setCandles] = useState<CandleItem[]>([]);
  const [candlesLoading, setCandlesLoading] = useState(false);
  const [orderBook, setOrderBook] = useState<OrderBook | null>(null);
  const [showOrderBook, setShowOrderBook] = useState(false);

  // Ticket d'ordre rapide (Mode Montant USD par défaut + prix stabilisé)
  const [side, setSide] = useState<'BUY' | 'SELL'>('BUY');
  const [orderType, setOrderType] = useState<'MARKET' | 'LIMIT'>('MARKET');
  const [inputMode, setInputMode] = useState<'USD' | 'QTY'>('USD');
  const [usdAmountText, setUsdAmountText] = useState('1000');
  const [quantityText, setQuantityText] = useState('0.05');
  const [lockedPrice, setLockedPrice] = useState<number>(0);
  const [limitPriceText, setLimitPriceText] = useState('');
  const [stopLossText, setStopLossText] = useState('');
  const [takeProfitText, setTakeProfitText] = useState('');
  const [showSlTp, setShowSlTp] = useState(false);
  const [presetSource, setPresetSource] = useState<string | null>(null);

  const [positions, setPositions] = useState<PositionItem[]>(
    () => getCachedSync<PositionItem[]>('positions:0') ?? []
  );
  const [walletDeck, setWalletDeck] = useState<WalletDeck | null>(
    () => getCachedSync<WalletDeck>('wallet:deck')
  );
  const [fundingCard, setFundingCard] = useState(false);
  const [riskCheck, setRiskCheck] = useState<PreTradeRiskResponse | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string; staleHint?: boolean } | null>(null);

  // Modales sélecteur d'actif & alerte prix
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerSearch, setPickerSearch] = useState('');
  const [alertModalOpen, setAlertModalOpen] = useState(false);
  const [alertTargetText, setAlertTargetText] = useState('');
  const [alertDirection, setAlertDirection] = useState<'ABOVE' | 'BELOW'>('ABOVE');

  // Applique le preset venant de Marchés ou Signaux IA
  useFocusEffect(
    useCallback(() => {
      const preset = consumeTradePreset();
      if (preset) {
        setSymbol(preset.symbol);
        if (preset.side) setSide(preset.side);
        if (preset.stopLoss) {
          setStopLossText(String(preset.stopLoss));
          setShowSlTp(true);
        }
        if (preset.takeProfit) {
          setTakeProfitText(String(preset.takeProfit));
          setShowSlTp(true);
        }
        if (preset.limitPrice) {
          setOrderType('LIMIT');
          setLimitPriceText(String(preset.limitPrice));
        }
        setPresetSource(preset.sourceLabel || null);
      } else if (route.params?.symbol && route.params.symbol !== symbol) {
        setSymbol(route.params.symbol);
      }

      void getPositions(0)
        .then(setPositions)
        .catch(() => {});
      void getWalletDeck()
        .then(setWalletDeck)
        .catch(() => {});
    }, [consumeTradePreset, route.params?.symbol, tradePreset])
  );

  const liveQuote = quotes[symbol];
  const livePrice = liveQuote?.price ?? orderBook?.lastPrice ?? 0;
  const pct = liveQuote?.changePercent ?? liveQuote?.change24hPct ?? 0;
  const positive = pct >= 0;

  // Stabilise le prix du ticket pour éviter les sursauts / re-validations chaque seconde
  useEffect(() => {
    setLockedPrice(livePrice);
  }, [symbol]);

  useEffect(() => {
    if (livePrice <= 0) return;
    if (lockedPrice <= 0 || Math.abs(livePrice - lockedPrice) / lockedPrice > 0.015) {
      setLockedPrice(livePrice);
    }
  }, [livePrice, lockedPrice]);

  const assetClass = useMemo(() => resolveWalletAssetClass(symbol), [symbol]);
  const activeWalletCard = useMemo(
    () => walletDeck?.cards.find((c) => c.assetClass === assetClass) || null,
    [walletDeck, assetClass]
  );

  const ownedPosition = useMemo(
    () => positions.find((p) => p.symbol.toUpperCase() === symbol.toUpperCase()) || null,
    [positions, symbol]
  );

  // Charge bougies à chaque changement d'actif ou timeframe (cache RAM 60s = 0 ms au retour)
  const loadChartData = useCallback(async () => {
    const cached = getCachedSync<CandleItem[]>(`candles:${symbol}:${resolution}`, 60_000);
    if (cached && cached.length > 0) {
      setCandles(cached);
      setCandlesLoading(false);
      return;
    }
    setCandlesLoading(true);
    try {
      const cData = await getCandles(symbol, resolution, false).catch(() => [] as CandleItem[]);
      setCandles(cData);
    } finally {
      setCandlesLoading(false);
    }
  }, [symbol, resolution]);

  useEffect(() => {
    void loadChartData();
  }, [loadChartData]);

  useEffect(() => {
    if (!showOrderBook) return;
    void getOrderBook(symbol).then(setOrderBook).catch(() => {});
  }, [showOrderBook, symbol]);

  const parsedLimit = parseFloat(limitPriceText.replace(',', '.')) || 0;
  const parsedSL = parseFloat(stopLossText.replace(',', '.')) || null;
  const parsedTP = parseFloat(takeProfitText.replace(',', '.')) || null;
  const ticketRefPrice = orderType === 'LIMIT' && parsedLimit > 0 ? parsedLimit : lockedPrice || livePrice;
  const parsedUsdInput = parseFloat(usdAmountText.replace(',', '.')) || 0;
  const rawQtyInput = parseFloat(quantityText.replace(',', '.')) || 0;

  const parsedQty = useMemo(() => {
    if (inputMode === 'QTY') return rawQtyInput;
    if (parsedUsdInput <= 0 || ticketRefPrice <= 0) return 0;
    const q = parsedUsdInput / ticketRefPrice;
    const dec = ticketRefPrice > 1000 ? 6 : ticketRefPrice > 50 ? 4 : 2;
    return Number(q.toFixed(dec));
  }, [inputMode, rawQtyInput, parsedUsdInput, ticketRefPrice]);

  const estimatedNotional = inputMode === 'USD' ? parsedUsdInput : parsedQty * ticketRefPrice;

  const cardAvailableCash = activeWalletCard?.allocatedCash ?? 0;
  const freeLiquidityCash = walletDeck?.freeLiquidityCash ?? summary?.cash ?? 0;
  const cardDeficit =
    side === 'BUY' && walletDeck && estimatedNotional > cardAvailableCash
      ? Math.max(0, estimatedNotional - cardAvailableCash)
      : 0;
  const suggestedTopUp = useMemo(() => {
    if (cardDeficit <= 0) return 0;
    const rounded = Math.ceil((cardDeficit + 100) / 500) * 500;
    const maxCap = activeWalletCard
      ? Math.min(freeLiquidityCash, activeWalletCard.maxFundableNow || freeLiquidityCash)
      : freeLiquidityCash;
    return Math.max(0, Math.min(rounded, Math.floor(maxCap)));
  }, [cardDeficit, activeWalletCard, freeLiquidityCash]);

  // Vérification Pre-Trade Risk calme (NE se relance PLUS à chaque tick de 1 seconde !)
  useEffect(() => {
    if (parsedQty <= 0 || ticketRefPrice <= 0) {
      setRiskCheck(null);
      return;
    }
    const timer = setTimeout(() => {
      void assessPreTradeRisk({
        symbol,
        side,
        quantity: parsedQty,
        price: ticketRefPrice,
        stopLoss: parsedSL,
        takeProfit: parsedTP,
      })
        .then(setRiskCheck)
        .catch(() => setRiskCheck(null));
    }, 450);
    return () => clearTimeout(timer);
  }, [symbol, side, parsedQty, ticketRefPrice, parsedSL, parsedTP, cardAvailableCash]);

  // Alimentation 1-Tap de la carte dédiée directement depuis le ticket d'achat
  const handleQuickFundCard = async () => {
    const amountToFund = suggestedTopUp > 0 ? suggestedTopUp : Math.min(5000, Math.floor(freeLiquidityCash));
    if (amountToFund <= 0) return;
    setFundingCard(true);
    setFeedback(null);
    try {
      let targetCardId = activeWalletCard?.id;
      if (!targetCardId) {
        const createdDeck = await createWalletCard(assetClass);
        setWalletDeck(createdDeck);
        targetCardId = createdDeck.cards.find((c) => c.assetClass === assetClass)?.id;
      }
      if (!targetCardId) throw new Error('Impossible de créer la carte pour cette classe d’actifs.');
      const updatedDeck = await fundWalletCard(targetCardId, amountToFund, 'FROM_LIQUIDITY');
      setWalletDeck(updatedDeck);
      await hapticSuccess();
      setFeedback({
        ok: true,
        text: `Carte alimentée de +${formatCurrency(amountToFund)} ! Vous pouvez confirmer votre achat.`,
      });
    } catch (err) {
      await hapticError();
      setFeedback({ ok: false, text: extractApiError(err, 'Alimentation de la carte refusée.') });
    } finally {
      setFundingCard(false);
    }
  };

  // Boutons rapides (USD fixes en mode Montant, ou % en mode Quantité / Vente)
  const applyQuickPreset = (val: number, isRatio: boolean) => {
    void hapticTap();
    if (side === 'BUY' && inputMode === 'USD') {
      if (!isRatio) {
        setUsdAmountText(String(val));
      } else {
        const budget = (cardAvailableCash > 0 ? cardAvailableCash : freeLiquidityCash) * val * 0.99;
        setUsdAmountText(Math.max(10, Math.floor(budget)).toString());
      }
      return;
    }
    if (side === 'BUY') {
      const cash = cardAvailableCash > 0 ? cardAvailableCash : freeLiquidityCash;
      if (cash <= 0 || ticketRefPrice <= 0) return;
      const budget = cash * val * 0.995;
      const qty = budget / ticketRefPrice;
      const decimals = ticketRefPrice > 1000 ? 4 : ticketRefPrice > 50 ? 2 : 1;
      setQuantityText(Math.max(0.0001, Number(qty.toFixed(decimals))).toString());
    } else {
      const owned = ownedPosition?.quantity ?? 0;
      if (owned <= 0) return;
      const qty = owned * val;
      if (inputMode === 'USD' && ticketRefPrice > 0) {
        setUsdAmountText(Math.max(1, Number((qty * ticketRefPrice).toFixed(2))).toString());
      } else {
        setQuantityText(Number(qty.toFixed(4)).toString());
      }
    }
  };

  const handleSubmitOrder = async () => {
    setFeedback(null);
    if (parsedQty <= 0) {
      setFeedback({ ok: false, text: 'Saisissez un montant ou une quantité valide (> 0).' });
      await hapticError();
      return;
    }
    if (orderType === 'LIMIT' && parsedLimit <= 0) {
      setFeedback({ ok: false, text: 'Saisissez un prix limite valide.' });
      await hapticError();
      return;
    }

    // Garde biométrique mobile exclusive sur gros ordres (>= $5,000)
    if (biometricTradeGuard && estimatedNotional >= 5000) {
      const ok = await authenticateWithBiometrics(
        `Confirmer ${side === 'BUY' ? 'l’achat' : 'la vente'} de ${formatCurrency(estimatedNotional)}`
      );
      if (!ok) {
        setFeedback({ ok: false, text: 'Authentification biométrique annulée.' });
        await hapticError();
        return;
      }
    }

    await hapticImpact('medium');
    setSubmitting(true);
    try {
      const fill = await placeOrder({
        symbol,
        side,
        quantity: parsedQty,
        orderType,
        limitPrice: orderType === 'LIMIT' ? parsedLimit : null,
        stopLoss: parsedSL,
        takeProfit: parsedTP,
      });

      await hapticSuccess();
      const actionLabel = side === 'BUY' ? 'Achat' : 'Vente';
      const detail =
        fill.status === 'PENDING'
          ? `Ordre limite placé (${formatQuantity(parsedQty)} ${formatDisplaySymbol(symbol)} @ ${formatPrice(parsedLimit)})`
          : `${actionLabel} exécuté : ${formatQuantity(fill.quantity)} ${formatDisplaySymbol(fill.symbol)} @ ${formatPrice(fill.price)}`;

      setFeedback({ ok: true, text: detail });
      setPresetSource(null);
      await Promise.all([
        refreshMarketAndPortfolio(),
        getPositions(0).then(setPositions).catch(() => {}),
        getWalletDeck().then(setWalletDeck).catch(() => {}),
      ]);
    } catch (err) {
      await hapticError();
      const msg = extractApiError(err, 'Ordre refusé par le moteur.');
      const isStale = /stale/i.test(msg);
      setFeedback({
        ok: false,
        text: isStale
          ? 'Le flux temps réel de cet actif vient de se reconnecter. Passez en ordre Limite au cours affiché ou réessayez dans quelques secondes.'
          : msg,
        staleHint: isStale,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSavePriceAlert = async () => {
    const target = parseFloat(alertTargetText.replace(',', '.'));
    if (!target || target <= 0) {
      await hapticError();
      return;
    }
    await addPriceAlert(symbol, target, alertDirection);
    setAlertModalOpen(false);
    setAlertTargetText('');
    setFeedback({
      ok: true,
      text: `Alerte Push créée : ${formatDisplaySymbol(symbol)} ${alertDirection === 'ABOVE' ? '≥' : '≤'} ${formatPrice(target)}`,
    });
  };

  const allSymbols = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    return Object.values(quotes)
      .filter((item) => {
        if (!q) return true;
        return (
          item.symbol.toLowerCase().includes(q) ||
          formatDisplaySymbol(item.symbol).toLowerCase().includes(q) ||
          getAssetName(item.symbol).toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.symbol.localeCompare(b.symbol));
  }, [quotes, pickerSearch]);

  return (
    <View style={[styles.root, { backgroundColor: colors.surface0 }]}>
      <AmbientBackground />
      <SafeAreaView style={styles.flex} edges={['top']}>
        <ServerStatusBanner serverWaking={serverWaking} />

        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            contentContainerStyle={styles.scroll}
            keyboardShouldPersistTaps="handled"
          >
            {/* Header Actif + Sélecteur + Bouton Alerte Push */}
            <View style={styles.topRow}>
              <Pressable
                style={[
                  styles.symbolSelector,
                  { backgroundColor: colors.surface1, borderColor: colors.borderSubtle },
                ]}
                onPress={() => {
                  void hapticTap();
                  setPickerOpen(true);
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <AssetAvatar symbol={symbol} size={36} />
                  <View>
                    <View style={styles.symHeadRow}>
                      <Text style={[styles.symTitle, { color: colors.textPrimary }]}>
                        {formatDisplaySymbol(symbol)}
                      </Text>
                      <Ionicons name="chevron-down" size={17} color={colors.accent} />
                    </View>
                    <Text style={[styles.symSub, { color: colors.textTertiary }]}>
                      {getAssetName(symbol)}
                    </Text>
                  </View>
                </View>
              </Pressable>

              <View style={styles.rightPriceGroup}>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={[styles.bigPrice, { color: colors.textPrimary }]}>
                    {formatPrice(livePrice)}
                  </Text>
                  <Text
                    style={[
                      styles.bigPct,
                      { color: positive ? Colors.bull : Colors.bear },
                    ]}
                  >
                    {formatPercent(pct)}
                  </Text>
                </View>

                <Pressable
                  style={styles.bellBtn}
                  onPress={() => {
                    void hapticTap();
                    setAlertTargetText(livePrice ? livePrice.toFixed(2) : '');
                    setAlertDirection('ABOVE');
                    setAlertModalOpen(true);
                  }}
                >
                  <Ionicons name="notifications-outline" size={20} color={Colors.accent} />
                </Pressable>
              </View>
            </View>

            {/* Badge Signal IA pré-rempli */}
            {presetSource ? (
              <View style={styles.presetBanner}>
                <Ionicons name="sparkles" size={14} color={Colors.accent} />
                <Text style={styles.presetText}>
                  Ticket pré-rempli depuis {presetSource} (SL & TP1 prêts)
                </Text>
              </View>
            ) : null}

            {/* Carte Graphique Tactile */}
            <GlassCard padding={12}>
              <View style={styles.chartControls}>
                <View style={styles.tfRow}>
                  {RESOLUTIONS.map((r) => {
                    const active = resolution === r.key;
                    return (
                      <Pressable
                        key={r.key}
                        style={[styles.tfBtn, active && styles.tfBtnActive]}
                        onPress={() => {
                          void hapticTap();
                          setResolution(r.key);
                        }}
                      >
                        <Text style={[styles.tfText, active && styles.tfTextActive]}>
                          {r.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <View style={styles.modeToggle}>
                  <Pressable
                    style={[styles.modeBtn, chartMode === 'candles' && styles.modeBtnActive]}
                    onPress={() => {
                      void hapticTap();
                      setChartMode('candles');
                    }}
                  >
                    <Ionicons
                      name="bar-chart-outline"
                      size={14}
                      color={chartMode === 'candles' ? Colors.accent : Colors.textMuted}
                    />
                  </Pressable>
                  <Pressable
                    style={[styles.modeBtn, chartMode === 'line' && styles.modeBtnActive]}
                    onPress={() => {
                      void hapticTap();
                      setChartMode('line');
                    }}
                  >
                    <Ionicons
                      name="analytics-outline"
                      size={14}
                      color={chartMode === 'line' ? Colors.accent : Colors.textMuted}
                    />
                  </Pressable>
                </View>
              </View>

              <InteractiveChart
                candles={candles}
                mode={chartMode}
                loading={candlesLoading}
                livePrice={livePrice}
                stopLoss={parsedSL}
                takeProfit={parsedTP}
                height={205}
              />
            </GlassCard>

            {/* Ticket d'Ordre Rapide 1-Tap */}
            <GlassCard accentBar elevated padding={15}>
              {/* Toggle BUY / SELL */}
              <View style={styles.sideToggle}>
                <Pressable
                  style={[styles.sideBtn, side === 'BUY' && styles.sideBuyActive]}
                  onPress={() => {
                    void hapticTap();
                    setSide('BUY');
                  }}
                >
                  <Text
                    style={[
                      styles.sideText,
                      side === 'BUY' && { color: Colors.bull },
                    ]}
                  >
                    ACHETER
                  </Text>
                </Pressable>
                <Pressable
                  style={[styles.sideBtn, side === 'SELL' && styles.sideSellActive]}
                  onPress={() => {
                    void hapticTap();
                    setSide('SELL');
                  }}
                >
                  <Text
                    style={[
                      styles.sideText,
                      side === 'SELL' && { color: Colors.bear },
                    ]}
                  >
                    VENDRE
                  </Text>
                </Pressable>
              </View>

              {/* Type MARKET / LIMIT + solde dispo */}
              <View style={styles.typeRow}>
                <View style={styles.typeToggle}>
                  {(['MARKET', 'LIMIT'] as const).map((t) => (
                    <Pressable
                      key={t}
                      style={[styles.typePill, orderType === t && styles.typePillActive]}
                      onPress={() => {
                        void hapticTap();
                        setOrderType(t);
                        if (t === 'LIMIT' && !limitPriceText && livePrice > 0) {
                          setLimitPriceText(livePrice.toFixed(2));
                        }
                      }}
                    >
                      <Text
                        style={[
                          styles.typePillText,
                          orderType === t && { color: Colors.accent },
                        ]}
                      >
                        {t === 'MARKET' ? 'Au marché' : 'Limite'}
                      </Text>
                    </Pressable>
                  ))}
                </View>

                <Text style={styles.availText}>
                  {side === 'BUY'
                    ? `${activeWalletCard ? activeWalletCard.cardLabel : 'Carte'} : ${maskValue(formatCurrency(cardAvailableCash))}`
                    : `Détenu : ${formatQuantity(ownedPosition?.quantity ?? 0)}`}
                </Text>
              </View>

              {/* Bandeau Carte Wallet + Alimentation 1-Tap si solde carte insuffisant */}
              {side === 'BUY' && cardDeficit > 0 && freeLiquidityCash > 0 ? (
                <Pressable
                  style={styles.fundBanner}
                  disabled={fundingCard}
                  onPress={() => void handleQuickFundCard()}
                >
                  <Ionicons name="flash" size={16} color="#FFFFFF" />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.fundBannerTitle}>
                      {fundingCard
                        ? 'Transfert vers votre carte...'
                        : `Alimenter « ${activeWalletCard?.cardLabel || assetClass} » (+${formatCurrency(suggestedTopUp || 5000)})`}
                    </Text>
                    <Text style={styles.fundBannerSub}>
                      Liquidité libre disponible : {maskValue(formatCurrency(freeLiquidityCash))} · 1 tap
                    </Text>
                  </View>
                  <Ionicons name="arrow-forward-circle" size={20} color="#FFFFFF" />
                </Pressable>
              ) : null}

              {/* Champ Prix Limite si LIMIT */}
              {orderType === 'LIMIT' ? (
                <View style={styles.fieldWrap}>
                  <Text style={styles.fieldLabel}>Prix limite ($)</Text>
                  <TextInput
                    style={styles.numInput}
                    value={limitPriceText}
                    onChangeText={setLimitPriceText}
                    keyboardType="decimal-pad"
                    placeholder={livePrice ? livePrice.toFixed(2) : '0.00'}
                    placeholderTextColor={Colors.textMuted}
                  />
                </View>
              ) : null}

              {/* Montant ($) par défaut OU Quantité + Prix verrouillé stable */}
              <View style={styles.fieldWrap}>
                <View style={styles.qtyHead}>
                  <View style={styles.modeSwitchRow}>
                    {(['USD', 'QTY'] as const).map((m) => (
                      <Pressable
                        key={m}
                        style={[styles.miniModePill, inputMode === m && styles.miniModeActive]}
                        onPress={() => {
                          void hapticTap();
                          setInputMode(m);
                        }}
                      >
                        <Text
                          style={[
                            styles.miniModeTxt,
                            inputMode === m && { color: '#FFFFFF' },
                          ]}
                        >
                          {m === 'USD' ? 'Montant ($)' : 'Quantité'}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                  <Pressable
                    style={styles.refPricePill}
                    onPress={() => {
                      void hapticTap();
                      setLockedPrice(livePrice);
                    }}
                  >
                    <Ionicons name="lock-closed-outline" size={11} color={Colors.accent} />
                    <Text style={styles.notionalLabel}>
                      {inputMode === 'USD'
                        ? `≈ ${formatQuantity(parsedQty)} ${formatDisplaySymbol(symbol).replace(/\/USDT$/i, '')}`
                        : `≈ ${formatCurrency(estimatedNotional)}`}
                    </Text>
                  </Pressable>
                </View>

                <TextInput
                  style={styles.numInput}
                  value={inputMode === 'USD' ? usdAmountText : quantityText}
                  onChangeText={inputMode === 'USD' ? setUsdAmountText : setQuantityText}
                  keyboardType="decimal-pad"
                  placeholder={inputMode === 'USD' ? '1000' : '0.05'}
                  placeholderTextColor={Colors.textMuted}
                />

                <View style={styles.pctChipsRow}>
                  {(side === 'BUY' && inputMode === 'USD'
                    ? [
                        { v: 500, isRatio: false, lbl: '$500' },
                        { v: 1000, isRatio: false, lbl: '$1k' },
                        { v: 2500, isRatio: false, lbl: '$2.5k' },
                        { v: 5000, isRatio: false, lbl: '$5k' },
                        { v: 1, isRatio: true, lbl: 'MAX' },
                      ]
                    : [
                        { v: 0.1, isRatio: true, lbl: '10%' },
                        { v: 0.25, isRatio: true, lbl: '25%' },
                        { v: 0.5, isRatio: true, lbl: '50%' },
                        { v: 1, isRatio: true, lbl: 'MAX' },
                      ]
                  ).map((item) => (
                    <Pressable
                      key={item.lbl}
                      style={styles.pctChip}
                      onPress={() => applyQuickPreset(item.v, item.isRatio)}
                    >
                      <Text style={styles.pctChipText}>{item.lbl}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>

              {/* Stop-Loss / Take-Profit repliable */}
              <Pressable
                style={styles.slTpToggle}
                onPress={() => {
                  void hapticTap();
                  setShowSlTp((v) => !v);
                }}
              >
                <Ionicons
                  name={showSlTp ? 'chevron-up' : 'shield-outline'}
                  size={15}
                  color={Colors.accent}
                />
                <Text style={styles.slTpToggleText}>
                  {showSlTp ? 'Masquer Stop-Loss / Take-Profit' : 'Ajouter Stop-Loss / Take-Profit'}
                </Text>
              </Pressable>

              {showSlTp ? (
                <View style={styles.slTpGrid}>
                  <View style={styles.slTpCol}>
                    <Text style={[styles.fieldLabel, { color: Colors.bear }]}>Stop-Loss ($)</Text>
                    <TextInput
                      style={[styles.numInput, { borderColor: Colors.bearBorder }]}
                      value={stopLossText}
                      onChangeText={setStopLossText}
                      keyboardType="decimal-pad"
                      placeholder="Optionnel"
                      placeholderTextColor={Colors.textMuted}
                    />
                  </View>
                  <View style={styles.slTpCol}>
                    <Text style={[styles.fieldLabel, { color: Colors.bull }]}>Take-Profit ($)</Text>
                    <TextInput
                      style={[styles.numInput, { borderColor: Colors.bullBorder }]}
                      value={takeProfitText}
                      onChangeText={setTakeProfitText}
                      keyboardType="decimal-pad"
                      placeholder="Optionnel"
                      placeholderTextColor={Colors.textMuted}
                    />
                  </View>
                </View>
              ) : null}

              {/* Contrôle Pre-Trade Risk temps réel */}
              {riskCheck ? (
                <View
                  style={[
                    styles.riskPill,
                    riskCheck.decision === 'APPROVED'
                      ? styles.riskOk
                      : riskCheck.decision === 'WARNING'
                        ? styles.riskWarn
                        : styles.riskErr,
                  ]}
                >
                  <Ionicons
                    name={
                      riskCheck.decision === 'APPROVED'
                        ? 'shield-checkmark'
                        : riskCheck.decision === 'WARNING'
                          ? 'alert-circle'
                          : 'close-circle'
                    }
                    size={15}
                    color={
                      riskCheck.decision === 'APPROVED'
                        ? Colors.bull
                        : riskCheck.decision === 'WARNING'
                          ? Colors.warn
                          : Colors.bear
                    }
                  />
                  <Text style={styles.riskText} numberOfLines={2}>
                    {riskCheck.decision === 'APPROVED'
                      ? `Risque validé · Exposition actif ${riskCheck.newAssetExposurePct.toFixed(1)}%`
                      : riskCheck.rejections[0] ||
                        riskCheck.warnings[0] ||
                        'Vérifiez la taille de position'}
                  </Text>
                </View>
              ) : null}

              {/* Retour d'exécution */}
              {feedback ? (
                <View
                  style={[
                    styles.feedbackBox,
                    feedback.ok ? styles.feedbackOk : styles.feedbackErr,
                  ]}
                >
                  <Ionicons
                    name={feedback.ok ? 'checkmark-circle' : 'alert-circle'}
                    size={16}
                    color={feedback.ok ? Colors.bull : Colors.bear}
                  />
                  <View style={{ flex: 1, gap: 6 }}>
                    <Text
                      style={[
                        styles.feedbackText,
                        { color: feedback.ok ? Colors.bull : Colors.bear },
                      ]}
                    >
                      {feedback.text}
                    </Text>
                    {feedback.staleHint && livePrice > 0 ? (
                      <Pressable
                        style={styles.limitFallbackBtn}
                        onPress={() => {
                          void hapticTap();
                          setOrderType('LIMIT');
                          setLimitPriceText(livePrice.toFixed(livePrice > 100 ? 2 : 4));
                          setFeedback(null);
                        }}
                      >
                        <Text style={styles.limitFallbackTxt}>
                          Passer en Ordre Limite @ {formatPrice(livePrice)}
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                </View>
              ) : null}

              {/* Bouton Exécution Principal */}
              <Pressable
                style={[styles.execBtn, submitting && { opacity: 0.7 }]}
                disabled={submitting}
                onPress={() => void handleSubmitOrder()}
              >
                <LinearGradient
                  colors={
                    side === 'BUY' ? [...Gradients.bullAction] : [...Gradients.bearAction]
                  }
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.execGrad}
                >
                  {submitting ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.execText}>
                      {side === 'BUY' ? 'ACHETER' : 'VENDRE'} {formatDisplaySymbol(symbol)} ·{' '}
                      {formatCurrency(estimatedNotional)}
                    </Text>
                  )}
                </LinearGradient>
              </Pressable>

              <Text style={styles.simDisclaimer}>
                Capital virtuel uniquement · Simulation pédagogique, pas un conseil en investissement.
              </Text>
            </GlassCard>

            {/* Carnet d'ordres (Order Book) chargé à la demande */}
            <GlassCard padding={12}>
              <Pressable
                style={styles.obHeader}
                onPress={() => {
                  void hapticTap();
                  setShowOrderBook((v) => !v);
                }}
              >
                <Text style={styles.obTitle}>
                  Carnet d'ordres{orderBook ? ` · Spread ${orderBook.spreadPercentage.toFixed(3)}%` : ''}
                </Text>
                <Ionicons
                  name={showOrderBook ? 'chevron-up' : 'chevron-down'}
                  size={16}
                  color={Colors.textTertiary}
                />
              </Pressable>

              {showOrderBook && orderBook ? (
                <View style={styles.obGrid}>
                  <View style={styles.obCol}>
                    <Text style={[styles.obColTitle, { color: Colors.bull }]}>ACHETEURS (BID)</Text>
                    {orderBook.bids.slice(0, 5).map((b, i) => (
                      <View key={i} style={styles.obRow}>
                        <Text style={[styles.obPrice, { color: Colors.bull }]}>
                          {formatPrice(b.price)}
                        </Text>
                        <Text style={styles.obQty}>{formatQuantity(b.quantity)}</Text>
                      </View>
                    ))}
                  </View>
                  <View style={styles.obCol}>
                    <Text style={[styles.obColTitle, { color: Colors.bear }]}>VENDEURS (ASK)</Text>
                    {orderBook.asks.slice(0, 5).map((a, i) => (
                      <View key={i} style={styles.obRow}>
                        <Text style={[styles.obPrice, { color: Colors.bear }]}>
                          {formatPrice(a.price)}
                        </Text>
                        <Text style={styles.obQty}>{formatQuantity(a.quantity)}</Text>
                      </View>
                    ))}
                  </View>
                </View>
              ) : null}
            </GlassCard>
          </ScrollView>
        </KeyboardAvoidingView>

        {/* Modale Sélecteur d'Actif */}
        <Modal
          visible={pickerOpen}
          animationType="slide"
          transparent
          onRequestClose={() => setPickerOpen(false)}
        >
          <View style={styles.modalBackdrop}>
            <View style={styles.modalSheet}>
              <View style={styles.modalHead}>
                <Text style={styles.modalTitle}>Choisir un actif</Text>
                <Pressable onPress={() => setPickerOpen(false)} hitSlop={10}>
                  <Ionicons name="close" size={22} color={Colors.textPrimary} />
                </Pressable>
              </View>
              <TextInput
                style={styles.modalSearch}
                value={pickerSearch}
                onChangeText={setPickerSearch}
                placeholder="Filtrer (BTC, ETH, AAPL, NVDA...)"
                placeholderTextColor={Colors.textMuted}
                autoCapitalize="characters"
              />
              <FlatList
                data={allSymbols}
                keyExtractor={(item) => item.symbol}
                renderItem={({ item }) => (
                  <Pressable
                    style={styles.pickerRow}
                    onPress={() => {
                      void hapticTap();
                      setSymbol(item.symbol);
                      setPresetSource(null);
                      setPickerOpen(false);
                      setPickerSearch('');
                    }}
                  >
                    <View>
                      <Text style={styles.pickerSym}>{formatDisplaySymbol(item.symbol)}</Text>
                      <Text style={styles.pickerName}>{getAssetName(item.symbol)}</Text>
                    </View>
                    <Text style={styles.pickerPrice}>{formatPrice(item.price)}</Text>
                  </Pressable>
                )}
              />
            </View>
          </View>
        </Modal>

        {/* Modale Créer Alerte Prix Push */}
        <Modal
          visible={alertModalOpen}
          animationType="fade"
          transparent
          onRequestClose={() => setAlertModalOpen(false)}
        >
          <View style={styles.modalBackdropCenter}>
            <View style={styles.alertCard}>
              <View style={styles.modalHead}>
                <Text style={styles.modalTitle}>
                  Alerte Push · {formatDisplaySymbol(symbol)}
                </Text>
                <Pressable onPress={() => setAlertModalOpen(false)}>
                  <Ionicons name="close" size={20} color={Colors.textPrimary} />
                </Pressable>
              </View>
              <Text style={styles.alertSub}>
                Cours actuel : {formatPrice(livePrice)}. Recevez une notification sur votre téléphone dès que le seuil est touché.
              </Text>

              <View style={styles.sideToggle}>
                <Pressable
                  style={[styles.sideBtn, alertDirection === 'ABOVE' && styles.sideBuyActive]}
                  onPress={() => setAlertDirection('ABOVE')}
                >
                  <Text
                    style={[
                      styles.sideText,
                      alertDirection === 'ABOVE' && { color: Colors.bull },
                    ]}
                  >
                    Passe au-dessus (≥)
                  </Text>
                </Pressable>
                <Pressable
                  style={[styles.sideBtn, alertDirection === 'BELOW' && styles.sideSellActive]}
                  onPress={() => setAlertDirection('BELOW')}
                >
                  <Text
                    style={[
                      styles.sideText,
                      alertDirection === 'BELOW' && { color: Colors.bear },
                    ]}
                  >
                    Passe en dessous (≤)
                  </Text>
                </Pressable>
              </View>

              <Text style={[styles.fieldLabel, { marginTop: 12 }]}>Prix cible ($)</Text>
              <TextInput
                style={styles.numInput}
                value={alertTargetText}
                onChangeText={setAlertTargetText}
                keyboardType="decimal-pad"
                placeholder="ex: 95000"
                placeholderTextColor={Colors.textMuted}
              />

              <Pressable
                style={styles.alertSaveBtn}
                onPress={() => void handleSavePriceAlert()}
              >
                <Ionicons name="notifications" size={16} color={Colors.surface0} />
                <Text style={styles.alertSaveText}>Activer l'alerte Push</Text>
              </Pressable>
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
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  symbolSelector: {
    backgroundColor: Colors.surface1,
    borderWidth: 1,
    borderColor: Colors.borderGlass,
    borderRadius: Radii.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  symHeadRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  symTitle: { fontSize: 17, fontWeight: '900', color: Colors.textPrimary },
  symSub: { fontSize: 11, color: Colors.textTertiary },
  rightPriceGroup: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  bigPrice: {
    fontSize: 18,
    fontWeight: '900',
    color: Colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  bigPct: { fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'] },
  bellBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: Colors.accentSoft,
    borderWidth: 1,
    borderColor: Colors.accentBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  presetBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: Colors.accentSoft,
    borderWidth: 1,
    borderColor: Colors.accentBorder,
    borderRadius: Radii.sm,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  presetText: { flex: 1, fontSize: 11.5, fontWeight: '700', color: Colors.accent },
  chartControls: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  tfRow: { flexDirection: 'row', gap: 5 },
  tfBtn: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: Colors.surface0,
  },
  tfBtnActive: {
    backgroundColor: Colors.accentSoft,
    borderWidth: 1,
    borderColor: Colors.accentBorder,
  },
  tfText: { fontSize: 11.5, fontWeight: '700', color: Colors.textMuted },
  tfTextActive: { color: Colors.accent },
  modeToggle: {
    flexDirection: 'row',
    gap: 4,
    backgroundColor: Colors.surface0,
    padding: 3,
    borderRadius: 9,
  },
  modeBtn: { padding: 5, borderRadius: 6 },
  modeBtnActive: { backgroundColor: Colors.surface3 },
  sideToggle: {
    flexDirection: 'row',
    backgroundColor: Colors.surface0,
    borderRadius: Radii.md,
    padding: 4,
    gap: 6,
  },
  sideBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: Radii.sm,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  sideBuyActive: { backgroundColor: Colors.bullSoft, borderColor: Colors.bullBorder },
  sideSellActive: { backgroundColor: Colors.bearSoft, borderColor: Colors.bearBorder },
  sideText: { fontSize: 13, fontWeight: '800', color: Colors.textTertiary },
  typeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 12,
  },
  typeToggle: { flexDirection: 'row', gap: 6 },
  typePill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radii.pill,
    backgroundColor: Colors.surface0,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
  },
  fundBanner: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Colors.accent2,
    borderRadius: 14,
    paddingHorizontal: 13,
    paddingVertical: 11,
  },
  fundBannerTitle: { fontSize: 12.5, fontWeight: '800', color: '#FFFFFF' },
  fundBannerSub: { fontSize: 11, color: 'rgba(255,255,255,0.82)', marginTop: 1 },
  modeSwitchRow: { flexDirection: 'row', gap: 6 },
  miniModePill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radii.pill,
    backgroundColor: Colors.surface0,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
  },
  miniModeActive: { backgroundColor: Colors.accent, borderColor: Colors.accent },
  miniModeTxt: { fontSize: 11, fontWeight: '800', color: Colors.textTertiary },
  refPricePill: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  limitFallbackBtn: {
    alignSelf: 'flex-start',
    backgroundColor: Colors.accent,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: Radii.pill,
  },
  limitFallbackTxt: { fontSize: 11.5, fontWeight: '800', color: '#FFFFFF' },
  typePillActive: { borderColor: Colors.accentBorder, backgroundColor: Colors.accentSoft },
  typePillText: { fontSize: 11.5, fontWeight: '700', color: Colors.textTertiary },
  availText: { fontSize: 11.5, color: Colors.textSecondary, fontWeight: '600' },
  fieldWrap: { marginTop: 12 },
  qtyHead: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  fieldLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.textSecondary,
    textTransform: 'uppercase',
    marginBottom: 5,
  },
  notionalLabel: {
    fontSize: 12,
    fontWeight: '800',
    color: Colors.accent,
    fontVariant: ['tabular-nums'],
  },
  numInput: {
    backgroundColor: Colors.surface0,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    borderRadius: Radii.md,
    paddingHorizontal: 12,
    height: 46,
    color: Colors.textPrimary,
    fontSize: 15,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  pctChipsRow: { flexDirection: 'row', gap: 7, marginTop: 8 },
  pctChip: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 9,
    backgroundColor: Colors.surface3,
    alignItems: 'center',
  },
  pctChipText: { fontSize: 11.5, fontWeight: '800', color: Colors.textSecondary },
  slTpToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 12,
    paddingVertical: 4,
  },
  slTpToggleText: { fontSize: 12, fontWeight: '700', color: Colors.accent },
  slTpGrid: { flexDirection: 'row', gap: 10, marginTop: 8 },
  slTpCol: { flex: 1 },
  riskPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: Radii.sm,
    borderWidth: 1,
  },
  riskOk: { backgroundColor: Colors.bullSoft, borderColor: Colors.bullBorder },
  riskWarn: { backgroundColor: Colors.warnSoft, borderColor: Colors.warnBorder },
  riskErr: { backgroundColor: Colors.bearSoft, borderColor: Colors.bearBorder },
  riskText: { flex: 1, fontSize: 11.5, color: Colors.textPrimary, fontWeight: '600' },
  feedbackBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
    padding: 10,
    borderRadius: Radii.sm,
    borderWidth: 1,
  },
  feedbackOk: { backgroundColor: Colors.bullSoft, borderColor: Colors.bullBorder },
  feedbackErr: { backgroundColor: Colors.bearSoft, borderColor: Colors.bearBorder },
  feedbackText: { flex: 1, fontSize: 12, fontWeight: '700' },
  execBtn: { marginTop: 14, borderRadius: Radii.md, overflow: 'hidden' },
  execGrad: { height: 52, alignItems: 'center', justifyContent: 'center' },
  execText: { color: '#FFFFFF', fontSize: 14.5, fontWeight: '900', letterSpacing: 0.3 },
  obHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  obTitle: { fontSize: 12.5, fontWeight: '700', color: Colors.textSecondary },
  obGrid: { flexDirection: 'row', gap: 14, marginTop: 12 },
  obCol: { flex: 1, gap: 5 },
  obColTitle: { fontSize: 10, fontWeight: '800', marginBottom: 2 },
  obRow: { flexDirection: 'row', justifyContent: 'space-between' },
  obPrice: { fontSize: 11.5, fontWeight: '700', fontVariant: ['tabular-nums'] },
  obQty: { fontSize: 11.5, color: Colors.textTertiary, fontVariant: ['tabular-nums'] },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    maxHeight: '75%',
    backgroundColor: Colors.surface1,
    borderTopLeftRadius: Radii.xl,
    borderTopRightRadius: Radii.xl,
    padding: 18,
    borderTopWidth: 1,
    borderColor: Colors.borderGlass,
  },
  modalBackdropCenter: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'center',
    padding: 20,
  },
  alertCard: {
    backgroundColor: Colors.surface1,
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: Colors.accentBorder,
    padding: 18,
  },
  modalHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  modalTitle: { fontSize: 16, fontWeight: '800', color: Colors.textPrimary },
  alertSub: { fontSize: 12, color: Colors.textTertiary, marginBottom: 14, lineHeight: 17 },
  modalSearch: {
    backgroundColor: Colors.surface0,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    borderRadius: Radii.md,
    paddingHorizontal: 12,
    height: 44,
    color: Colors.textPrimary,
    marginBottom: 10,
  },
  pickerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderSubtle,
  },
  pickerSym: { fontSize: 14.5, fontWeight: '800', color: Colors.textPrimary },
  pickerName: { fontSize: 11.5, color: Colors.textTertiary },
  pickerPrice: { fontSize: 14, fontWeight: '800', color: Colors.accent },
  alertSaveBtn: {
    marginTop: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.accent,
    height: 48,
    borderRadius: Radii.md,
  },
  alertSaveText: { fontSize: 14, fontWeight: '800', color: Colors.surface0 },
  simDisclaimer: {
    fontSize: 10,
    color: Colors.textMuted,
    textAlign: 'center',
    marginTop: 8,
    lineHeight: 14,
  },
});
