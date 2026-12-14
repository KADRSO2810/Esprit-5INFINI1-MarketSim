import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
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
import { Client, IMessage } from '@stomp/stompjs';
import { extractApiError } from '../../api/client';
import {
  ChatMessageItem,
  getConversation,
  getFriendsOverview,
  respondFriendRequest,
  sendDirectMessage,
  sendFriendRequest,
  SocialFriend,
  SocialOverview,
} from '../../api/extendedEndpoints';
import { AmbientBackground } from '../../components/AmbientBackground';
import { BrandLoader } from '../../components/BrandLoader';
import { GlassCard } from '../../components/GlassCard';
import { SubScreenHeader } from '../../components/SubScreenHeader';
import { WS_URL } from '../../config/env';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import type { HubStackParamList } from '../../navigation/types';
import { hapticError, hapticSuccess, hapticTap } from '../../services/haptics';
import { getCachedSync } from '../../services/apiCache';
import { Radii, type ThemePalette } from '../../theme/tokens';
import { formatShortTime } from '../../utils/format';
import { ensureTextEncodingPolyfill } from '../../utils/textPolyfill';

type Props = NativeStackScreenProps<HubStackParamList, 'SocialChat'>;

export const SocialChatScreen: React.FC<Props> = ({ navigation }) => {
  const { user } = useAuth();
  const { colors: Colors } = useTheme();
  const styles = useMemo(() => createStyles(Colors), [Colors]);
  const [overview, setOverview] = useState<SocialOverview | null>(
    () => getCachedSync<SocialOverview>('social:friends')
  );
  const [addPseudo, setAddPseudo] = useState('');
  const [loading, setLoading] = useState(() => !getCachedSync<SocialOverview>('social:friends'));
  const [sendingReq, setSendingReq] = useState(false);

  const [activeFriend, setActiveFriend] = useState<SocialFriend | null>(null);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [msgText, setMsgText] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);

  const activeFriendRef = useRef<SocialFriend | null>(null);
  const chatScrollRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null);

  useEffect(() => {
    activeFriendRef.current = activeFriend;
  }, [activeFriend]);

  const loadFriends = useCallback(async (forceRefresh = false) => {
    if (!getCachedSync<SocialOverview>('social:friends') || forceRefresh) setLoading(true);
    try {
      const ov = await getFriendsOverview(forceRefresh);
      setOverview(ov);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadFriends(false);
    }, [loadFriends])
  );

  // Réception temps réel WebSocket STOMP (Web Google ↔ Mobile Android instantané)
  useEffect(() => {
    if (!user?.id || user.id <= 0) return;

    ensureTextEncodingPolyfill();
    const client = new Client({
      brokerURL: WS_URL,
      reconnectDelay: 5000,
      heartbeatIncoming: 15000,
      heartbeatOutgoing: 15000,
      debug: () => {},
      onConnect: () => {
        client.subscribe(`/topic/user.${user.id}.messages`, (frame: IMessage) => {
          try {
            const incoming = JSON.parse(frame.body) as ChatMessageItem;
            const cur = activeFriendRef.current;
            if (
              cur &&
              (incoming.senderId === cur.friendUserId || incoming.recipientId === cur.friendUserId)
            ) {
              setMessages((prev) =>
                prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming]
              );
              if (incoming.senderId !== user.id) {
                void hapticTap();
              }
              setTimeout(() => chatScrollRef.current?.scrollToEnd({ animated: true }), 80);
            }
            void loadFriends(true);
          } catch {
            // ignore
          }
        });

        client.subscribe(`/topic/user.${user.id}.notifications`, () => {
          void loadFriends(true);
        });
      },
    });

    client.activate();
    return () => {
      void client.deactivate();
    };
  }, [user?.id, loadFriends]);

  // Synchronisation de secours toutes les 5s pendant qu'une conversation est ouverte
  useEffect(() => {
    if (!activeFriend) return;
    const friendId = activeFriend.friendUserId;
    const timer = setInterval(() => {
      void getConversation(friendId)
        .then((conv) => {
          setMessages((prev) => (conv.length !== prev.length ? conv : prev));
        })
        .catch(() => {});
    }, 5000);
    return () => clearInterval(timer);
  }, [activeFriend]);

  const handleAddFriend = async () => {
    if (!addPseudo.trim()) return;
    setSendingReq(true);
    try {
      await sendFriendRequest(addPseudo);
      await hapticSuccess();
      setAddPseudo('');
      Alert.alert('Demande envoyée', 'Votre invitation d’ami a été envoyée.');
      await loadFriends();
    } catch (err) {
      await hapticError();
      Alert.alert('Erreur', extractApiError(err));
    } finally {
      setSendingReq(false);
    }
  };

  const handleRespond = async (id: number, accept: boolean) => {
    try {
      await respondFriendRequest(id, accept);
      await hapticSuccess();
      await loadFriends();
    } catch (err) {
      Alert.alert('Erreur', extractApiError(err));
    }
  };

  const openChat = async (friend: SocialFriend) => {
    void hapticTap();
    setActiveFriend(friend);
    try {
      const conv = await getConversation(friend.friendUserId);
      setMessages(conv);
      setTimeout(() => chatScrollRef.current?.scrollToEnd({ animated: false }), 100);
    } catch {
      setMessages([]);
    }
  };

  const handleSendMsg = async () => {
    if (!activeFriend || !msgText.trim() || sendingMsg) return;
    const text = msgText.trim();
    setMsgText('');
    setSendingMsg(true);
    try {
      const created = await sendDirectMessage(activeFriend.friendUserId, text);
      setMessages((prev) => (prev.some((m) => m.id === created.id) ? prev : [...prev, created]));
      setTimeout(() => chatScrollRef.current?.scrollToEnd({ animated: true }), 80);
      await hapticTap();
    } catch (err) {
      await hapticError();
      Alert.alert('Message', extractApiError(err));
    } finally {
      setSendingMsg(false);
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <AmbientBackground />
      <SubScreenHeader
        title="Amis & Messagerie"
        subtitle="Réseau de traders @pseudo · Temps réel"
        onBack={() => navigation.goBack()}
        showPrivacyEye={false}
      />

      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl refreshing={loading} onRefresh={() => void loadFriends(true)} tintColor={Colors.accent} />
        }
      >
        <GlassCard accentBar padding={14}>
          <Text style={styles.sectionTitle}>Ajouter un trader par @pseudo</Text>
          <View style={styles.addRow}>
            <TextInput
              style={styles.input}
              value={addPseudo}
              onChangeText={setAddPseudo}
              placeholder="@pseudo_ami"
              placeholderTextColor={Colors.textMuted}
              autoCapitalize="none"
            />
            <Pressable
              style={styles.addBtn}
              disabled={sendingReq}
              onPress={() => void handleAddFriend()}
            >
              <Ionicons name="person-add" size={17} color={Colors.surface0} />
            </Pressable>
          </View>
        </GlassCard>

        {overview?.incomingRequests?.length ? (
          <GlassCard padding={14}>
            <Text style={styles.sectionTitle}>
              Demandes reçues ({overview.incomingRequests.length})
            </Text>
            {overview.incomingRequests.map((req) => (
              <View key={req.friendshipId} style={styles.reqRow}>
                <Text style={styles.friendName}>@{req.pseudo}</Text>
                <View style={styles.reqBtns}>
                  <Pressable
                    style={styles.acceptBtn}
                    onPress={() => void handleRespond(req.friendshipId, true)}
                  >
                    <Text style={styles.acceptTxt}>Accepter</Text>
                  </Pressable>
                  <Pressable
                    style={styles.declineBtn}
                    onPress={() => void handleRespond(req.friendshipId, false)}
                  >
                    <Text style={styles.declineTxt}>Refuser</Text>
                  </Pressable>
                </View>
              </View>
            ))}
          </GlassCard>
        ) : null}

        {loading && !overview ? (
          <BrandLoader label="Chargement de vos amis..." />
        ) : !overview?.friends?.length ? (
          <GlassCard padding={22}>
            <Text style={styles.empty}>
              Aucun ami connecté pour le moment. Ajoutez un @pseudo ci-dessus pour discuter !
            </Text>
          </GlassCard>
        ) : (
          overview.friends.map((f) => (
            <Pressable key={f.friendshipId} onPress={() => void openChat(f)}>
              <GlassCard padding={14}>
                <View style={styles.friendRow}>
                  <View style={styles.avatar}>
                    <Text style={styles.avatarTxt}>
                      {f.friendPseudo.charAt(0).toUpperCase()}
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.friendName}>@{f.friendPseudo}</Text>
                    <Text style={styles.preview} numberOfLines={1}>
                      {f.lastMessagePreview || 'Touchez pour démarrer la conversation'}
                    </Text>
                  </View>
                  {f.unreadCount > 0 ? (
                    <View style={styles.unreadPill}>
                      <Text style={styles.unreadTxt}>{f.unreadCount}</Text>
                    </View>
                  ) : (
                    <Ionicons name="chatbubble-ellipses-outline" size={18} color={Colors.accent} />
                  )}
                </View>
              </GlassCard>
            </Pressable>
          ))
        )}
      </ScrollView>

      {/* Modale Chat Direct */}
      <Modal
        visible={!!activeFriend}
        animationType="slide"
        onRequestClose={() => setActiveFriend(null)}
      >
        <SafeAreaView style={styles.root}>
          <SubScreenHeader
            title={`@${activeFriend?.friendPseudo || ''}`}
            subtitle="Messagerie directe MarketSim"
            onBack={() => setActiveFriend(null)}
            showPrivacyEye={false}
          />
          <KeyboardAvoidingView
            style={{ flex: 1 }}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
            <ScrollView ref={chatScrollRef} contentContainerStyle={styles.chatScroll}>
              {messages.map((m) => {
                const mine = m.senderId === user?.id;
                return (
                  <View
                    key={m.id}
                    style={[styles.msgBubble, mine ? styles.msgMine : styles.msgOther]}
                  >
                    <Text style={[styles.msgTxt, mine && { color: Colors.surface0 }]}>
                      {m.content || '[Message vocal]'}
                    </Text>
                    <Text style={[styles.msgTime, mine && { color: 'rgba(6,10,19,0.65)' }]}>
                      {formatShortTime(m.createdAt)}
                    </Text>
                  </View>
                );
              })}
            </ScrollView>
            <View style={styles.composer}>
              <TextInput
                style={styles.input}
                value={msgText}
                onChangeText={setMsgText}
                placeholder="Écrire un message..."
                placeholderTextColor={Colors.textMuted}
                onSubmitEditing={() => void handleSendMsg()}
              />
              <Pressable style={styles.addBtn} onPress={() => void handleSendMsg()}>
                <Ionicons name="send" size={17} color={Colors.surface0} />
              </Pressable>
            </View>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
};

const createStyles = (Colors: ThemePalette) => StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.surface0 },
  scroll: { padding: 14, paddingBottom: 28, gap: 12 },
  sectionTitle: { fontSize: 13, fontWeight: '800', color: Colors.textPrimary, marginBottom: 10 },
  addRow: { flexDirection: 'row', gap: 8 },
  input: {
    flex: 1,
    height: 44,
    backgroundColor: Colors.surface0,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    borderRadius: Radii.md,
    paddingHorizontal: 12,
    color: Colors.textPrimary,
    fontSize: 13.5,
  },
  addBtn: {
    width: 44,
    height: 44,
    borderRadius: Radii.md,
    backgroundColor: Colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reqRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: Colors.borderSubtle,
  },
  reqBtns: { flexDirection: 'row', gap: 8 },
  acceptBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: Colors.bullSoft },
  acceptTxt: { fontSize: 11.5, fontWeight: '800', color: Colors.bull },
  declineBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: Colors.bearSoft },
  declineTxt: { fontSize: 11.5, fontWeight: '800', color: Colors.bear },
  friendRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 13,
    backgroundColor: Colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarTxt: { fontSize: 16, fontWeight: '900', color: Colors.accent },
  friendName: { fontSize: 14.5, fontWeight: '800', color: Colors.textPrimary },
  preview: { fontSize: 12, color: Colors.textTertiary, marginTop: 2 },
  unreadPill: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: Colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  unreadTxt: { fontSize: 11, fontWeight: '900', color: Colors.surface0 },
  empty: { fontSize: 12.5, color: Colors.textMuted, textAlign: 'center' },
  chatScroll: { padding: 14, gap: 8 },
  msgBubble: { maxWidth: '82%', padding: 11, borderRadius: Radii.md },
  msgMine: { alignSelf: 'flex-end', backgroundColor: Colors.accent },
  msgOther: {
    alignSelf: 'flex-start',
    backgroundColor: Colors.surface1,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
  },
  msgTxt: { fontSize: 13.5, color: Colors.textPrimary },
  msgTime: { fontSize: 9.5, color: Colors.textMuted, marginTop: 4, textAlign: 'right' },
  composer: {
    flexDirection: 'row',
    gap: 8,
    padding: 10,
    borderTopWidth: 1,
    borderTopColor: Colors.borderSubtle,
    backgroundColor: Colors.surface1,
  },
});
