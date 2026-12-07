import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Client, IMessage } from '@stomp/stompjs';
import {
  AtSign,
  Check,
  Copy,
  MessageCircle,
  Search,
  Swords,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
  Clock,
} from 'lucide-react';
import { AppShell } from '../components/layout/AppShell';
import { PageTransition, QuantOrbitalLoader, useToast } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import {
  DirectMessage,
  FriendItem,
  FriendsOverview,
  socialApi,
  UserSearchResult,
} from '../api/social';
import { ChatComposer } from '../components/social/ChatComposer';
import { MessageBubbleItem } from '../components/social/MessageBubbleItem';

export const MessagingPage: React.FC = () => {
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState<FriendsOverview | null>(null);
  const [selectedFriend, setSelectedFriend] = useState<FriendItem | null>(null);
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [loadingConv, setLoadingConv] = useState(false);

  // Add Friend by Pseudo
  const [pseudoInput, setPseudoInput] = useState('');
  const [searchResults, setSearchResults] = useState<UserSearchResult[]>([]);
  const [sendingRequest, setSendingRequest] = useState(false);
  const [copiedPseudo, setCopiedPseudo] = useState(false);

  const selectedFriendRef = useRef<FriendItem | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    selectedFriendRef.current = selectedFriend;
  }, [selectedFriend]);

  const loadOverview = useCallback(async () => {
    try {
      const ov = await socialApi.getFriendsOverview();
      setOverview(ov);
      // Si l'ami sélectionné existe toujours, synchroniser ses métadonnées
      if (selectedFriendRef.current) {
        const updated = ov.friends.find(
          (f) => f.friendUserId === selectedFriendRef.current?.friendUserId
        );
        if (updated) {
          setSelectedFriend(updated);
        }
      }
    } catch (err: any) {
      toast.error('Messagerie', err?.response?.data?.message || 'Impossible de charger vos amis.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  const openConversation = useCallback(async (friend: FriendItem) => {
    setSelectedFriend(friend);
    setLoadingConv(true);
    try {
      const conv = await socialApi.getConversation(friend.friendUserId);
      setMessages(conv);
      await loadOverview();
    } catch (err: any) {
      toast.error('Conversation', err?.response?.data?.message || 'Chargement impossible.');
    } finally {
      setLoadingConv(false);
    }
  }, [loadOverview, toast]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  // Live pseudo search
  useEffect(() => {
    const clean = pseudoInput.trim().replace(/^@/, '');
    if (clean.length < 2) {
      setSearchResults([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      try {
        const res = await socialApi.searchUsers(clean);
        setSearchResults(res);
      } catch {
        setSearchResults([]);
      }
    }, 260);
    return () => window.clearTimeout(timer);
  }, [pseudoInput]);

  // Real-time STOMP WebSocket subscription
  useEffect(() => {
    if (!user?.id) return;
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const host = window.location.hostname || 'localhost';
    const wsUrl = `${protocol}//${host}:8081/ws`;

    const client = new Client({
      brokerURL: wsUrl,
      reconnectDelay: 4000,
      debug: () => {},
      onConnect: () => {
        client.subscribe(`/topic/user.${user.id}.messages`, (frame: IMessage) => {
          try {
            const incoming: DirectMessage = JSON.parse(frame.body);
            const current = selectedFriendRef.current;
            if (
              current &&
              (incoming.senderId === current.friendUserId ||
                incoming.recipientId === current.friendUserId)
            ) {
              setMessages((prev) =>
                prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming]
              );
              if (incoming.senderId !== user.id) {
                socialApi.markConversationRead(incoming.senderId).catch(() => {});
              }
            } else if (incoming.senderId !== user.id) {
              toast.info(
                `💬 Nouveau message de @${incoming.senderPseudo}`,
                incoming.messageType === 'VOICE'
                  ? '🎤 Message vocal reçu'
                  : (incoming.content || '').slice(0, 80)
              );
            }
            loadOverview();
          } catch {
            // ignore
          }
        });

        client.subscribe(`/topic/user.${user.id}.notifications`, (frame: IMessage) => {
          try {
            const ev = JSON.parse(frame.body);
            if (ev.type === 'FRIEND_REQUEST' || ev.type === 'FRIEND_ACCEPTED' || ev.type === 'FRIEND_REJECTED') {
              loadOverview();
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
  }, [user?.id, loadOverview, toast]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSendFriendRequest = async (targetPseudo?: string) => {
    const clean = (targetPseudo ?? pseudoInput).trim().replace(/^@/, '');
    if (!clean) {
      toast.warning('Pseudo requis', 'Saisissez le pseudo unique de votre ami.');
      return;
    }
    try {
      setSendingRequest(true);
      await socialApi.sendFriendRequest(clean);
      toast.success('Demande envoyée !', `Demande d'amitié envoyée à @${clean}.`);
      setPseudoInput('');
      setSearchResults([]);
      await loadOverview();
    } catch (err: any) {
      toast.error(
        'Demande impossible',
        err?.response?.data?.message || err?.message || 'Utilisateur introuvable.'
      );
    } finally {
      setSendingRequest(false);
    }
  };

  const handleRespondRequest = async (friendshipId: number, accept: boolean, pseudo: string) => {
    try {
      await socialApi.respondFriendRequest(friendshipId, accept);
      toast.success(
        accept ? 'Ami ajouté !' : 'Demande refusée',
        accept
          ? `Vous pouvez désormais discuter avec @${pseudo} (texte, émojis & vocaux).`
          : `Demande de @${pseudo} refusée.`
      );
      await loadOverview();
    } catch (err: any) {
      toast.error('Erreur', err?.response?.data?.message || 'Action impossible.');
    }
  };

  const handleRemoveFriend = async (friendshipId: number, pseudo: string) => {
    try {
      await socialApi.removeFriend(friendshipId);
      if (selectedFriend?.friendshipId === friendshipId) {
        setSelectedFriend(null);
        setMessages([]);
      }
      toast.success('Relation supprimée', `@${pseudo} a été retiré.`);
      await loadOverview();
    } catch (err: any) {
      toast.error('Erreur', err?.response?.data?.message || 'Suppression impossible.');
    }
  };

  const myPseudo = user?.pseudo || user?.email?.split('@')[0] || 'trader';

  return (
    <AppShell title="Messagerie Interne & Amis" section="Communauté & Support" badge="LIVE CHAT">
      <PageTransition>
        {loading ? (
          <div className="py-24 flex justify-center">
            <QuantOrbitalLoader
              tone="cyan"
              title="Messagerie Interne MarketSim"
              subtitle="Chargement de votre liste d'amis, demandes et discussions..."
            />
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 min-h-[75vh]">
            {/* COLONNE GAUCHE : MON PSEUDO + AJOUTER AMI + DEMANDES + AMIS */}
            <div className="lg:col-span-4 space-y-4 flex flex-col">
              {/* Mon Pseudo Unique */}
              <div className="rounded-3xl border border-sky-500/30 bg-gradient-to-br from-[#0B1220] via-[#070B14] to-[#0D1A33] p-4 shadow-xl">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-sky-400 block">
                      Mon Pseudo Unique (Immuable)
                    </span>
                    <div className="text-base font-black font-mono text-white mt-0.5">
                      @{myPseudo}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(myPseudo);
                      setCopiedPseudo(true);
                      setTimeout(() => setCopiedPseudo(false), 2000);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/35 bg-sky-500/15 px-3 py-1.5 text-xs font-bold text-sky-300 hover:bg-sky-500/25 transition"
                  >
                    {copiedPseudo ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedPseudo ? 'Copié' : 'Partager'}
                  </button>
                </div>
              </div>

              {/* Ajouter un Ami par Pseudo */}
              <div className="rounded-3xl border border-slate-800 bg-[#0B1220] p-4 shadow-xl space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-2">
                  <UserPlus className="w-4 h-4 text-sky-400" />
                  Ajouter un Ami par @pseudo
                </h3>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleSendFriendRequest();
                  }}
                  className="flex items-center gap-2"
                >
                  <div className="relative flex-1">
                    <AtSign className="w-3.5 h-3.5 text-sky-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={pseudoInput}
                      onChange={(e) => setPseudoInput(e.target.value)}
                      placeholder="Rechercher ou saisir un pseudo..."
                      className="w-full rounded-xl border border-slate-700 bg-[#070B14] pl-8 pr-3 py-2 text-xs font-mono text-white placeholder-slate-500 focus:border-sky-400 focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={sendingRequest || !pseudoInput.trim()}
                    className="rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 px-3.5 py-2 text-xs font-bold text-white shadow-md hover:brightness-110 disabled:opacity-40 transition shrink-0"
                  >
                    Ajouter
                  </button>
                </form>

                {/* Résultats de recherche en direct */}
                {searchResults.length > 0 && (
                  <div className="space-y-1.5 pt-1 max-h-44 overflow-y-auto">
                    {searchResults.map((u) => (
                      <div
                        key={u.userId}
                        className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#070B14] px-3 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Search className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                          <span className="font-mono font-bold text-sky-300 truncate">@{u.pseudo}</span>
                        </div>
                        {u.relationStatus === 'ACCEPTED' ? (
                          <span className="text-[10px] font-bold text-emerald-400 flex items-center gap-1">
                            <UserCheck className="w-3 h-3" /> Ami
                          </span>
                        ) : u.relationStatus === 'PENDING_OUTGOING' ? (
                          <span className="text-[10px] font-bold text-amber-400">En attente</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleSendFriendRequest(u.pseudo)}
                            className="rounded-lg bg-sky-500/20 border border-sky-500/40 px-2.5 py-1 text-[10px] font-bold text-sky-300 hover:bg-sky-500/30"
                          >
                            {u.relationStatus === 'PENDING_INCOMING' ? 'Accepter' : '+ Ajouter'}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Demandes d'amitié reçues / envoyées */}
              {((overview?.incomingRequests?.length ?? 0) > 0 ||
                (overview?.outgoingRequests?.length ?? 0) > 0) && (
                <div className="rounded-3xl border border-amber-500/30 bg-amber-500/5 p-4 space-y-3">
                  {(overview?.incomingRequests?.length ?? 0) > 0 && (
                    <div className="space-y-2">
                      <span className="text-[11px] font-bold uppercase text-amber-300 block">
                        Demandes d'amitié reçues ({overview?.incomingRequests.length})
                      </span>
                      {overview?.incomingRequests.map((req) => (
                        <div
                          key={req.friendshipId}
                          className="flex items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-[#070B14] px-3 py-2"
                        >
                          <span className="text-xs font-mono font-bold text-white truncate">
                            @{req.pseudo}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleRespondRequest(req.friendshipId, true, req.pseudo)}
                              className="rounded-lg bg-emerald-500 hover:bg-emerald-400 px-2.5 py-1 text-[10px] font-bold text-slate-950"
                            >
                              Accepter
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRespondRequest(req.friendshipId, false, req.pseudo)}
                              className="rounded-lg border border-rose-500/40 bg-rose-500/15 p-1 text-rose-300 hover:bg-rose-500/25"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {(overview?.outgoingRequests?.length ?? 0) > 0 && (
                    <div className="space-y-1.5">
                      <span className="text-[10px] font-bold uppercase text-slate-400 block">
                        Demandes envoyées ({overview?.outgoingRequests.length})
                      </span>
                      {overview?.outgoingRequests.map((req) => (
                        <div
                          key={req.friendshipId}
                          className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#070B14] px-3 py-1.5 text-xs"
                        >
                          <span className="font-mono text-slate-300 flex items-center gap-1.5">
                            <Clock className="w-3 h-3 text-amber-400" />@{req.pseudo}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveFriend(req.friendshipId, req.pseudo)}
                            className="text-[10px] text-rose-400 hover:text-rose-300"
                          >
                            Annuler
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Liste des Amis */}
              <div className="rounded-3xl border border-slate-800 bg-[#0B1220] p-4 shadow-xl flex-1 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-2">
                    <Users className="w-4 h-4 text-emerald-400" />
                    Mes Amis ({overview?.friends?.length ?? 0})
                  </h3>
                </div>

                {!overview?.friends?.length ? (
                  <div className="py-10 text-center text-xs text-slate-500">
                    Aucun ami pour le moment. Envoyez une demande avec le @pseudo d'un camarade !
                  </div>
                ) : (
                  <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
                    {overview.friends.map((friend) => {
                      const active = selectedFriend?.friendUserId === friend.friendUserId;
                      return (
                        <div
                          key={friend.friendshipId}
                          onClick={() => openConversation(friend)}
                          className={`cursor-pointer flex items-center justify-between gap-2 rounded-2xl border p-3 transition ${
                            active
                              ? 'border-sky-400/70 bg-sky-500/15'
                              : 'border-slate-800 bg-[#070B14] hover:border-slate-700'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-sky-500/25 to-violet-500/25 border border-sky-500/30 flex items-center justify-center text-xs font-mono font-bold text-sky-300 shrink-0">
                              {friend.friendPseudo.slice(0, 2).toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-bold font-mono text-white truncate">
                                @{friend.friendPseudo}
                              </div>
                              <div className="text-[11px] text-slate-400 truncate">
                                {friend.lastMessagePreview || 'Démarrer la discussion'}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {friend.unreadCount > 0 && (
                              <span className="h-5 min-w-[20px] px-1.5 rounded-full bg-rose-500 text-white text-[10px] font-black flex items-center justify-center">
                                {friend.unreadCount}
                              </span>
                            )}
                            <button
                              type="button"
                              title="Retirer cet ami"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleRemoveFriend(friend.friendshipId, friend.friendPseudo);
                              }}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* COLONNE DROITE : CONVERSATION ACTIVE (TEXTE, ÉMOJIS & VOCAUX) */}
            <div className="lg:col-span-8 rounded-3xl border border-slate-800 bg-[#0B1220] shadow-2xl flex flex-col overflow-hidden min-h-[540px] max-h-[80vh]">
              {!selectedFriend ? (
                <div className="flex-1 flex flex-col items-center justify-center text-center p-8 space-y-3">
                  <div className="h-16 w-16 rounded-2xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400">
                    <MessageCircle className="w-8 h-8" />
                  </div>
                  <h3 className="text-lg font-bold text-white">Messagerie Interne MarketSim</h3>
                  <p className="text-xs text-slate-400 max-w-md leading-relaxed">
                    Sélectionnez un ami dans la liste à gauche pour échanger des <b>messages texte</b>, des <b>émojis</b>, des <b>messages vocaux</b> ou des invitations de <b>Duel 1v1</b> en temps réel.
                  </p>
                </div>
              ) : (
                <>
                  {/* Chat Header */}
                  <div className="flex items-center justify-between gap-3 border-b border-slate-800 bg-[#070B14] px-5 py-3.5">
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-sky-500/30 to-indigo-500/30 border border-sky-400/40 flex items-center justify-center text-sm font-mono font-black text-sky-300">
                        {selectedFriend.friendPseudo.slice(0, 2).toUpperCase()}
                      </div>
                      <div>
                        <div className="text-sm font-bold font-mono text-white">
                          @{selectedFriend.friendPseudo}
                        </div>
                        <div className="text-[11px] text-emerald-400 flex items-center gap-1.5">
                          <span className="h-2 w-2 rounded-full bg-emerald-400" />
                          Ami MarketSim · Texte, Émojis & Vocaux
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => navigate('/app/duels')}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-purple-500/40 bg-purple-500/15 px-3.5 py-2 text-xs font-bold text-purple-200 hover:bg-purple-500/25 transition"
                    >
                      <Swords className="w-4 h-4 text-purple-300" />
                      Défier en 1v1
                    </button>
                  </div>

                  {/* Messages Timeline */}
                  <div className="flex-1 overflow-y-auto p-5 space-y-3 bg-[#070B14]/45">
                    {loadingConv ? (
                      <div className="py-16 text-center text-xs text-slate-400">
                        Chargement de la discussion...
                      </div>
                    ) : messages.length === 0 ? (
                      <div className="py-16 text-center text-xs text-slate-500">
                        Démarrez la conversation avec @{selectedFriend.friendPseudo} — texte, émojis ou message vocal !
                      </div>
                    ) : (
                      messages.map((m) => (
                        <MessageBubbleItem
                          key={m.id}
                          message={m}
                          isMine={m.senderId === user?.id}
                        />
                      ))
                    )}
                    <div ref={messagesEndRef} />
                  </div>

                  {/* Composer */}
                  <div className="border-t border-slate-800 bg-[#070B14] p-4">
                    <ChatComposer
                      placeholder={`Écrire à @${selectedFriend.friendPseudo} (texte, émojis ou vocal)...`}
                      onSendText={async (txt) => {
                        const sent = await socialApi.sendMessage({
                          recipientId: selectedFriend.friendUserId,
                          messageType: 'TEXT',
                          content: txt,
                        });
                        setMessages((prev) =>
                          prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]
                        );
                        loadOverview();
                      }}
                      onSendVoice={async (audioData, audioMime, durationSec) => {
                        const sent = await socialApi.sendMessage({
                          recipientId: selectedFriend.friendUserId,
                          messageType: 'VOICE',
                          audioData,
                          audioMime,
                          audioDurationSec: durationSec,
                        });
                        setMessages((prev) =>
                          prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]
                        );
                        loadOverview();
                      }}
                      onError={(msg) => toast.error('Messagerie', msg)}
                    />
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </PageTransition>
    </AppShell>
  );
};
