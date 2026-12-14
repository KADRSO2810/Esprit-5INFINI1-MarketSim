import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Linking,
  Modal,
  PanResponder,
  Platform,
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
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import {
  getActiveSignals,
  getMarketHealth,
  getNews,
  scanSignals,
} from '../../api/endpoints';
import {
  getDailyJournal,
  JournalArticle,
  JournalEdition,
  JournalPriceDriver,
} from '../../api/extendedEndpoints';
import { AmbientBackground } from '../../components/AmbientBackground';
import { PulseLiveDot, ScalePressable } from '../../components/AnimatedPrimitives';
import { AssetAvatar } from '../../components/AssetAvatar';
import { BrandLoader } from '../../components/BrandLoader';
import { GlassCard } from '../../components/GlassCard';
import { shareExpertSignal } from '../../components/TraderMatrixBadge';
import { useMarket } from '../../context/MarketContext';
import { useTheme } from '../../context/ThemeContext';
import type { MainTabParamList } from '../../navigation/types';
import { hapticImpact, hapticSuccess, hapticTap } from '../../services/haptics';
import { getCachedAsync, getCachedSync } from '../../services/apiCache';
import { speakFrench, stopSpeaking } from '../../services/speech';
import { Radii, type ThemePalette } from '../../theme/tokens';
import type { ExpertSignal, MarketHealth, NewsArticle } from '../../types/models';
import {
  formatDisplaySymbol,
  formatPrice,
  formatShortDateTime,
} from '../../utils/format';

type Props = BottomTabScreenProps<MainTabParamList, 'Journal'>;
type SectionTab = 'journal' | 'signals' | 'news';

const NEWS_SYMBOLS = ['AAPL', 'NVDA', 'TSLA', 'MSFT', 'AMZN', 'GOOGL', 'META', 'BTC'];
const SERIF_FONT = Platform.OS === 'ios' ? 'Georgia' : 'serif';
const MONO_FONT = Platform.OS === 'ios' ? 'Courier New' : 'monospace';

// Palette authentique papier journal du Web (`frontend/src/styles/newspaper.css`)
const PAPER = {
  sheet: '#F4EDD9',
  sheetDeep: '#EAE0C7',
  box: '#ECE1C5',
  ink: '#1B1916',
  inkSoft: '#3A3328',
  inkMuted: '#5A4E3C',
  rule: '#B5A382',
  ruleLight: '#D2C3A4',
  crimson: '#9E221D',
  bull: '#156B3D',
  amber: '#8C5810',
};

const PAGE_TITLES: Record<number, { left: string; accent: string; folio: string }> = {
  1: { left: 'LA UNE', accent: 'ÉDITION DU JOUR', folio: 'PREMIÈRE PAGE · LA UNE' },
  2: { left: 'WALL STREET &', accent: 'ACTIONS', folio: 'CAHIER MARCHÉS · ACTIONS' },
  3: { left: 'CRYPTO, DEVISES &', accent: 'MATIÈRES', folio: 'MULTI-ACTIFS · 24/7' },
  4: { left: 'MACROÉCONOMIE &', accent: 'POLITIQUE', folio: 'GÉOPOLITIQUE & BANQUES CENTRALES' },
  5: { left: 'TÉLÉGRAPHE', accent: 'FINANCIER', folio: 'DÉPÊCHES FLASH & RÉSEAUX' },
  6: { left: 'CAUSALITÉS DES', accent: 'PRIX', folio: 'SYNTHÈSE & MOTEURS DE MARCHÉ' },
};

function cleanEditorialText(raw?: string | null): string {
  if (!raw) return '';
  return raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;|&rsquo;|&lsquo;/gi, '’')
    .replace(/\s+/g, ' ')
    .trim();
}

export const NewspaperScreen: React.FC<Props> = ({ navigation }) => {
  const { colors: Colors, isDark, toggleTheme } = useTheme();
  const { setTradePreset } = useMarket();
  const styles = useMemo(() => createStyles(Colors, isDark), [Colors, isDark]);

  const [section, setSection] = useState<SectionTab>('journal');
  const [lang, setLang] = useState<'fr' | 'en' | 'ar'>('fr');
  const [edition, setEdition] = useState<JournalEdition | null>(
    () => getCachedSync<JournalEdition>('journal:fr')
  );
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [readingArticle, setReadingArticle] = useState<JournalArticle | null>(null);
  const [playingAudio, setPlayingAudio] = useState(false);
  const [loadingJournal, setLoadingJournal] = useState(
    () => !getCachedSync<JournalEdition>('journal:fr')
  );

  const [health, setHealth] = useState<MarketHealth | null>(
    () => getCachedSync<MarketHealth>('signals:health')
  );
  const [signals, setSignals] = useState<ExpertSignal[]>(
    () => getCachedSync<ExpertSignal[]>('signals:active') ?? []
  );
  const [scanning, setScanning] = useState(false);
  const [loadingSignals, setLoadingSignals] = useState(false);

  const [newsSymbol, setNewsSymbol] = useState('AAPL');
  const [articles, setArticles] = useState<NewsArticle[]>(
    () => getCachedSync<NewsArticle[]>('news:AAPL') ?? []
  );
  const [loadingNews, setLoadingNews] = useState(false);

  // Animation de passage de page (glissement + rotation subtile façon page tournée)
  const pageAnimX = useRef(new Animated.Value(0)).current;
  const pageAnimOp = useRef(new Animated.Value(1)).current;
  const sheetScrollRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null);

  const totalPages = edition?.totalPages || 6;
  const isRtl = lang === 'ar';

  const loadJournal = useCallback(async (selectedLang: 'fr' | 'en' | 'ar', refresh = false) => {
    const cacheKey = `journal:${selectedLang}`;
    if (!refresh) {
      const cached = await getCachedAsync<JournalEdition>(cacheKey, 4 * 60 * 60 * 1000);
      if (cached) {
        setEdition(cached);
        setLoadingJournal(false);
        return;
      }
    }
    setLoadingJournal(true);
    try {
      const data = await getDailyJournal(selectedLang, refresh);
      setEdition(data);
    } catch {
      // conserve l'édition existante si déjà chargée
    } finally {
      setLoadingJournal(false);
    }
  }, []);

  const loadSignals = useCallback(async (forceRefresh = false) => {
    const cachedSigs = !forceRefresh ? getCachedSync<ExpertSignal[]>('signals:active', 120_000) : null;
    if (!cachedSigs) setLoadingSignals(true);
    try {
      const [h, sigs] = await Promise.all([
        getMarketHealth(forceRefresh).catch(() => null),
        getActiveSignals(forceRefresh).catch(() => [] as ExpertSignal[]),
      ]);
      if (h) setHealth(h);
      setSignals(sigs);
    } finally {
      setLoadingSignals(false);
    }
  }, []);

  const loadNewsForSymbol = useCallback(async (sym: string, forceRefresh = false) => {
    const cacheKey = `news:${sym.toUpperCase()}`;
    if (!forceRefresh) {
      const cached = await getCachedAsync<NewsArticle[]>(cacheKey, 300_000);
      if (cached) {
        setArticles(cached);
        setLoadingNews(false);
        return;
      }
    }
    setLoadingNews(true);
    try {
      const res = await getNews(sym, forceRefresh);
      setArticles(res);
    } catch {
      setArticles([]);
    } finally {
      setLoadingNews(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (section === 'journal') void loadJournal(lang, false);
      else if (section === 'signals') void loadSignals();
      else void loadNewsForSymbol(newsSymbol);
      return () => stopSpeaking();
    }, [section, lang, newsSymbol, loadJournal, loadSignals, loadNewsForSymbol])
  );

  useEffect(() => () => stopSpeaking(), []);

  const turnToPage = useCallback(
    (nextPage: number, direction: 'next' | 'prev') => {
      if (nextPage < 1 || nextPage > totalPages || nextPage === currentPage) return;
      void hapticTap();
      const startX = direction === 'next' ? 46 : -46;
      setCurrentPage(nextPage);
      sheetScrollRef.current?.scrollTo({ y: 0, animated: false });
      pageAnimX.setValue(startX);
      pageAnimOp.setValue(0.35);
      Animated.parallel([
        Animated.timing(pageAnimX, {
          toValue: 0,
          duration: 280,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(pageAnimOp, {
          toValue: 1,
          duration: 260,
          easing: Easing.out(Easing.ease),
          useNativeDriver: true,
        }),
      ]).start();
    },
    [currentPage, totalPages, pageAnimX, pageAnimOp]
  );

  // Geste balayage horizontal gauche/droite pour tourner les pages du journal
  const pageSwipeResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) =>
          Math.abs(g.dx) > 26 && Math.abs(g.dx) > Math.abs(g.dy) * 1.6,
        onPanResponderRelease: (_, g) => {
          if (g.dx < -45 && currentPage < totalPages) {
            turnToPage(currentPage + 1, 'next');
          } else if (g.dx > 45 && currentPage > 1) {
            turnToPage(currentPage - 1, 'prev');
          }
        },
      }),
    [currentPage, totalPages, turnToPage]
  );

  // Répartit les articles par numéro de page (exactement comme le Web)
  const pageArticles = useMemo(() => {
    if (!edition?.articles?.length) return [];
    const exact = edition.articles.filter((a) => a.pageNumber === currentPage);
    if (exact.length > 0) return exact;
    // Fallback équilibré si certains articles n'ont pas de pageNumber
    const perPage = Math.max(2, Math.ceil(edition.articles.length / totalPages));
    const start = (currentPage - 1) * perPage;
    return edition.articles.slice(start, start + perPage);
  }, [edition, currentPage, totalPages]);

  const togglePodcastBriefing = () => {
    void hapticTap();
    if (playingAudio) {
      stopSpeaking();
      setPlayingAudio(false);
      return;
    }
    if (!edition) return;
    const script = [
      `Édition ${edition.mastheadTitle || 'MarketSim Times'}. ${cleanEditorialText(edition.frontHeadline)}. ${cleanEditorialText(edition.frontSubheadline)}.`,
      cleanEditorialText(edition.frontLeadStory),
      ...edition.articles.slice(0, 4).map((a) => `${cleanEditorialText(a.headline)}. ${cleanEditorialText(a.summary)}`),
    ].join(' ');
    setPlayingAudio(true);
    speakFrench(script, { onDone: () => setPlayingAudio(false) });
  };

  const openSymbolTrade = (sym: string) => {
    void hapticTap();
    setReadingArticle(null);
    setTradePreset({ symbol: sym });
    navigation.navigate('Trade', { symbol: sym });
  };

  const handleScanSignals = async () => {
    await hapticImpact('medium');
    setScanning(true);
    try {
      const res = await scanSignals();
      setSignals(res);
      await hapticSuccess();
    } finally {
      setScanning(false);
    }
  };

  const handleCopySignal = (sig: ExpertSignal) => {
    void hapticTap();
    setTradePreset({
      symbol: sig.symbol,
      side: sig.side,
      stopLoss: sig.stopLoss ?? null,
      takeProfit: sig.takeProfit1 ?? null,
    });
    navigation.navigate('Trade', { symbol: sig.symbol });
  };

  const renderBroadsheetArticle = (art: JournalArticle, idx: number, showDropcap = false) => {
    const cleanHead = cleanEditorialText(art.headline);
    const cleanSum = cleanEditorialText(art.summary);
    const cleanWhy = cleanEditorialText(art.whyPriceMoved);
    const sent = (art.sentimentLabel || 'NEUTRAL').toUpperCase();
    const sentColor =
      sent === 'POSITIVE' ? PAPER.bull : sent === 'NEGATIVE' ? PAPER.crimson : PAPER.inkMuted;
    const sentText = sent === 'POSITIVE' ? 'HAUSSIER' : sent === 'NEGATIVE' ? 'BAISSIER' : 'NEUTRE';
    const pct = Math.round(((art.sentimentScore ?? 0.65) <= 1 ? (art.sentimentScore ?? 0.65) * 100 : (art.sentimentScore ?? 65)));

    return (
      <Pressable
        key={art.id}
        style={({ pressed }) => [
          styles.paperArticle,
          idx > 0 && styles.paperArticleBorder,
          pressed && { opacity: 0.82 },
        ]}
        onPress={() => {
          void hapticTap();
          setReadingArticle(art);
        }}
      >
        <View style={styles.paperMetaRow}>
          <View style={[styles.inkStamp, { borderColor: sentColor }]}>
            <Text style={[styles.inkStampTxt, { color: sentColor }]}>
              {sentText} · {pct}%
            </Text>
          </View>
          {art.politicalImpact && art.politicalImpact !== 'NEUTRAL' ? (
            <View style={[styles.inkStamp, { borderColor: PAPER.amber }]}>
              <Text style={[styles.inkStampTxt, { color: PAPER.amber }]}>
                IMPACT {art.politicalImpact}
              </Text>
            </View>
          ) : null}
          <Text style={styles.paperSource} numberOfLines={1}>
            {art.sourceName}
          </Text>
        </View>

        {art.kicker ? (
          <Text style={[styles.paperKicker, isRtl && styles.rtlText]}>
            {cleanEditorialText(art.kicker)}
          </Text>
        ) : null}

        <Text style={[styles.paperArtTitle, isRtl && styles.rtlText]}>{cleanHead}</Text>

        {showDropcap && cleanSum.length > 2 && !isRtl ? (
          <View style={styles.dropcapRow}>
            <View style={styles.dropcapBox}>
              <Text style={styles.dropcapChar}>{cleanSum.charAt(0).toUpperCase()}</Text>
            </View>
            <Text style={styles.paperArtBody} numberOfLines={4}>
              {cleanSum.slice(1)}
            </Text>
          </View>
        ) : (
          <Text style={[styles.paperArtBody, isRtl && styles.rtlText]} numberOfLines={4}>
            {cleanSum}
          </Text>
        )}

        {art.originalTweetExcerpt ? (
          <View style={styles.tweetQuote}>
            <Text style={styles.tweetHandle}>
              {art.twitterHandle ? `@${art.twitterHandle.replace(/^@/, '')}` : 'TÉLÉGRAPHE'}
            </Text>
            <Text style={styles.tweetTxt} numberOfLines={2}>
              « {cleanEditorialText(art.originalTweetExcerpt)} »
            </Text>
          </View>
        ) : null}

        {cleanWhy ? (
          <View style={styles.paperWhyBox}>
            <Text style={styles.paperWhyLbl}>MÉCANISME DE PRIX</Text>
            <Text style={styles.paperWhyTxt} numberOfLines={2}>
              {cleanWhy}
            </Text>
          </View>
        ) : null}

        <View style={styles.paperArtFoot}>
          <View style={styles.paperTickers}>
            {(art.relatedSymbols || []).slice(0, 3).map((sym) => (
              <Pressable
                key={sym}
                style={styles.paperTickerBtn}
                onPress={() => openSymbolTrade(sym)}
              >
                <Text style={styles.paperTickerTxt}>{formatDisplaySymbol(sym)} ↗</Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.paperReadLink}>LIRE ›</Text>
        </View>
      </Pressable>
    );
  };

  const pageMeta = PAGE_TITLES[currentPage] || PAGE_TITLES[2];
  const leadClean = cleanEditorialText(edition?.frontLeadStory);
  const priceDrivers: JournalPriceDriver[] = edition?.priceDrivers || [];

  return (
    <SafeAreaView
      style={[
        styles.root,
        section === 'journal'
          ? { backgroundColor: isDark ? '#16110C' : '#E7DEC9' }
          : { backgroundColor: Colors.surface0 },
      ]}
      edges={['top']}
    >
      {section !== 'journal' ? <AmbientBackground /> : null}

      {/* Barre supérieure compacte */}
      <View style={styles.topBar}>
        <View style={styles.segMini}>
          {(
            [
              { key: 'journal', label: 'Journal' },
              { key: 'signals', label: 'Signaux' },
              { key: 'news', label: 'Actus' },
            ] as const
          ).map((t) => {
            const active = section === t.key;
            return (
              <Pressable
                key={t.key}
                style={[styles.segTab, active && styles.segTabActive]}
                onPress={() => {
                  void hapticTap();
                  setSection(t.key);
                }}
              >
                <Text style={[styles.segTxt, active && styles.segTxtActive]}>{t.label}</Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.topRight}>
          {section === 'journal' ? (
            <>
              <Pressable
                style={[styles.audioMiniBtn, playingAudio && styles.audioMiniActive]}
                onPress={togglePodcastBriefing}
              >
                <Ionicons
                  name={playingAudio ? 'stop' : 'headset'}
                  size={15}
                  color={playingAudio ? '#FFFFFF' : PAPER.sheet}
                />
                {playingAudio ? <PulseLiveDot color="#FFFFFF" size={5} /> : null}
              </Pressable>
              <View style={styles.langRow}>
                {(['fr', 'en', 'ar'] as const).map((l) => (
                  <Pressable
                    key={l}
                    style={[styles.langBtn, lang === l && styles.langBtnActive]}
                    onPress={() => {
                      void hapticTap();
                      stopSpeaking();
                      setPlayingAudio(false);
                      setLang(l);
                    }}
                  >
                    <Text style={[styles.langTxt, lang === l && styles.langTxtActive]}>
                      {l.toUpperCase()}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </>
          ) : (
            <Pressable style={styles.themeBtn} onPress={toggleTheme}>
              <Ionicons
                name={isDark ? 'sunny-outline' : 'moon-outline'}
                size={18}
                color={isDark ? Colors.warn : Colors.accent2}
              />
            </Pressable>
          )}
        </View>
      </View>

      {/* ── ONGLET 1 : JOURNAL QUOTIDIEN IMPRIMÉ (6 PAGES EXACTES DU WEB) ── */}
      {section === 'journal' ? (
        <View style={styles.deskStage} {...pageSwipeResponder.panHandlers}>
          {loadingJournal && !edition ? (
            <View style={styles.loaderCenter}>
              <BrandLoader
                size={72}
                label="Impression de votre édition..."
                sublabel="The MarketSim Times · 6 pages en préparation"
              />
            </View>
          ) : edition ? (
            <>
              <Animated.View
                style={[
                  styles.sheetFrame,
                  {
                    opacity: pageAnimOp,
                    transform: [{ translateX: pageAnimX }],
                  },
                ]}
              >
                <ScrollView
                  ref={sheetScrollRef}
                  contentContainerStyle={styles.sheetScroll}
                  refreshControl={
                    <RefreshControl
                      refreshing={loadingJournal}
                      onRefresh={() => void loadJournal(lang, true)}
                      tintColor={PAPER.ink}
                    />
                  }
                >
                  {/* ── PAGE 1 : LA UNE (MASTHEAD + FRONT PAGE) ── */}
                  {currentPage === 1 ? (
                    <>
                      <View style={styles.mastheadWrap}>
                        <View style={styles.mastheadTopMeta}>
                          <Text style={styles.monoTiny}>
                            ÉDITION N°{edition.editionNumber}
                          </Text>
                          <Text style={styles.monoTiny}>{edition.editionDate}</Text>
                          <Text style={[styles.monoTiny, { color: PAPER.crimson, fontWeight: '900' }]}>
                            {edition.marketClimate}
                          </Text>
                        </View>
                        <View style={styles.doubleRule} />
                        <Text style={styles.mastheadTitle}>
                          {edition.mastheadTitle || 'THE MARKETSIM TIMES'}
                        </Text>
                        <Text style={styles.mastheadBanner}>
                          {cleanEditorialText(edition.bannerKicker) ||
                            'FINANCE MONDIALE · MARCHÉS EN TEMPS RÉEL · ANALYSE IA'}
                        </Text>
                        <View style={styles.doubleRule} />
                      </View>

                      <Text style={[styles.frontHeadline, isRtl && styles.rtlText]}>
                        {cleanEditorialText(edition.frontHeadline)}
                      </Text>
                      <Text style={[styles.frontSub, isRtl && styles.rtlText]}>
                        {cleanEditorialText(edition.frontSubheadline)}
                      </Text>

                      {/* Éditorial avec Lettrine encadrée (exactement comme le Web) */}
                      {leadClean ? (
                        <View style={styles.leadBlock}>
                          {!isRtl && leadClean.length > 2 ? (
                            <View style={styles.dropcapRow}>
                              <View style={styles.dropcapBox}>
                                <Text style={styles.dropcapChar}>
                                  {leadClean.charAt(0).toUpperCase()}
                                </Text>
                              </View>
                              <Text style={styles.leadText}>{leadClean.slice(1)}</Text>
                            </View>
                          ) : (
                            <Text style={[styles.leadText, isRtl && styles.rtlText]}>
                              {leadClean}
                            </Text>
                          )}
                        </View>
                      ) : null}

                      <View style={styles.sectionRibbon}>
                        <Text style={styles.sectionRibbonTxt}>À LA UNE AUJOURD’HUI</Text>
                        <Text style={styles.monoTiny}>GLISSEZ POUR TOURNER LA PAGE →</Text>
                      </View>

                      {pageArticles.slice(0, 2).map((art, i) =>
                        renderBroadsheetArticle(art, i, false)
                      )}
                    </>
                  ) : currentPage === 6 ? (
                    /* ── PAGE 6 : CAUSALITÉS DES PRIX (TABLEAU NOIR & PAPIER DU WEB) ── */
                    <>
                      <View style={styles.pageHeadRule}>
                        <Text style={styles.pageHeadTitle}>
                          {pageMeta.left}{' '}
                          <Text style={{ color: PAPER.crimson }}>{pageMeta.accent}</Text>
                        </Text>
                        <Text style={styles.monoTiny}>P. 6 / {totalPages}</Text>
                      </View>

                      <View style={styles.driversTable}>
                        <View style={styles.driversTableHead}>
                          <Text style={styles.driversHeadTxt}>
                            MOTEURS DE PRIX · {edition.coverageDate || edition.editionDate}
                          </Text>
                          <Text style={styles.driversHeadTxt}>IMPACT</Text>
                        </View>

                        {priceDrivers.length > 0 ? (
                          priceDrivers.slice(0, 8).map((drv, i) => {
                            const isUp = (drv.changePct ?? 0) >= 0;
                            return (
                              <View
                                key={`${drv.symbol}-${i}`}
                                style={[
                                  styles.driverRow,
                                  i > 0 && { borderTopWidth: 1, borderTopColor: PAPER.ruleLight },
                                ]}
                              >
                                <View style={styles.driverTop}>
                                  <Pressable
                                    style={styles.driverSymBtn}
                                    onPress={() => openSymbolTrade(drv.symbol)}
                                  >
                                    <Text style={styles.driverSym}>
                                      {formatDisplaySymbol(drv.symbol)} ↗
                                    </Text>
                                    <View style={styles.driverClassBox}>
                                      <Text style={styles.driverClassTxt}>
                                        {drv.assetClass}
                                      </Text>
                                    </View>
                                  </Pressable>

                                  <View style={styles.driverRight}>
                                    <Text style={styles.driverPrice}>
                                      {formatPrice(drv.price)}
                                    </Text>
                                    <View
                                      style={[
                                        styles.driverPctBox,
                                        {
                                          borderColor: isUp ? PAPER.bull : PAPER.crimson,
                                          backgroundColor: isUp
                                            ? 'rgba(21,107,61,0.1)'
                                            : 'rgba(158,34,29,0.1)',
                                        },
                                      ]}
                                    >
                                      <Text
                                        style={[
                                          styles.driverPctTxt,
                                          { color: isUp ? PAPER.bull : PAPER.crimson },
                                        ]}
                                      >
                                        {isUp ? '+' : ''}
                                        {Number(drv.changePct).toFixed(2)}%
                                      </Text>
                                    </View>
                                  </View>
                                </View>
                                <Text style={styles.driverExplain}>
                                  {cleanEditorialText(drv.causalExplanation)}
                                </Text>
                              </View>
                            );
                          })
                        ) : (
                          <View style={{ padding: 14 }}>
                            <Text style={styles.paperArtBody}>
                              Synthèse causale en cours de mise à jour.
                            </Text>
                          </View>
                        )}
                      </View>

                      {pageArticles[0]
                        ? renderBroadsheetArticle(pageArticles[0], 0, true)
                        : null}
                    </>
                  ) : (
                    /* ── PAGES 2, 3, 4, 5 : CAHIERS THÉMATIQUES DU JOURNAL ── */
                    <>
                      <View style={styles.pageHeadRule}>
                        <Text style={styles.pageHeadTitle}>
                          {pageMeta.left}{' '}
                          <Text style={{ color: PAPER.crimson }}>{pageMeta.accent}</Text>
                        </Text>
                        <Text style={styles.monoTiny}>
                          P. {currentPage} / {totalPages}
                        </Text>
                      </View>

                      {pageArticles.length > 0 ? (
                        pageArticles.map((art, i) =>
                          renderBroadsheetArticle(art, i, i === 0)
                        )
                      ) : (
                        <Text style={styles.paperArtBody}>
                          Aucun dossier supplémentaire sur cette page. Tournez à la page suivante.
                        </Text>
                      )}
                    </>
                  )}

                  {/* Folio authentique de bas de page */}
                  <View style={styles.folioRow}>
                    <Text style={styles.folioSection}>{pageMeta.folio}</Text>
                    <View style={styles.folioNumBox}>
                      <Text style={styles.folioNumTxt}>{currentPage}</Text>
                    </View>
                  </View>
                </ScrollView>
              </Animated.View>

              {/* Barre de passage d'une page à une autre */}
              <View style={styles.pagerBar}>
                <Pressable
                  style={[styles.pagerArrow, currentPage <= 1 && { opacity: 0.35 }]}
                  disabled={currentPage <= 1}
                  onPress={() => turnToPage(currentPage - 1, 'prev')}
                >
                  <Ionicons name="chevron-back" size={16} color={PAPER.sheet} />
                  <Text style={styles.pagerArrowTxt}>Préc.</Text>
                </Pressable>

                <View style={styles.pageDotsRow}>
                  {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => {
                    const active = p === currentPage;
                    return (
                      <Pressable
                        key={p}
                        style={[styles.pageNumBtn, active && styles.pageNumBtnActive]}
                        onPress={() => turnToPage(p, p > currentPage ? 'next' : 'prev')}
                      >
                        <Text style={[styles.pageNumTxt, active && styles.pageNumTxtActive]}>
                          {p}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <Pressable
                  style={[styles.pagerArrow, currentPage >= totalPages && { opacity: 0.35 }]}
                  disabled={currentPage >= totalPages}
                  onPress={() => turnToPage(currentPage + 1, 'next')}
                >
                  <Text style={styles.pagerArrowTxt}>Suiv.</Text>
                  <Ionicons name="chevron-forward" size={16} color={PAPER.sheet} />
                </Pressable>
              </View>
            </>
          ) : (
            <View style={styles.loaderCenter}>
              <Text style={{ color: PAPER.sheet, fontSize: 13.5, textAlign: 'center' }}>
                Édition quotidienne momentanément indisponible.
              </Text>
              <ScalePressable
                style={[styles.scanBtn, { marginTop: 12 }]}
                onPress={() => void loadJournal(lang, true)}
              >
                <Text style={styles.scanBtnTxt}>Réessayer</Text>
              </ScalePressable>
            </View>
          )}
        </View>
      ) : null}

      {/* ── ONGLET 2 : SIGNAUX IA ── */}
      {section === 'signals' ? (
        <ScrollView
          contentContainerStyle={styles.scroll}
          refreshControl={
            <RefreshControl
              refreshing={loadingSignals}
              onRefresh={() => void loadSignals(true)}
              tintColor={Colors.accent}
            />
          }
        >
          <GlassCard padding={16}>
            <View style={styles.sigTopRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.sigKicker}>RADAR IA QUANT</Text>
                <Text style={styles.sigRegime}>
                  {health ? `Régime : ${health.marketRegime}` : 'Analyse multi-actifs active'}
                </Text>
                {health ? (
                  <Text style={styles.sigSub}>
                    Win rate {Math.round(health.overallWinRate)}% · {signals.length} signaux actifs
                  </Text>
                ) : null}
              </View>
              <ScalePressable
                style={styles.scanBtn}
                disabled={scanning}
                onPress={() => void handleScanSignals()}
              >
                {scanning ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <>
                    <Ionicons name="radio-outline" size={16} color="#FFFFFF" />
                    <Text style={styles.scanBtnTxt}>Scanner</Text>
                  </>
                )}
              </ScalePressable>
            </View>
          </GlassCard>

          {loadingSignals && signals.length === 0 ? (
            <BrandLoader label="Scan des signaux IA..." />
          ) : signals.length === 0 ? (
            <GlassCard padding={22}>
              <Text style={styles.emptyTxt}>
                Aucun signal actif. Appuyez sur « Scanner » pour lancer une détection IA.
              </Text>
            </GlassCard>
          ) : (
            signals.map((sig) => {
              const isLong = sig.side === 'BUY';
              return (
                <GlassCard key={sig.id} padding={16}>
                  <View style={styles.sigCardHead}>
                    <View style={styles.sigSymCluster}>
                      <AssetAvatar symbol={sig.symbol} size={38} />
                      <View>
                        <Text style={styles.sigSym}>{formatDisplaySymbol(sig.symbol)}</Text>
                        <Text style={styles.sigTime}>
                          Grade {sig.qualityGrade} · Confiance {Math.round(sig.confidenceScore)}%
                        </Text>
                      </View>
                    </View>
                    <View
                      style={[
                        styles.sideBadge,
                        { backgroundColor: isLong ? Colors.bullSoft : Colors.bearSoft },
                      ]}
                    >
                      <Text
                        style={[
                          styles.sideBadgeTxt,
                          { color: isLong ? Colors.bull : Colors.bear },
                        ]}
                      >
                        {isLong ? 'ACHAT' : 'VENTE'}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.levelsRow}>
                    <View style={styles.levelBox}>
                      <Text style={styles.levelLbl}>Entrée</Text>
                      <Text style={styles.levelVal}>{formatPrice(sig.entryPrice)}</Text>
                    </View>
                    <View style={styles.levelBox}>
                      <Text style={styles.levelLbl}>Stop-Loss</Text>
                      <Text style={[styles.levelVal, { color: Colors.bear }]}>
                        {formatPrice(sig.stopLoss)}
                      </Text>
                    </View>
                    <View style={styles.levelBox}>
                      <Text style={styles.levelLbl}>Take-Profit</Text>
                      <Text style={[styles.levelVal, { color: Colors.bull }]}>
                        {formatPrice(sig.takeProfit1)}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.sigActions}>
                    <ScalePressable
                      style={styles.copySigBtn}
                      onPress={() => handleCopySignal(sig)}
                    >
                      <Ionicons name="swap-horizontal" size={15} color="#FFFFFF" />
                      <Text style={styles.copySigTxt}>Trader ce signal</Text>
                    </ScalePressable>
                    <Pressable
                      style={styles.smallIconBtn}
                      onPress={() =>
                        speakFrench(
                          `Signal ${sig.qualityGrade} ${isLong ? 'achat' : 'vente'} sur ${formatDisplaySymbol(sig.symbol)}. Entrée ${sig.entryPrice}, stop loss ${sig.stopLoss}, objectif ${sig.takeProfit1}.`
                        )
                      }
                    >
                      <Ionicons name="volume-high-outline" size={17} color={Colors.accent} />
                    </Pressable>
                    <Pressable
                      style={styles.smallIconBtn}
                      onPress={() =>
                        void shareExpertSignal({
                          symbol: formatDisplaySymbol(sig.symbol),
                          side: isLong ? 'LONG' : 'SHORT',
                          grade: sig.qualityGrade,
                          entry: formatPrice(sig.entryPrice),
                          sl: formatPrice(sig.stopLoss),
                          tp1: formatPrice(sig.takeProfit1),
                        })
                      }
                    >
                      <Ionicons name="share-social-outline" size={17} color={Colors.accent} />
                    </Pressable>
                  </View>
                </GlassCard>
              );
            })
          )}
        </ScrollView>
      ) : null}

      {/* ── ONGLET 3 : ACTUS MARCHÉ ── */}
      {section === 'news' ? (
        <ScrollView
          contentContainerStyle={styles.scroll}
          refreshControl={
            <RefreshControl
              refreshing={loadingNews}
              onRefresh={() => void loadNewsForSymbol(newsSymbol, true)}
              tintColor={Colors.accent}
            />
          }
        >
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 8 }}
          >
            {NEWS_SYMBOLS.map((sym) => {
              const active = newsSymbol === sym;
              return (
                <Pressable
                  key={sym}
                  style={[styles.symChip, active && styles.symChipActive]}
                  onPress={() => {
                    void hapticTap();
                    setNewsSymbol(sym);
                  }}
                >
                  <Text style={[styles.symChipTxt, active && { color: '#FFFFFF' }]}>{sym}</Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {loadingNews && articles.length === 0 ? (
            <BrandLoader label={`Chargement des actus ${newsSymbol}...`} />
          ) : articles.length === 0 ? (
            <GlassCard padding={22}>
              <Text style={styles.emptyTxt}>Aucune dépêche récente pour {newsSymbol}.</Text>
            </GlassCard>
          ) : (
            articles.map((a, idx) => (
              <ScalePressable
                key={`${a.url}-${idx}`}
                onPress={() => {
                  if (a.url) void Linking.openURL(a.url);
                }}
              >
                <GlassCard padding={15}>
                  <View style={styles.artMeta}>
                    <Text style={styles.newsSource}>{a.source || 'Marchés'}</Text>
                    <Text style={styles.sourceTxt}>{formatShortDateTime(a.publishedAt)}</Text>
                  </View>
                  <Text style={styles.artHeadline}>{a.headline}</Text>
                  {a.summary ? (
                    <Text style={styles.artSummary} numberOfLines={3}>
                      {a.summary}
                    </Text>
                  ) : null}
                </GlassCard>
              </ScalePressable>
            ))
          )}
        </ScrollView>
      ) : null}

      {/* Modale Lecture Complète Article (style papier journal vintage) */}
      <Modal
        visible={!!readingArticle}
        animationType="slide"
        onRequestClose={() => setReadingArticle(null)}
      >
        <SafeAreaView style={{ flex: 1, backgroundColor: PAPER.sheet }} edges={['top', 'bottom']}>
          <View style={styles.readerHeader}>
            <Pressable
              style={styles.readerCloseBtn}
              onPress={() => {
                stopSpeaking();
                setReadingArticle(null);
              }}
            >
              <Ionicons name="close" size={20} color={PAPER.ink} />
            </Pressable>
            <Text style={styles.readerCat}>
              {readingArticle?.category || 'THE MARKETSIM TIMES'}
            </Text>
            <Pressable
              style={styles.readerCloseBtn}
              onPress={() => {
                if (readingArticle) {
                  speakFrench(
                    `${cleanEditorialText(readingArticle.headline)}. ${cleanEditorialText(readingArticle.body || readingArticle.summary)}`
                  );
                }
              }}
            >
              <Ionicons name="volume-high-outline" size={19} color={PAPER.crimson} />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.readerBody}>
            <Text style={styles.readerTitle}>
              {cleanEditorialText(readingArticle?.headline)}
            </Text>
            <Text style={styles.readerSource}>
              {readingArticle?.sourceName} · SENTIMENT {readingArticle?.sentimentLabel}
            </Text>
            <View style={styles.doubleRule} />
            <Text style={styles.readerLead}>
              {cleanEditorialText(readingArticle?.summary)}
            </Text>
            {readingArticle?.body ? (
              <Text style={styles.readerParagraph}>
                {cleanEditorialText(readingArticle.body)}
              </Text>
            ) : null}
            {readingArticle?.whyPriceMoved ? (
              <View style={styles.paperWhyBox}>
                <Text style={styles.paperWhyLbl}>POURQUOI LE MARCHÉ A RÉAGI</Text>
                <Text style={styles.readerParagraph}>
                  {cleanEditorialText(readingArticle.whyPriceMoved)}
                </Text>
              </View>
            ) : null}
            {(readingArticle?.relatedSymbols?.length ?? 0) > 0 ? (
              <View style={styles.readerTickers}>
                {readingArticle!.relatedSymbols.map((sym) => (
                  <Pressable
                    key={sym}
                    style={styles.readerTradeBtn}
                    onPress={() => openSymbolTrade(sym)}
                  >
                    <Ionicons name="swap-horizontal" size={15} color={PAPER.sheet} />
                    <Text style={styles.readerTradeTxt}>
                      TRADER {formatDisplaySymbol(sym)}
                    </Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
};

const createStyles = (Colors: ThemePalette, isDark: boolean) =>
  StyleSheet.create({
    root: { flex: 1 },
    topBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 14,
      paddingVertical: 8,
      gap: 8,
    },
    segMini: {
      flexDirection: 'row',
      backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(27,25,22,0.08)',
      borderRadius: 12,
      padding: 3,
      gap: 3,
    },
    segTab: { paddingHorizontal: 11, paddingVertical: 6, borderRadius: 9 },
    segTabActive: { backgroundColor: PAPER.ink },
    segTxt: { fontSize: 11.5, fontWeight: '800', color: isDark ? '#D6C7A9' : PAPER.inkSoft },
    segTxtActive: { color: PAPER.sheet },
    topRight: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    audioMiniBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 10,
      height: 32,
      borderRadius: Radii.pill,
      backgroundColor: PAPER.ink,
    },
    audioMiniActive: { backgroundColor: PAPER.crimson },
    langRow: {
      flexDirection: 'row',
      backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(27,25,22,0.08)',
      borderRadius: 10,
      padding: 2,
    },
    langBtn: { paddingHorizontal: 7, paddingVertical: 5, borderRadius: 8 },
    langBtnActive: { backgroundColor: PAPER.crimson },
    langTxt: { fontSize: 10, fontWeight: '800', color: isDark ? '#D6C7A9' : PAPER.inkSoft },
    langTxtActive: { color: '#FFFFFF' },
    themeBtn: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: Colors.surface1,
      borderWidth: 1,
      borderColor: Colors.borderSubtle,
      alignItems: 'center',
      justifyContent: 'center',
    },
    deskStage: {
      flex: 1,
      paddingHorizontal: 12,
      paddingBottom: 10,
      gap: 10,
    },
    loaderCenter: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: 24,
    },
    sheetFrame: {
      flex: 1,
      backgroundColor: PAPER.sheet,
      borderRadius: 4,
      borderWidth: 1.5,
      borderColor: '#2B2722',
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 10 },
      shadowOpacity: 0.4,
      shadowRadius: 18,
      elevation: 8,
      overflow: 'hidden',
    },
    sheetScroll: {
      padding: 16,
      paddingBottom: 22,
    },
    mastheadWrap: { marginBottom: 12 },
    mastheadTopMeta: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 6,
    },
    monoTiny: {
      fontFamily: MONO_FONT,
      fontSize: 9.5,
      color: PAPER.inkMuted,
      letterSpacing: 0.6,
    },
    doubleRule: {
      borderTopWidth: 2.5,
      borderBottomWidth: 1,
      borderColor: PAPER.ink,
      height: 5,
      marginVertical: 4,
    },
    mastheadTitle: {
      fontFamily: SERIF_FONT,
      fontSize: 23,
      fontWeight: '900',
      color: PAPER.ink,
      textAlign: 'center',
      letterSpacing: 0.6,
      paddingVertical: 4,
    },
    mastheadBanner: {
      fontFamily: MONO_FONT,
      fontSize: 9,
      color: PAPER.inkSoft,
      textAlign: 'center',
      letterSpacing: 0.8,
      marginBottom: 2,
    },
    frontHeadline: {
      fontFamily: SERIF_FONT,
      fontSize: 22,
      fontWeight: '900',
      color: PAPER.ink,
      lineHeight: 28,
      marginTop: 4,
    },
    frontSub: {
      fontFamily: SERIF_FONT,
      fontStyle: 'italic',
      fontSize: 13.5,
      color: PAPER.inkSoft,
      marginTop: 6,
      lineHeight: 19,
    },
    leadBlock: {
      marginTop: 12,
      paddingTop: 10,
      borderTopWidth: 1,
      borderTopColor: PAPER.rule,
    },
    dropcapRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 9,
    },
    dropcapBox: {
      width: 36,
      height: 40,
      borderWidth: 1.5,
      borderColor: PAPER.ink,
      backgroundColor: PAPER.sheetDeep,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 2,
    },
    dropcapChar: {
      fontFamily: SERIF_FONT,
      fontSize: 26,
      fontWeight: '900',
      color: PAPER.ink,
    },
    leadText: {
      flex: 1,
      fontFamily: SERIF_FONT,
      fontSize: 13,
      color: PAPER.ink,
      lineHeight: 20,
    },
    sectionRibbon: {
      marginTop: 14,
      marginBottom: 8,
      paddingVertical: 5,
      paddingHorizontal: 8,
      backgroundColor: PAPER.ink,
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    sectionRibbonTxt: {
      fontFamily: MONO_FONT,
      fontSize: 10,
      fontWeight: '900',
      color: PAPER.sheet,
      letterSpacing: 0.8,
    },
    pageHeadRule: {
      borderTopWidth: 2.5,
      borderBottomWidth: 2,
      borderColor: PAPER.ink,
      paddingVertical: 7,
      marginBottom: 12,
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    pageHeadTitle: {
      fontFamily: SERIF_FONT,
      fontSize: 16.5,
      fontWeight: '900',
      color: PAPER.ink,
      letterSpacing: 0.3,
    },
    paperArticle: {
      paddingVertical: 11,
      gap: 6,
    },
    paperArticleBorder: {
      borderTopWidth: 1,
      borderTopColor: PAPER.rule,
    },
    paperMetaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: 6,
    },
    inkStamp: {
      borderWidth: 1,
      paddingHorizontal: 6,
      paddingVertical: 2,
    },
    inkStampTxt: {
      fontFamily: MONO_FONT,
      fontSize: 8.5,
      fontWeight: '900',
    },
    paperSource: {
      fontFamily: MONO_FONT,
      fontSize: 9.5,
      color: PAPER.inkMuted,
      marginLeft: 'auto',
    },
    paperKicker: {
      fontFamily: MONO_FONT,
      fontSize: 9.5,
      fontWeight: '800',
      color: PAPER.crimson,
      textTransform: 'uppercase',
    },
    paperArtTitle: {
      fontFamily: SERIF_FONT,
      fontSize: 16.5,
      fontWeight: '900',
      color: PAPER.ink,
      lineHeight: 22,
    },
    paperArtBody: {
      flex: 1,
      fontFamily: SERIF_FONT,
      fontSize: 12.5,
      color: PAPER.inkSoft,
      lineHeight: 19,
    },
    tweetQuote: {
      borderLeftWidth: 2.5,
      borderLeftColor: PAPER.ink,
      backgroundColor: PAPER.sheetDeep,
      paddingHorizontal: 10,
      paddingVertical: 7,
      marginTop: 2,
    },
    tweetHandle: {
      fontFamily: MONO_FONT,
      fontSize: 9.5,
      fontWeight: '900',
      color: PAPER.ink,
    },
    tweetTxt: {
      fontFamily: SERIF_FONT,
      fontStyle: 'italic',
      fontSize: 11.5,
      color: PAPER.inkSoft,
      marginTop: 2,
    },
    paperWhyBox: {
      backgroundColor: PAPER.box,
      borderLeftWidth: 3,
      borderLeftColor: PAPER.crimson,
      padding: 9,
      marginTop: 4,
      gap: 3,
    },
    paperWhyLbl: {
      fontFamily: MONO_FONT,
      fontSize: 9,
      fontWeight: '900',
      color: PAPER.crimson,
      letterSpacing: 0.7,
    },
    paperWhyTxt: {
      fontFamily: SERIF_FONT,
      fontSize: 11.5,
      color: PAPER.ink,
      lineHeight: 17,
    },
    paperArtFoot: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginTop: 6,
    },
    paperTickers: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
    paperTickerBtn: {
      borderWidth: 1,
      borderColor: PAPER.ink,
      backgroundColor: PAPER.sheetDeep,
      paddingHorizontal: 7,
      paddingVertical: 3,
    },
    paperTickerTxt: {
      fontFamily: MONO_FONT,
      fontSize: 10,
      fontWeight: '900',
      color: PAPER.ink,
    },
    paperReadLink: {
      fontFamily: MONO_FONT,
      fontSize: 10.5,
      fontWeight: '900',
      color: PAPER.crimson,
    },
    driversTable: {
      borderWidth: 1.5,
      borderColor: PAPER.ink,
      backgroundColor: PAPER.box,
      marginBottom: 14,
    },
    driversTableHead: {
      backgroundColor: PAPER.ink,
      paddingHorizontal: 10,
      paddingVertical: 7,
      flexDirection: 'row',
      justifyContent: 'space-between',
    },
    driversHeadTxt: {
      fontFamily: MONO_FONT,
      fontSize: 9.5,
      fontWeight: '900',
      color: PAPER.sheet,
    },
    driverRow: { padding: 10, gap: 4 },
    driverTop: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    driverSymBtn: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    driverSym: {
      fontFamily: MONO_FONT,
      fontSize: 12,
      fontWeight: '900',
      color: PAPER.ink,
    },
    driverClassBox: {
      borderWidth: 1,
      borderColor: PAPER.rule,
      paddingHorizontal: 5,
      paddingVertical: 1,
    },
    driverClassTxt: { fontFamily: MONO_FONT, fontSize: 8.5, color: PAPER.inkMuted },
    driverRight: { flexDirection: 'row', alignItems: 'center', gap: 7 },
    driverPrice: { fontFamily: MONO_FONT, fontSize: 11.5, color: PAPER.inkSoft },
    driverPctBox: { borderWidth: 1, paddingHorizontal: 6, paddingVertical: 2 },
    driverPctTxt: { fontFamily: MONO_FONT, fontSize: 10, fontWeight: '900' },
    driverExplain: {
      fontFamily: SERIF_FONT,
      fontSize: 11.5,
      color: PAPER.inkSoft,
      lineHeight: 16,
    },
    folioRow: {
      marginTop: 18,
      paddingTop: 10,
      borderTopWidth: 2,
      borderTopColor: PAPER.ink,
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    folioSection: {
      fontFamily: MONO_FONT,
      fontSize: 9.5,
      color: PAPER.inkMuted,
      letterSpacing: 0.7,
    },
    folioNumBox: {
      width: 26,
      height: 26,
      backgroundColor: PAPER.ink,
      alignItems: 'center',
      justifyContent: 'center',
    },
    folioNumTxt: {
      fontFamily: MONO_FONT,
      fontSize: 12,
      fontWeight: '900',
      color: PAPER.sheet,
    },
    pagerBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: '#1E1812',
      borderRadius: 14,
      paddingHorizontal: 10,
      paddingVertical: 8,
    },
    pagerArrow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
      paddingHorizontal: 8,
      paddingVertical: 4,
    },
    pagerArrowTxt: {
      fontFamily: MONO_FONT,
      fontSize: 11,
      fontWeight: '800',
      color: PAPER.sheet,
    },
    pageDotsRow: { flexDirection: 'row', gap: 5 },
    pageNumBtn: {
      width: 28,
      height: 28,
      borderRadius: 7,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(244,237,217,0.12)',
    },
    pageNumBtnActive: { backgroundColor: PAPER.crimson },
    pageNumTxt: { fontFamily: MONO_FONT, fontSize: 11.5, fontWeight: '900', color: PAPER.sheet },
    pageNumTxtActive: { color: '#FFFFFF' },
    rtlText: { textAlign: 'right', writingDirection: 'rtl' },

    // Onglets Signaux & Actus
    scroll: { paddingHorizontal: 16, paddingBottom: 30, gap: 14 },
    emptyTxt: { fontSize: 13.5, color: Colors.textTertiary, textAlign: 'center', lineHeight: 20 },
    sigTopRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    sigKicker: { fontSize: 10.5, fontWeight: '800', color: Colors.accent, letterSpacing: 0.7 },
    sigRegime: { fontSize: 16, fontWeight: '900', color: Colors.textPrimary, marginTop: 2 },
    sigSub: { fontSize: 12, color: Colors.textTertiary, marginTop: 2 },
    scanBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: Colors.accent,
      paddingHorizontal: 14,
      paddingVertical: 10,
      borderRadius: 14,
    },
    scanBtnTxt: { fontSize: 12.5, fontWeight: '800', color: '#FFFFFF' },
    sigCardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    sigSymCluster: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    sigSym: { fontSize: 15.5, fontWeight: '800', color: Colors.textPrimary },
    sigTime: { fontSize: 11.5, color: Colors.textTertiary, marginTop: 1 },
    sideBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: Radii.pill },
    sideBadgeTxt: { fontSize: 11, fontWeight: '900' },
    levelsRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
    levelBox: { flex: 1, backgroundColor: Colors.surface0, borderRadius: 12, padding: 10 },
    levelLbl: { fontSize: 10.5, color: Colors.textMuted, fontWeight: '600' },
    levelVal: {
      fontSize: 13,
      fontWeight: '800',
      color: Colors.textPrimary,
      marginTop: 2,
      fontVariant: ['tabular-nums'],
    },
    sigActions: { flexDirection: 'row', gap: 8, marginTop: 12 },
    copySigBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      backgroundColor: Colors.accent,
      height: 40,
      borderRadius: 12,
    },
    copySigTxt: { fontSize: 12.5, fontWeight: '800', color: '#FFFFFF' },
    smallIconBtn: {
      width: 40,
      height: 40,
      borderRadius: 12,
      backgroundColor: Colors.accentSoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    symChip: {
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: Radii.pill,
      backgroundColor: Colors.surface1,
      borderWidth: 1,
      borderColor: Colors.borderSubtle,
    },
    symChipActive: { backgroundColor: Colors.accent, borderColor: Colors.accent },
    symChipTxt: { fontSize: 12.5, fontWeight: '800', color: Colors.textSecondary },
    artMeta: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 8,
    },
    newsSource: { fontSize: 11.5, fontWeight: '800', color: Colors.accent },
    sourceTxt: { fontSize: 11.5, color: Colors.textMuted, fontWeight: '600' },
    artHeadline: { fontSize: 16, fontWeight: '800', color: Colors.textPrimary, lineHeight: 22 },
    artSummary: { fontSize: 13, color: Colors.textSecondary, marginTop: 6, lineHeight: 19 },

    // Modale lecture article papier vintage
    readerHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderBottomWidth: 2,
      borderBottomColor: PAPER.ink,
    },
    readerCloseBtn: {
      width: 36,
      height: 36,
      borderWidth: 1,
      borderColor: PAPER.ink,
      backgroundColor: PAPER.sheetDeep,
      alignItems: 'center',
      justifyContent: 'center',
    },
    readerCat: { fontFamily: MONO_FONT, fontSize: 11, fontWeight: '900', color: PAPER.crimson },
    readerBody: { padding: 20, gap: 12 },
    readerTitle: {
      fontFamily: SERIF_FONT,
      fontSize: 22,
      fontWeight: '900',
      color: PAPER.ink,
      lineHeight: 29,
    },
    readerSource: { fontFamily: MONO_FONT, fontSize: 10.5, color: PAPER.inkMuted },
    readerLead: {
      fontFamily: SERIF_FONT,
      fontSize: 15,
      fontWeight: '700',
      color: PAPER.ink,
      lineHeight: 22,
    },
    readerParagraph: {
      fontFamily: SERIF_FONT,
      fontSize: 14,
      color: PAPER.inkSoft,
      lineHeight: 22,
    },
    readerTickers: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 8 },
    readerTradeBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: PAPER.ink,
      paddingHorizontal: 14,
      paddingVertical: 10,
    },
    readerTradeTxt: { fontFamily: MONO_FONT, fontSize: 11.5, fontWeight: '900', color: PAPER.sheet },
  });
