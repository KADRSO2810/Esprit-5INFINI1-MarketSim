import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Client, IMessage } from '@stomp/stompjs';
import {
  CheckCircle2,
  ExternalLink,
  MessageSquareWarning,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  reclamationApi,
  ReclamationItem,
  ReclamationStatus,
} from '../../api/reclamation';
import { useToast } from '../ui';

/**
 * Bulle de Réclamation en temps réel (Bidirectionnelle) :
 * - Côté ADMIN : s'affiche automatiquement avec notification dès qu'un trader envoie
 *   une réclamation ou un suivi, et permet à l'Admin de choisir le statut et répondre
 *   directement depuis la bulle !
 * - Côté TRADER : s'affiche automatiquement dès que l'Admin traite et répond à une
 *   réclamation, et permet au trader de lire la réponse officielle et de répondre en suivi !
 */
export const ReclamationNotificationBubble: React.FC = () => {
  const { user, token } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();

  const isAdmin = user?.role === 'ADMIN';
  const sessionKey = user?.id && token ? `${user.id}_${token.slice(-16)}` : null;
  const loginNotifiedKey = sessionKey ? `ms_notif_rec_login_${sessionKey}` : null;
  const seenFpsKey = sessionKey ? `ms_notif_rec_fps_${sessionKey}` : null;

  const getSeenFps = (): Set<string> => {
    if (!seenFpsKey) return new Set();
    try {
      const raw = sessionStorage.getItem(seenFpsKey);
      return raw ? new Set(JSON.parse(raw) as string[]) : new Set();
    } catch {
      return new Set();
    }
  };

  const addSeenFps = (fps: string[]) => {
    if (!seenFpsKey) return;
    const set = getSeenFps();
    fps.forEach((f) => set.add(f));
    try {
      sessionStorage.setItem(seenFpsKey, JSON.stringify(Array.from(set).slice(-100)));
    } catch {
      // ignore
    }
  };

  const [items, setItems] = useState<ReclamationItem[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [open, setOpen] = useState(false);

  // Admin reply controls inside the bubble
  const [adminStatus, setAdminStatus] = useState<ReclamationStatus>('RESOLVED');
  const [replyText, setReplyText] = useState('');
  const [sending, setSending] = useState(false);

  const buildFingerprint = (rec: ReclamationItem) =>
    `${rec.id}:${rec.status}:${rec.messages?.length ?? 0}:${rec.adminResponse ?? ''}:${rec.lastMessageAt ?? ''}`;

  const fetchUnread = useCallback(
    async (isLoginCheck = false) => {
      if (!user || !loginNotifiedKey) return;
      try {
        const list = isAdmin
          ? await reclamationApi.getUnreadForAdmin()
          : await reclamationApi.getUnreadRepliesForTrader();

        setItems(list);

        const alreadyNotifiedAtLogin = sessionStorage.getItem(loginNotifiedKey) === '1';

        if (list.length > 0) {
          const newest = list[0];
          const fp = buildFingerprint(newest);
          const seenFps = getSeenFps();

          if (isLoginCheck && !alreadyNotifiedAtLogin) {
            sessionStorage.setItem(loginNotifiedKey, '1');
            addSeenFps(list.map(buildFingerprint));
            setSelectedId(newest.id);
            setOpen(true);
            toast.info(
              isAdmin
                ? `🚨 ${list.length} réclamation(s) à traiter`
                : `✅ Réponse Admin sur votre réclamation #${newest.id}`,
              isAdmin
                ? `De @${newest.userPseudo} : ${newest.subject}`
                : `Statut : ${newest.status} — Cliquez sur la bulle pour lire la réponse.`
            );
          } else if (!seenFps.has(fp)) {
            addSeenFps([fp]);
            setSelectedId(newest.id);
            setOpen(true);
          }
        } else if (isLoginCheck && !alreadyNotifiedAtLogin) {
          sessionStorage.setItem(loginNotifiedKey, '1');
        }
      } catch {
        // Silencieux si backend indisponible
      }
    },
    [user, isAdmin, loginNotifiedKey, seenFpsKey, toast]
  );

  // Initial check + 10s polling fallback
  useEffect(() => {
    if (!user) {
      setItems([]);
      setOpen(false);
      return;
    }
    fetchUnread(true);
    const interval = window.setInterval(() => fetchUnread(false), 10000);
    return () => window.clearInterval(interval);
  }, [user, fetchUnread]);

  // Real-time STOMP WebSocket subscription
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
        if (isAdmin) {
          client.subscribe('/topic/admin.reclamations', (frame: IMessage) => {
            try {
              const ev = JSON.parse(frame.body);
              const rec: ReclamationItem | undefined = ev.reclamation;
              if (!rec) return;

              if (ev.type === 'RECLAMATION_NEW' || ev.type === 'RECLAMATION_TRADER_REPLY') {
                addSeenFps([buildFingerprint(rec)]);
                setItems((prev) => [rec, ...prev.filter((r) => r.id !== rec.id)]);
                setSelectedId(rec.id);
                setOpen(true);
                toast.warning(
                  ev.type === 'RECLAMATION_NEW'
                    ? `🚨 Nouvelle réclamation #${rec.id} (@${rec.userPseudo})`
                    : `💬 Suivi réclamation #${rec.id} (@${rec.userPseudo})`,
                  rec.subject
                );
              } else if (ev.type === 'RECLAMATION_ADMIN_REPLIED') {
                setItems((prev) => prev.filter((r) => r.id !== rec.id));
              }
            } catch {
              // ignore
            }
          });
        } else {
          client.subscribe(`/topic/user.${user.id}.notifications`, (frame: IMessage) => {
            try {
              const ev = JSON.parse(frame.body);
              if (ev.type === 'RECLAMATION_UPDATED') {
                if (ev.reclamation) {
                  const rec: ReclamationItem = ev.reclamation;
                  addSeenFps([buildFingerprint(rec)]);
                  setItems((prev) => [rec, ...prev.filter((r) => r.id !== rec.id)]);
                  setSelectedId(rec.id);
                  setOpen(true);
                } else {
                  fetchUnread(false);
                }
              }
            } catch {
              // ignore
            }
          });
        }
      },
    });

    client.activate();
    return () => {
      client.deactivate();
    };
  }, [user?.id, isAdmin, toast, fetchUnread]);

  if (!user) return null;

  const activeRec = items.find((r) => r.id === selectedId) || items[0] || null;
  const unreadCount = items.length;

  // Hide the floating launcher when there are 0 unread items and drawer is closed
  if (unreadCount === 0 && !open) {
    return null;
  }

  const handleAdminReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRec || !replyText.trim() || sending) return;
    try {
      setSending(true);
      await reclamationApi.respondAsAdmin(activeRec.id, {
        status: adminStatus,
        adminResponse: replyText.trim(),
      });
      toast.success(
        `Réponse envoyée à @${activeRec.userPseudo}`,
        `Réclamation #${activeRec.id} mise à jour (${adminStatus}). Le trader est notifié en direct.`
      );
      setReplyText('');
      const remaining = items.filter((r) => r.id !== activeRec.id);
      setItems(remaining);
      setSelectedId(remaining[0]?.id ?? null);
      if (remaining.length === 0) {
        setOpen(false);
      }
    } catch (err: any) {
      toast.error('Erreur', err?.response?.data?.message || 'Impossible de répondre.');
    } finally {
      setSending(false);
    }
  };

  const handleTraderFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRec || !replyText.trim() || sending) return;
    try {
      setSending(true);
      await reclamationApi.replyAsTrader(activeRec.id, replyText.trim());
      toast.success('Message envoyé à l’Admin', `Votre suivi sur la réclamation #${activeRec.id} a été transmis.`);
      setReplyText('');
      const remaining = items.filter((r) => r.id !== activeRec.id);
      setItems(remaining);
      setSelectedId(remaining[0]?.id ?? null);
      if (remaining.length === 0) {
        setOpen(false);
      }
    } catch (err: any) {
      toast.error('Erreur', err?.response?.data?.message || 'Impossible d’envoyer votre message.');
    } finally {
      setSending(false);
    }
  };

  const handleMarkRead = async (recId: number) => {
    try {
      if (isAdmin) {
        await reclamationApi.markReadByAdmin(recId);
      } else {
        await reclamationApi.markReplyReadByTrader(recId);
      }
      const remaining = items.filter((r) => r.id !== recId);
      setItems(remaining);
      setSelectedId(remaining[0]?.id ?? null);
      if (remaining.length === 0) {
        setOpen(false);
      }
    } catch {
      // ignore
    }
  };

  return (
    <div className="fixed bottom-[154px] right-5 z-40 flex flex-col items-end gap-2">
      {open && activeRec && (
        <div
          className={`w-[355px] sm:w-[400px] max-h-[72vh] rounded-3xl border backdrop-blur-2xl shadow-2xl flex flex-col overflow-hidden ${
            isAdmin
              ? 'border-rose-500/50 bg-[#0B1220]/98 shadow-rose-500/20'
              : 'border-emerald-500/50 bg-[#0B1220]/98 shadow-emerald-500/20'
          }`}
        >
          {/* Header */}
          <div
            className={`flex items-center justify-between gap-2 border-b px-4 py-3 ${
              isAdmin
                ? 'border-rose-500/30 bg-gradient-to-r from-[#240B14] to-[#0B1220]'
                : 'border-emerald-500/30 bg-gradient-to-r from-[#07261C] to-[#0B1220]'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className={`h-9 w-9 rounded-xl flex items-center justify-center shrink-0 border ${
                  isAdmin
                    ? 'bg-rose-500/20 border-rose-400/40 text-rose-300'
                    : 'bg-emerald-500/20 border-emerald-400/40 text-emerald-300'
                }`}
              >
                {isAdmin ? <MessageSquareWarning className="w-5 h-5" /> : <ShieldCheck className="w-5 h-5" />}
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-white truncate">
                  {isAdmin
                    ? `Réclamation #${activeRec.id} · @${activeRec.userPseudo}`
                    : `Réponse Admin · Réclamation #${activeRec.id}`}
                </div>
                <div className="text-[10px] font-mono text-slate-300 truncate">
                  {activeRec.subject}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  navigate(isAdmin ? '/app/admin?tab=reclamations' : '/app/reclamations');
                }}
                title="Ouvrir la vue complète"
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800"
              >
                <ExternalLink className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Multi-ticket selector pill bar when > 1 unread */}
          {items.length > 1 && (
            <div className="flex items-center gap-1.5 overflow-x-auto border-b border-slate-800 bg-[#070B14] px-3 py-2">
              {items.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setSelectedId(r.id)}
                  className={`shrink-0 rounded-lg px-2.5 py-1 text-[10px] font-mono font-bold border transition ${
                    r.id === activeRec.id
                      ? isAdmin
                        ? 'border-rose-400 bg-rose-500/20 text-rose-200'
                        : 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                      : 'border-slate-800 bg-[#0B1220] text-slate-400 hover:text-white'
                  }`}
                >
                  #{r.id} {isAdmin ? `@${r.userPseudo}` : r.status}
                </button>
              ))}
            </div>
          )}

          {/* Meta badges */}
          <div className="flex flex-wrap items-center gap-1.5 px-4 pt-3 text-[10px] font-mono">
            <span className="rounded bg-slate-800 px-2 py-0.5 text-slate-300">{activeRec.category}</span>
            <span className="rounded bg-amber-500/15 border border-amber-500/35 px-2 py-0.5 text-amber-300">
              {activeRec.priority}
            </span>
            <span className="rounded bg-sky-500/15 border border-sky-500/35 px-2 py-0.5 text-sky-300 font-bold">
              {activeRec.status}
            </span>
          </div>

          {/* Conversation Thread */}
          <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2.5 max-h-[250px]">
            {(activeRec.messages && activeRec.messages.length > 0
              ? activeRec.messages
              : [
                  {
                    id: -1,
                    reclamationId: activeRec.id,
                    senderPseudo: activeRec.userPseudo,
                    senderRole: 'USER',
                    content: activeRec.description,
                    createdAt: activeRec.createdAt,
                  },
                  ...(activeRec.adminResponse
                    ? [
                        {
                          id: -2,
                          reclamationId: activeRec.id,
                          senderPseudo: 'admin',
                          senderRole: 'ADMIN',
                          content: activeRec.adminResponse,
                          createdAt: activeRec.updatedAt,
                        },
                      ]
                    : []),
                ]
            ).map((msg) => {
              const fromAdmin = msg.senderRole === 'ADMIN';
              return (
                <div
                  key={msg.id}
                  className={`rounded-2xl px-3 py-2 text-xs leading-relaxed ${
                    fromAdmin
                      ? 'bg-emerald-500/15 border border-emerald-500/35 text-emerald-50 ml-4'
                      : 'bg-[#121D32] border border-slate-700/80 text-slate-100 mr-4'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-0.5 text-[10px] font-mono">
                    <span className={fromAdmin ? 'text-emerald-300 font-bold' : 'text-sky-300 font-bold'}>
                      {fromAdmin ? '👑 Admin MarketSim' : `@${msg.senderPseudo}`}
                    </span>
                    <span className="text-slate-500">
                      {msg.createdAt
                        ? new Date(msg.createdAt).toLocaleTimeString('fr-FR', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : ''}
                    </span>
                  </div>
                  <div className="whitespace-pre-wrap">{msg.content}</div>
                </div>
              );
            })}
          </div>

          {/* Inline Reply Form (Admin OR Trader!) */}
          <form
            onSubmit={isAdmin ? handleAdminReply : handleTraderFollowUp}
            className="border-t border-slate-800 bg-[#070B14] p-3 space-y-2"
          >
            {isAdmin && (
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-bold text-slate-400">Statut :</span>
                {(['IN_PROGRESS', 'RESOLVED', 'REJECTED'] as ReclamationStatus[]).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setAdminStatus(st)}
                    className={`rounded-lg border px-2 py-0.5 text-[10px] font-bold transition ${
                      adminStatus === st
                        ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                        : 'border-slate-700 text-slate-400 hover:text-white'
                    }`}
                  >
                    {st === 'IN_PROGRESS' ? 'En cours' : st === 'RESOLVED' ? 'Résolue' : 'Rejetée'}
                  </button>
                ))}
              </div>
            )}

            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder={
                  isAdmin
                    ? `Répondre à @${activeRec.userPseudo} depuis la bulle...`
                    : 'Envoyer un message de suivi à l’Admin...'
                }
                className="flex-1 rounded-xl border border-slate-700 bg-[#0B1220] px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-emerald-400 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!replyText.trim() || sending}
                className={`p-2 rounded-xl font-bold text-slate-950 disabled:opacity-40 transition ${
                  isAdmin ? 'bg-amber-400 hover:bg-amber-300' : 'bg-emerald-400 hover:bg-emerald-300'
                }`}
                title="Envoyer"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center justify-between text-[10px] pt-0.5">
              <button
                type="button"
                onClick={() => handleMarkRead(activeRec.id)}
                className="inline-flex items-center gap-1 text-slate-400 hover:text-emerald-300 font-semibold"
              >
                <CheckCircle2 className="w-3 h-3" />
                Marquer comme lu
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  navigate(isAdmin ? '/app/admin?tab=reclamations' : '/app/reclamations');
                }}
                className="text-sky-400 hover:text-sky-300 font-semibold"
              >
                {isAdmin ? 'Gérer dans Admin →' : 'Voir toutes mes réclamations →'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Circular Floating Reclamation Notification Button */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title={
          isAdmin
            ? `${unreadCount} réclamation(s) trader non lue(s)`
            : `${unreadCount} réponse(s) Admin sur vos réclamations`
        }
        className={`relative h-13 w-13 p-3.5 rounded-full text-white shadow-2xl border flex items-center justify-center hover:scale-105 active:scale-95 transition-transform ${
          isAdmin
            ? 'bg-gradient-to-br from-rose-500 via-orange-500 to-amber-500 shadow-rose-500/40 border-rose-300/60'
            : 'bg-gradient-to-br from-emerald-500 via-teal-500 to-sky-500 shadow-emerald-500/40 border-emerald-300/60'
        }`}
      >
        {open ? (
          <X className="w-5 h-5" />
        ) : isAdmin ? (
          <MessageSquareWarning className="w-5 h-5" />
        ) : (
          <ShieldCheck className="w-5 h-5" />
        )}
        {unreadCount > 0 && !open && (
          <span className="absolute -top-1 -right-1 h-6 min-w-[24px] px-1.5 rounded-full bg-rose-600 border-2 border-[#070B14] text-white text-[11px] font-black flex items-center justify-center animate-bounce">
            {unreadCount}
          </span>
        )}
      </button>
    </div>
  );
};
