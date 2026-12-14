import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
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
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import { extractApiError } from '../../api/client';
import { chatWithCopilot, CopilotQuoteCard, CopilotTurn } from '../../api/extendedEndpoints';
import { FadeSlideIn, PulseLiveDot, ScalePressable } from '../../components/AnimatedPrimitives';
import { AmbientBackground } from '../../components/AmbientBackground';
import { AssetAvatar } from '../../components/AssetAvatar';
import { BrandLoader } from '../../components/BrandLoader';
import { useMarket } from '../../context/MarketContext';
import { useTheme } from '../../context/ThemeContext';
import type { MainTabParamList } from '../../navigation/types';
import { hapticError, hapticSuccess, hapticTap } from '../../services/haptics';
import { speakFrench, stopSpeaking } from '../../services/speech';
import { Gradients, Radii, type ThemePalette } from '../../theme/tokens';
import { formatDisplaySymbol, formatPercent, formatPrice } from '../../utils/format';

type Props = BottomTabScreenProps<MainTabParamList, 'Copilot'>;

interface ChatBubble {
  id: string;
  role: 'user' | 'bot';
  text: string;
  quotes?: CopilotQuoteCard[];
}

const STARTER_CARDS: Array<{
  title: string;
  prompt: string;
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
}> = [
  {
    title: 'Cours live',
    prompt: 'Quel est le cours actuel de BTC, ETH et AAPL ?',
    icon: 'pulse',
    color: '#38BDF8',
  },
  {
    title: 'Mon risque',
    prompt: 'Analyse mon portefeuille et mes risques actuels',
    icon: 'shield-checkmark',
    color: '#10B981',
  },
  {
    title: 'Idée stratégie',
    prompt: 'Propose-moi une stratégie simple pour débuter en swing trading',
    icon: 'bulb',
    color: '#F59E0B',
  },
  {
    title: 'Pédagogie',
    prompt: 'Explique le ratio de Sharpe et la VaR 95% simplement',
    icon: 'school',
    color: '#8B5CF6',
  },
];

export const CopilotScreen: React.FC<Props> = ({ navigation }) => {
  const { colors: Colors, isDark, toggleTheme } = useTheme();
  const { setTradePreset } = useMarket();
  const styles = useMemo(() => createStyles(Colors), [Colors]);

  const [messages, setMessages] = useState<ChatBubble[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [autoSpeak, setAutoSpeak] = useState(false);
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null);

  useEffect(() => () => stopSpeaking(), []);

  const toggleSpeak = (id: string, text: string) => {
    void hapticTap();
    if (speakingId === id) {
      stopSpeaking();
      setSpeakingId(null);
      return;
    }
    setSpeakingId(id);
    speakFrench(text, { onDone: () => setSpeakingId(null) });
  };

  const resetChat = () => {
    void hapticTap();
    stopSpeaking();
    setSpeakingId(null);
    setMessages([]);
  };

  const openQuoteTrade = (symbol: string) => {
    void hapticTap();
    setTradePreset({ symbol });
    navigation.navigate('Trade', { symbol });
  };

  const sendPrompt = async (rawText?: string) => {
    const content = (rawText ?? input).trim();
    if (!content || sending) return;

    void hapticTap();
    setInput('');
    const userMsg: ChatBubble = { id: `u-${Date.now()}`, role: 'user', text: content };
    const nextHistory: CopilotTurn[] = messages
      .slice(-6)
      .map((m) => ({ role: m.role, text: m.text }));

    setMessages((prev) => [...prev, userMsg]);
    setSending(true);
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);

    try {
      const res = await chatWithCopilot(content, nextHistory);
      const botId = `b-${Date.now()}`;
      const botMsg: ChatBubble = {
        id: botId,
        role: 'bot',
        text: res.reply,
        quotes: res.quoteCards,
      };
      setMessages((prev) => [...prev, botMsg]);
      await hapticSuccess();
      if (autoSpeak) {
        setSpeakingId(botId);
        speakFrench(res.reply, { onDone: () => setSpeakingId(null) });
      }
    } catch (err) {
      await hapticError();
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'bot',
          text: extractApiError(err, 'Le Chatbot IA est momentanément indisponible. Réessayez.'),
        },
      ]);
    } finally {
      setSending(false);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 120);
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <AmbientBackground variant="ai" />
      {/* Header Chatbot IA */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <LinearGradient colors={[...Gradients.energy]} style={styles.botBadge}>
            <Ionicons name="sparkles" size={18} color="#FFFFFF" />
          </LinearGradient>
          <View>
            <Text style={styles.headerTitle}>Chatbot IA</Text>
            <View style={styles.onlineRow}>
              <PulseLiveDot color={Colors.bull} size={6} />
              <Text style={styles.headerSub}>Copilot Marchés & Portefeuille</Text>
            </View>
          </View>
        </View>

        <View style={styles.headerActions}>
          <Pressable
            style={[styles.pillBtn, autoSpeak && styles.pillBtnActive]}
            onPress={() => {
              void hapticTap();
              setAutoSpeak((v) => !v);
            }}
          >
            <Ionicons
              name={autoSpeak ? 'volume-high' : 'volume-mute-outline'}
              size={16}
              color={autoSpeak ? '#FFFFFF' : Colors.textSecondary}
            />
          </Pressable>
          {messages.length > 0 ? (
            <Pressable style={styles.pillBtn} onPress={resetChat} hitSlop={6}>
              <Ionicons name="add-outline" size={20} color={Colors.textSecondary} />
            </Pressable>
          ) : null}
          <Pressable style={styles.pillBtn} onPress={toggleTheme} hitSlop={6}>
            <Ionicons
              name={isDark ? 'sunny-outline' : 'moon-outline'}
              size={17}
              color={isDark ? Colors.warn : Colors.accent2}
            />
          </Pressable>
        </View>
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={10}
      >
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={[
            styles.chatContent,
            messages.length === 0 && styles.chatContentEmpty,
          ]}
          keyboardShouldPersistTaps="handled"
        >
          {messages.length === 0 ? (
            <FadeSlideIn style={styles.welcomeWrap}>
              <LinearGradient colors={[...Gradients.aiHero]} style={styles.heroOrb}>
                <Ionicons name="sparkles" size={30} color="#38BDF8" />
              </LinearGradient>
              <Text style={styles.welcomeTitle}>Comment puis-je vous aider ?</Text>
              <Text style={styles.welcomeSub}>
                Cotations en direct, analyse de votre portefeuille, stratégies et explications financières.
              </Text>

              <View style={styles.starterGrid}>
                {STARTER_CARDS.map((card) => (
                  <ScalePressable
                    key={card.title}
                    containerStyle={styles.starterCardWrap}
                    style={styles.starterCard}
                    onPress={() => void sendPrompt(card.prompt)}
                  >
                    <View style={[styles.starterIcon, { backgroundColor: `${card.color}1E` }]}>
                      <Ionicons name={card.icon} size={18} color={card.color} />
                    </View>
                    <Text style={styles.starterTitle}>{card.title}</Text>
                    <Text style={styles.starterPrompt} numberOfLines={2}>
                      {card.prompt}
                    </Text>
                  </ScalePressable>
                ))}
              </View>
            </FadeSlideIn>
          ) : (
            messages.map((m) => {
              const isUser = m.role === 'user';
              const isSpeaking = speakingId === m.id;
              return (
                <View
                  key={m.id}
                  style={[styles.msgRow, isUser ? styles.msgRowUser : styles.msgRowBot]}
                >
                  {!isUser ? (
                    <LinearGradient colors={[...Gradients.energy]} style={styles.miniBot}>
                      <Ionicons name="sparkles" size={12} color="#FFFFFF" />
                    </LinearGradient>
                  ) : null}

                  <View
                    style={[
                      styles.bubble,
                      isUser ? styles.userBubble : styles.botBubble,
                    ]}
                  >
                    <Text style={[styles.msgText, isUser && styles.userMsgText]}>
                      {m.text}
                    </Text>

                    {m.quotes && m.quotes.length > 0 ? (
                      <View style={styles.quotesList}>
                        {m.quotes.map((q) => {
                          const pos = (q.changePct ?? 0) >= 0;
                          return (
                            <Pressable
                              key={q.symbol}
                              style={styles.quoteMini}
                              onPress={() => openQuoteTrade(q.symbol)}
                            >
                              <AssetAvatar symbol={q.symbol} size={28} />
                              <View style={{ flex: 1 }}>
                                <Text style={styles.quoteSym}>
                                  {formatDisplaySymbol(q.symbol)}
                                </Text>
                                <Text style={styles.quotePrice}>
                                  {formatPrice(q.price)}
                                </Text>
                              </View>
                              {q.changePct !== null && q.changePct !== undefined ? (
                                <Text
                                  style={[
                                    styles.quotePct,
                                    { color: pos ? Colors.bull : Colors.bear },
                                  ]}
                                >
                                  {formatPercent(q.changePct)}
                                </Text>
                              ) : null}
                              <Ionicons
                                name="chevron-forward"
                                size={14}
                                color={Colors.textMuted}
                              />
                            </Pressable>
                          );
                        })}
                      </View>
                    ) : null}

                    {!isUser ? (
                      <Pressable
                        style={styles.speakBtn}
                        onPress={() => toggleSpeak(m.id, m.text)}
                      >
                        <Ionicons
                          name={isSpeaking ? 'stop-circle-outline' : 'volume-high-outline'}
                          size={14}
                          color={isSpeaking ? Colors.warn : Colors.accent}
                        />
                        <Text
                          style={[
                            styles.speakTxt,
                            isSpeaking && { color: Colors.warn },
                          ]}
                        >
                          {isSpeaking ? 'Arrêter' : 'Écouter'}
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                </View>
              );
            })
          )}

          {sending ? (
            <View style={[styles.msgRow, styles.msgRowBot]}>
              <LinearGradient colors={[...Gradients.energy]} style={styles.miniBot}>
                <Ionicons name="sparkles" size={12} color="#FFFFFF" />
              </LinearGradient>
              <View style={[styles.bubble, styles.botBubble, styles.thinkingBubble]}>
                <BrandLoader compact label="Analyse des marchés en cours..." />
              </View>
            </View>
          ) : null}
        </ScrollView>

        {/* Barre de saisie flottante arrondie */}
        <View style={styles.composerOuter}>
          <View style={styles.composerPill}>
            <TextInput
              style={styles.input}
              value={input}
              onChangeText={setInput}
              placeholder="Posez une question à MarketSim IA..."
              placeholderTextColor={Colors.textMuted}
              returnKeyType="send"
              onSubmitEditing={() => void sendPrompt()}
            />
            <ScalePressable
              style={[
                styles.sendBtn,
                (!input.trim() || sending) && { opacity: 0.45 },
              ]}
              disabled={!input.trim() || sending}
              onPress={() => void sendPrompt()}
            >
              <LinearGradient colors={[...Gradients.energy]} style={styles.sendGrad}>
                <Ionicons name="arrow-up" size={18} color="#FFFFFF" />
              </LinearGradient>
            </ScalePressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const createStyles = (Colors: ThemePalette) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: Colors.surface0 },
    header: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingHorizontal: 16,
      paddingTop: 8,
      paddingBottom: 12,
      borderBottomWidth: 1,
      borderBottomColor: Colors.borderSubtle,
    },
    headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 11 },
    botBadge: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
    },
    headerTitle: { fontSize: 18, fontWeight: '900', color: Colors.textPrimary },
    onlineRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 1 },
    headerSub: { fontSize: 11.5, color: Colors.textTertiary },
    headerActions: { flexDirection: 'row', gap: 8 },
    pillBtn: {
      width: 38,
      height: 38,
      borderRadius: 19,
      backgroundColor: Colors.surface1,
      borderWidth: 1,
      borderColor: Colors.borderSubtle,
      alignItems: 'center',
      justifyContent: 'center',
    },
    pillBtnActive: { backgroundColor: Colors.accent, borderColor: Colors.accent },
    chatContent: { padding: 16, gap: 14, paddingBottom: 20 },
    chatContentEmpty: { flexGrow: 1, justifyContent: 'center' },
    welcomeWrap: { alignItems: 'center', gap: 10 },
    heroOrb: {
      width: 68,
      height: 68,
      borderRadius: 34,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 4,
    },
    welcomeTitle: {
      fontSize: 22,
      fontWeight: '900',
      color: Colors.textPrimary,
      textAlign: 'center',
      letterSpacing: -0.4,
    },
    welcomeSub: {
      fontSize: 13.5,
      color: Colors.textTertiary,
      textAlign: 'center',
      lineHeight: 20,
      maxWidth: 310,
      marginBottom: 12,
    },
    starterGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
      gap: 10,
      width: '100%',
    },
    starterCardWrap: {
      width: '48.2%',
    },
    starterCard: {
      width: '100%',
      backgroundColor: Colors.surface1,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: Colors.borderSubtle,
      padding: 14,
      gap: 6,
    },
    starterIcon: {
      width: 36,
      height: 36,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
    },
    starterTitle: { fontSize: 13.5, fontWeight: '800', color: Colors.textPrimary },
    starterPrompt: { fontSize: 11.5, color: Colors.textTertiary, lineHeight: 16 },
    msgRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
    msgRowUser: { justifyContent: 'flex-end' },
    msgRowBot: { justifyContent: 'flex-start' },
    miniBot: {
      width: 26,
      height: 26,
      borderRadius: 13,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 2,
    },
    bubble: {
      maxWidth: '82%',
      borderRadius: 20,
      paddingHorizontal: 15,
      paddingVertical: 12,
    },
    userBubble: {
      backgroundColor: Colors.accent,
      borderBottomRightRadius: 6,
    },
    botBubble: {
      backgroundColor: Colors.surface1,
      borderWidth: 1,
      borderColor: Colors.borderSubtle,
      borderBottomLeftRadius: 6,
    },
    msgText: { fontSize: 14, color: Colors.textPrimary, lineHeight: 21 },
    userMsgText: { color: '#FFFFFF', fontWeight: '600' },
    quotesList: { marginTop: 10, gap: 7 },
    quoteMini: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 9,
      backgroundColor: Colors.surface0,
      borderRadius: 12,
      paddingHorizontal: 10,
      paddingVertical: 8,
    },
    quoteSym: { fontSize: 12.5, fontWeight: '800', color: Colors.textPrimary },
    quotePrice: {
      fontSize: 11.5,
      color: Colors.textSecondary,
      fontVariant: ['tabular-nums'],
    },
    quotePct: { fontSize: 11.5, fontWeight: '800', fontVariant: ['tabular-nums'] },
    speakBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      alignSelf: 'flex-start',
      marginTop: 9,
      paddingHorizontal: 9,
      paddingVertical: 4,
      borderRadius: Radii.pill,
      backgroundColor: Colors.surface0,
    },
    speakTxt: { fontSize: 11, fontWeight: '700', color: Colors.accent },
    thinkingBubble: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    thinkingTxt: { fontSize: 12.5, color: Colors.textTertiary },
    composerOuter: {
      paddingHorizontal: 14,
      paddingVertical: 10,
      backgroundColor: Colors.surface0,
    },
    composerPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: Colors.surface1,
      borderRadius: 26,
      borderWidth: 1,
      borderColor: Colors.borderStrong,
      paddingLeft: 16,
      paddingRight: 6,
      height: 50,
    },
    input: { flex: 1, color: Colors.textPrimary, fontSize: 14 },
    sendBtn: { width: 38, height: 38, borderRadius: 19, overflow: 'hidden' },
    sendGrad: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  });
