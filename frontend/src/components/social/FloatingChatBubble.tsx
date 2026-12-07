import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Client, IMessage } from '@stomp/stompjs';
import {
  ArrowLeft,
  ExternalLink,
  MessageCircle,
  Send,
  UserPlus,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  DirectMessage,
  FriendItem,
  socialApi,
  SocialNotificationSummary,
} from '../../api/social';
import { useToast } from '../ui';
import { ChatComposer } from './ChatComposer';
import { MessageBubbleItem } from './MessageBubbleItem';

interface PopupPreview {
  senderId: number;
  senderPseudo: string;
  preview: string;
  messageId?: number;
}

export const FloatingChatBubble: React.FC = () => {
  const { user, token } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const toast = useToast();

  const isOnFullMessagesPage = location.pathname.startsWith('/app/messages');
  const sessionKey = user?.id && token ? `${user.id}_${token.slice(-16)}` : null;
  const loginNotifiedKey = sessionKey ? `ms_notif_chat_login_${sessionKey}` : null;
  const lastMsgIdKey = sessionKey ? `ms_notif_chat_lastid_${sessionKey}` : null;

  const getStoredLastMsgId = (): number => {
    if (!lastMsgIdKey) return 0;
    const raw = sessionStorage.getItem(lastMsgIdKey);
    const parsed = raw ? Number(raw) : 0;
    return Number.isFinite(parsed) ? parsed : 0;
  };

  const setStoredLastMsgId = (id: number) => {
    if (!lastMsgIdKey) return;
    const current = getStoredLastMsgId();
    if (id > current) {
      sessionStorage.setItem(lastMsgIdKey, String(id));
    }
  };

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [summary, setSummary] = useState<SocialNotificationSummary | null>(null);
  const [friends, setFriends] = useState<FriendItem[]>([]);
  const [activeFriend, setActiveFriend] = useState<FriendItem | null>(null);
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [loadingConv, setLoadingConv] = useState(false);

  // Instant reply notification bubble when a friend messages/replies
  const [replyPopup, setReplyPopup] = useState<PopupPreview | null>(null);
  const [quickReplyText, setQuickReplyText] = useState('');
  const [sendingQuickReply, setSendingQuickReply] = useState(false);

  const activeFriendRef = useRef<FriendItem | null>(null);
  const drawerOpenRef = useRef<boolean>(false);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    activeFriendRef.current = activeFriend;
  }, [activeFriend]);

  useEffect(() => {
    drawerOpenRef.current = drawerOpen;
  }, [drawerOpen]);

  const loadSummary = useCallback(async (isInitialLoginCheck = false) => {
    if (!user || !loginNotifiedKey) return;
    try {
      const data = await socialApi.getNotificationSummary();
      setSummary(data);

      const alreadyNotifiedAtLogin = sessionStorage.getItem(loginNotifiedKey) === '1';

      // Notification au login (UNE SEULE FOIS par session de connexion, même en changeant de module)
      if (isInitialLoginCheck && !alreadyNotifiedAtLogin) {
        sessionStorage.setItem(loginNotifiedKey, '1');
        if (data.totalUnreadMessages > 0 && data.unreadSenders.length > 0) {
          const first = data.unreadSenders[0];
          setStoredLastMsgId(first.latestMessageId || 0);
          toast.info(
            `💬 ${data.totalUnreadMessages} message(s) non lu(s)`,
            `Dernier message de @${first.senderPseudo} : ${first.latestPreview}`
          );
          if (!isOnFullMessagesPage) {
            setReplyPopup({
              senderId: first.senderId,
              senderPseudo: first.senderPseudo,
              preview: first.latestPreview,
              messageId: first.latestMessageId,
            });
          }
        }
        if (data.pendingFriendRequests > 0) {
          toast.info(
            `👥 ${data.pendingFriendRequests} demande(s) d'amitié`,
            'Ouvrez Messagerie & Amis pour accepter ou refuser.'
          );
        }
      } else if (data.unreadSenders.length > 0) {
        // Fallback polling : déclenche la bulle UNIQUEMENT si un NOUVEAU message (id supérieur) vient d'arriver
        const latest = data.unreadSenders[0];
        const lastKnownId = getStoredLastMsgId();
        if (
          latest.latestMessageId > lastKnownId &&
          !(drawerOpenRef.current && activeFriendRef.current?.friendUserId === latest.senderId) &&
          !isOnFullMessagesPage
        ) {
          setStoredLastMsgId(latest.latestMessageId);
          setReplyPopup({
            senderId: latest.senderId,
            senderPseudo: latest.senderPseudo,
            preview: latest.latestPreview,
            messageId: latest.latestMessageId,
          });
        }
      }
    } catch {
      // Silencieux si backend redémarre
    }
  }, [user, loginNotifiedKey, lastMsgIdKey, toast, isOnFullMessagesPage]);

  const loadFriends = useCallback(async () => {
    if (!user) return;
    try {
      const ov = await socialApi.getFriendsOverview();
      setFriends(ov.friends);
    } catch {
      // ignore
    }
  }, [user]);

  const openFriendConversation = useCallback(async (friend: FriendItem) => {
    setActiveFriend(friend);
    setDrawerOpen(true);
    setReplyPopup(null);
    setLoadingConv(true);
    try {
      const conv = await socialApi.getConversation(friend.friendUserId);
      setMessages(conv);
      await loadSummary(false);
      await loadFriends();
    } catch {
      // ignore
    } finally {
      setLoadingConv(false);
    }
  }, [loadSummary, loadFriends]);

  // Initial login check + lightweight 10s polling fallback
  useEffect(() => {
    if (!user) {
      return;
    }
    loadSummary(true);
    loadFriends();
    const interval = window.setInterval(() => {
      loadSummary(false);
    }, 10000);
    return () => window.clearInterval(interval);
  }, [user, loadSummary, loadFriends]);

  // Real-time STOMP subscription for instant incoming replies & notifications
  useEffect(() => {
    if (!user?.id) return;
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const host = window.location.hostname || 'localhost';
    const wsUrl = `${protocol}//${host}:8081/ws`;

    const client = new Client({
      brokerURL: wsUrl,
      reconnectDelay: 5000,
      heartbeatIncoming: 10000,
      heartbeatOutgoing: 10000,
      debug: () => {},
      onConnect: () => {
        client.subscribe(`/topic/user.${user.id}.messages`, (frame: IMessage) => {
          try {
            const incoming: DirectMessage = JSON.parse(frame.body);
            const currentOpenFriend = activeFriendRef.current;
            const isViewingThisConv =
              drawerOpenRef.current &&
              currentOpenFriend &&
              (incoming.senderId === currentOpenFriend.friendUserId ||
                incoming.recipientId === currentOpenFriend.friendUserId);

            if (isViewingThisConv) {
              setMessages((prev) =>
                prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming]
              );
              if (incoming.senderId !== user.id) {
                socialApi.markConversationRead(incoming.senderId).catch(() => {});
              }
            } else if (incoming.senderId !== user.id && !isOnFullMessagesPage) {
              setStoredLastMsgId(incoming.id);
              const previewText =
                incoming.messageType === 'VOICE'
                  ? `🎤 Message vocal${incoming.audioDurationSec ? ` (${incoming.audioDurationSec}s)` : ''}`
                  : incoming.content || 'Nouveau message';
              setReplyPopup({
                senderId: incoming.senderId,
                senderPseudo: incoming.senderPseudo,
                preview: previewText.slice(0, 90),
                messageId: incoming.id,
              });
            }

            loadSummary(false);
            loadFriends();
          } catch {
            // ignore parse
          }
        });

        client.subscribe(`/topic/user.${user.id}.notifications`, (frame: IMessage) => {
          try {
            const ev = JSON.parse(frame.body);
            if (ev.type === 'FRIEND_REQUEST') {
              toast.info('Nouvelle demande d’amitié', `@${ev.fromPseudo} souhaite vous ajouter en ami.`);
              loadSummary(false);
            } else if (ev.type === 'FRIEND_ACCEPTED') {
              toast.success('Demande d’amitié acceptée !', `@${ev.fromPseudo} fait maintenant partie de vos amis.`);
              loadFriends();
              loadSummary(false);
            }
          } catch {
            // ignore
          }
        });
      },
    });

    client.activate();
    return () => {
      client.deactivate();
    };
  }, [user?.id, isOnFullMessagesPage, loadSummary, loadFriends, toast]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, drawerOpen]);

  if (!user) return null;

  const totalBadge = (summary?.totalUnreadMessages ?? 0) + (summary?.pendingFriendRequests ?? 0);

  const handleQuickReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyPopup || !quickReplyText.trim() || sendingQuickReply) return;
    try {
      setSendingQuickReply(true);
      await socialApi.sendMessage({
        recipientId: replyPopup.senderId,
        messageType: 'TEXT',
        content: quickReplyText.trim(),
      });
      await socialApi.markConversationRead(replyPopup.senderId).catch(() => {});
      setQuickReplyText('');
      setReplyPopup(null);
      toast.success('Réponse envoyée', `Réponse envoyée à @${replyPopup.senderPseudo}.`);
      await loadSummary(false);
      await loadFriends();
    } catch (err: any) {
      toast.error('Erreur', err?.response?.data?.message || 'Envoi impossible.');
    } finally {
      setSendingQuickReply(false);
    }
  };

  const handleOpenPopupSender = async () => {
    if (!replyPopup) return;
    const match = friends.find((f) => f.friendUserId === replyPopup.senderId);
    if (match) {
      await openFriendConversation(match);
    } else {
      await openFriendConversation({
        friendshipId: 0,
        friendUserId: replyPopup.senderId,
        friendPseudo: replyPopup.senderPseudo,
        friendRole: 'USER',
        status: 'ACCEPTED',
        unreadCount: 0,
      });
    }
  };

  if (isOnFullMessagesPage) {
    return null;
  }

  return (
    <div className="fixed bottom-5 right-5 z-40 flex flex-col items-end gap-3">
      {/* Live Notification Reply Bubble */}
      {replyPopup && !drawerOpen && (
        <div className="w-80 rounded-2xl border border-sky-500/50 bg-[#0B1220]/96 backdrop-blur-xl p-3.5 shadow-2xl shadow-sky-500/20 space-y-2.5 animate-fadeIn">
          <div className="flex items-start justify-between gap-2">
            <button
              type="button"
              onClick={handleOpenPopupSender}
              className="text-left flex items-center gap-2 min-w-0"
            >
              <div className="h-8 w-8 rounded-xl bg-sky-500/20 border border-sky-400/40 flex items-center justify-center text-xs font-mono font-bold text-sky-300 shrink-0">
                {replyPopup.senderPseudo.slice(0, 2).toUpperCase()}
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-mono font-bold text-sky-300 truncate">
                  💬 @{replyPopup.senderPseudo} vous a écrit
                </div>
                <p className="text-xs text-slate-200 truncate">{replyPopup.preview}</p>
              </div>
            </button>
            <button
              type="button"
              onClick={() => setReplyPopup(null)}
              className="p-1 rounded-lg text-slate-500 hover:text-white hover:bg-slate-800"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <form onSubmit={handleQuickReply} className="flex items-center gap-1.5">
            <input
              type="text"
              value={quickReplyText}
              onChange={(e) => setQuickReplyText(e.target.value)}
              placeholder={`Répondre à @${replyPopup.senderPseudo}...`}
              className="flex-1 rounded-xl border border-slate-700 bg-[#070B14] px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:border-sky-400 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!quickReplyText.trim() || sendingQuickReply}
              className="p-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold disabled:opacity-40 transition"
              title="Réponse rapide"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>

          <div className="flex items-center justify-between text-[10px] pt-0.5">
            <button
              type="button"
              onClick={handleOpenPopupSender}
              className="text-sky-400 hover:text-sky-300 font-semibold"
            >
              Ouvrir le chat (Vocaux & Émojis) →
            </button>
            <button
              type="button"
              onClick={() => {
                setReplyPopup(null);
                navigate('/app/messages');
              }}
              className="text-slate-400 hover:text-white"
            >
              Plein écran
            </button>
          </div>
        </div>
      )}

      {/* Expandable Compact Chat Drawer */}
      {drawerOpen && (
        <div className="w-[340px] sm:w-[375px] h-[490px] max-h-[75vh] rounded-3xl border border-sky-500/35 bg-[#0B1220]/98 backdrop-blur-2xl shadow-2xl flex flex-col overflow-hidden">
          {/* Header */}
          <div className="flex items-center justify-between gap-2 border-b border-slate-800 bg-[#070B14] px-4 py-3">
            <div className="flex items-center gap-2 min-w-0">
              {activeFriend && (
                <button
                  type="button"
                  onClick={() => setActiveFriend(null)}
                  className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
              )}
              <div className="min-w-0">
                <div className="text-xs font-bold text-white truncate">
                  {activeFriend ? `@${activeFriend.friendPseudo}` : 'Messagerie MarketSim'}
                </div>
                <div className="text-[10px] text-slate-400 font-mono truncate">
                  {activeFriend ? 'Texte · Émojis · Vocaux' : `${friends.length} ami(s) connecté(s)`}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  navigate('/app/messages');
                }}
                title="Ouvrir la messagerie complète"
                className="p-1.5 rounded-lg text-slate-400 hover:text-sky-300 hover:bg-slate-800 transition"
              >
                <ExternalLink className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Drawer Body */}
          {!activeFriend ? (
            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {(summary?.pendingFriendRequests ?? 0) > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false);
                    navigate('/app/messages');
                  }}
                  className="w-full flex items-center justify-between rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200 hover:bg-amber-500/20 transition"
                >
                  <span className="flex items-center gap-2 font-semibold">
                    <UserPlus className="w-4 h-4 text-amber-400" />
                    {summary?.pendingFriendRequests} demande(s) d'amitié en attente
                  </span>
                  <span className="text-[10px] font-bold">Voir →</span>
                </button>
              )}

              {friends.length === 0 ? (
                <div className="py-12 text-center space-y-3 px-4">
                  <MessageCircle className="w-8 h-8 text-slate-600 mx-auto" />
                  <p className="text-xs text-slate-400">
                    Ajoutez un ami via son <span className="text-sky-300 font-mono">@pseudo</span> pour démarrer une discussion instantanée.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerOpen(false);
                      navigate('/app/messages');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500/20 border border-sky-500/40 px-3.5 py-2 text-xs font-bold text-sky-300 hover:bg-sky-500/30"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    Ajouter un ami
                  </button>
                </div>
              ) : (
                friends.map((f) => (
                  <button
                    key={f.friendshipId}
                    type="button"
                    onClick={() => openFriendConversation(f)}
                    className="w-full flex items-center justify-between gap-2.5 rounded-2xl border border-slate-800 bg-[#070B14] hover:border-sky-500/40 px-3 py-2.5 text-left transition"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-sky-500/25 to-indigo-500/25 border border-sky-500/30 flex items-center justify-center text-xs font-mono font-bold text-sky-300 shrink-0">
                        {f.friendPseudo.slice(0, 2).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white font-mono truncate">
                          @{f.friendPseudo}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate">
                          {f.lastMessagePreview || 'Cliquez pour démarrer la discussion'}
                        </div>
                      </div>
                    </div>
                    {f.unreadCount > 0 && (
                      <span className="h-5 min-w-[20px] px-1.5 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                        {f.unreadCount}
                      </span>
                    )}
                  </button>
                ))
              )}
            </div>
          ) : (
            <>
              <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
                {loadingConv ? (
                  <div className="py-12 text-center text-xs text-slate-400">Chargement...</div>
                ) : messages.length === 0 ? (
                  <div className="py-12 text-center text-xs text-slate-500">
                    Aucun message pour le moment. Envoyez un texte, un émoji ou un vocal !
                  </div>
                ) : (
                  messages.map((m) => (
                    <MessageBubbleItem
                      key={m.id}
                      message={m}
                      isMine={m.senderId === user.id}
                      compact
                      onNavigate={() => setDrawerOpen(false)}
                    />
                  ))
                )}
                <div ref={messagesEndRef} />
              </div>

              <div className="border-t border-slate-800 bg-[#070B14] p-2.5">
                <ChatComposer
                  compact
                  onSendText={async (txt) => {
                    const sent = await socialApi.sendMessage({
                      recipientId: activeFriend.friendUserId,
                      messageType: 'TEXT',
                      content: txt,
                    });
                    setMessages((prev) => (prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]));
                    loadFriends();
                  }}
                  onSendVoice={async (audioData, audioMime, durationSec) => {
                    const sent = await socialApi.sendMessage({
                      recipientId: activeFriend.friendUserId,
                      messageType: 'VOICE',
                      audioData,
                      audioMime,
                      audioDurationSec: durationSec,
                    });
                    setMessages((prev) => (prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]));
                    loadFriends();
                  }}
                  onError={(msg) => toast.error('Messagerie', msg)}
                />
              </div>
            </>
          )}
        </div>
      )}

      {/* Circular Floating Launcher Button */}
      <button
        type="button"
        onClick={() => {
          setDrawerOpen((prev) => !prev);
          setReplyPopup(null);
          if (!drawerOpen) {
            loadFriends();
            loadSummary(false);
          }
        }}
        title="Messagerie interne MarketSim"
        className="relative h-14 w-14 rounded-full bg-gradient-to-br from-sky-500 via-blue-600 to-indigo-600 text-white shadow-2xl shadow-sky-500/35 border border-sky-400/50 flex items-center justify-center hover:scale-105 active:scale-95 transition-transform"
      >
        {drawerOpen ? <X className="w-6 h-6" /> : <MessageCircle className="w-6 h-6" />}
        {totalBadge > 0 && !drawerOpen && (
          <span className="absolute -top-1 -right-1 h-6 min-w-[24px] px-1.5 rounded-full bg-rose-500 border-2 border-[#070B14] text-white text-[11px] font-black flex items-center justify-center animate-bounce">
            {totalBadge > 99 ? '99+' : totalBadge}
          </span>
        )}
      </button>
    </div>
  );
};
