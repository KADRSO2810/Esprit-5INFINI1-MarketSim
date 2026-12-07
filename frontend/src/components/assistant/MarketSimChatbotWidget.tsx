import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  MessageSquareWarning,
  Send,
  Sparkles,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  assistantApi,
  AssistantActionLink,
  AssistantChatTurn,
  AssistantQuoteCard,
} from '../../api/assistant';
import { reclamationApi, ReclamationCategory, ReclamationPriority } from '../../api/reclamation';
import { useToast } from '../ui';

interface ChatEntry {
  id: string;
  sender: 'bot' | 'user';
  text: string;
  quoteCards?: AssistantQuoteCard[];
  actions?: AssistantActionLink[];
  showEscalation?: boolean;
  escalationSeed?: string;
  poweredBy?: string;
}

const QUICK_CHIPS = [
  { label: '🍎 Prix Apple (AAPL)', query: 'Quel est le prix d’une action Apple maintenant ?' },
  { label: '₿ Cours Bitcoin & ETH', query: 'Prix Bitcoin et Ethereum maintenant' },
  { label: '💼 Mon Portefeuille', query: 'Quel est l’état de mon portefeuille et mon solde ?' },
  { label: '🔥 Top Marché', query: 'Quelles actions montent le plus aujourd’hui ?' },
  { label: '📊 C’est quoi le RSI ?', query: 'Explique-moi le RSI et comment l’utiliser' },
  { label: '🚨 Problème (Admin)', query: 'J’ai un problème et je veux contacter l’admin en réclamation' },
];

export const MarketSimChatbotWidget: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();

  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [thinking, setThinking] = useState(false);
  const [entries, setEntries] = useState<ChatEntry[]>([
    {
      id: 'welcome',
      sender: 'bot',
      text:
        "Bonjour ! Je suis le **Copilote IA MarketSim**.\n\nPosez-moi **n'importe quelle question** :\n• **Prix en direct** d'une action, crypto, or ou devise *(ex: « prix action Apple », « cours Bitcoin », « prix de l'or »)*\n• **Votre portefeuille**, positions, news FinBERT & certificats\n• **Concepts Finance / Quant / Risque / Actuariat** & calculs\n• **Aide MarketSim** ou **réclamation directe avec l'Admin** en cas de problème !",
    },
  ]);

  // Embedded quick reclamation escalation form inside chatbot
  const [escalationOpen, setEscalationOpen] = useState(false);
  const [recCategory, setRecCategory] = useState<ReclamationCategory>('BUG_TECHNIQUE');
  const [recPriority, setRecPriority] = useState<ReclamationPriority>('HIGH');
  const [recSubject, setRecSubject] = useState('');
  const [recDesc, setRecDesc] = useState('');
  const [sendingRec, setSendingRec] = useState(false);

  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [entries, open, escalationOpen, thinking]);

  if (!user) return null;
  const isAdmin = user.role === 'ADMIN';

  const sendMessage = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || thinking) return;

    const userMsg: ChatEntry = {
      id: `u-${Date.now()}`,
      sender: 'user',
      text: trimmed,
    };

    const historyPayload: AssistantChatTurn[] = entries.slice(-6).map((e) => ({
      role: e.sender,
      text: e.text,
    }));

    setEntries((prev) => [...prev, userMsg]);
    setInput('');
    setThinking(true);

    try {
      const resp = await assistantApi.chat(trimmed, historyPayload);
      const botEntry: ChatEntry = {
        id: `b-${Date.now() + 1}`,
        sender: 'bot',
        text: resp.reply,
        quoteCards: resp.quoteCards,
        actions: resp.actions,
        showEscalation: !isAdmin && resp.suggestReclamation,
        escalationSeed: resp.escalationSeed || trimmed,
        poweredBy: resp.poweredBy,
      };
      setEntries((prev) => [...prev, botEntry]);
    } catch {
      setEntries((prev) => [
        ...prev,
        {
          id: `b-err-${Date.now()}`,
          sender: 'bot',
          text:
            "Le service d'assistance MarketSim est momentanément indisponible. Réessayez dans quelques secondes ou ouvrez directement une réclamation auprès de l'administrateur.",
          showEscalation: !isAdmin,
          escalationSeed: trimmed,
        },
      ]);
    } finally {
      setThinking(false);
    }
  };

  const openInlineEscalation = (seed?: string) => {
    setRecSubject(
      seed && seed.length <= 120
        ? `Assistance : ${seed.slice(0, 80)}`
        : 'Signalement d’un problème sur MarketSim'
    );
    setRecDesc(seed && seed.length >= 10 ? seed : '');
    setEscalationOpen(true);
  };

  const redirectToReclamationPage = (seed?: string) => {
    const params = new URLSearchParams();
    if (seed) {
      params.set('subject', `Problème signalé via Assistant : ${seed.slice(0, 70)}`);
      params.set('description', seed);
    }
    setOpen(false);
    navigate(`/app/reclamations${params.toString() ? `?${params.toString()}` : ''}`);
  };

  const handleQuickReclamationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recSubject.trim() || recDesc.trim().length < 10) {
      toast.warning(
        'Détails requis',
        'Saisissez un objet et au moins 10 caractères pour expliquer le problème.'
      );
      return;
    }
    try {
      setSendingRec(true);
      const created = await reclamationApi.submit({
        category: recCategory,
        priority: recPriority,
        subject: recSubject.trim(),
        description: recDesc.trim(),
      });
      setEscalationOpen(false);
      setRecSubject('');
      setRecDesc('');
      toast.success(
        `Réclamation #${created.id} transmise à l'Admin !`,
        'L’administrateur a reçu une notification en temps réel. Sa réponse apparaîtra dans votre bulle réclamation.'
      );
      setEntries((prev) => [
        ...prev,
        {
          id: `b-rec-${Date.now()}`,
          sender: 'bot',
          text: `Parfait ! Votre réclamation **#${created.id}** ("${created.subject}") a été envoyée à l'Administrateur. Dès qu'il la traite, une **bulle de réclamation** s'affichera automatiquement sur votre écran !`,
          actions: [{ label: 'Suivre mes Réclamations', to: '/app/reclamations' }],
        },
      ]);
    } catch (err: any) {
      toast.error(
        'Envoi impossible',
        err?.response?.data?.message || 'Erreur lors de l’envoi de la réclamation.'
      );
    } finally {
      setSendingRec(false);
    }
  };

  const renderFormattedText = (text: string) => {
    const parts = text.split(/(\*\*[^*]+\*\*|_[^_]+_)/g);
    return parts.map((p, idx) => {
      if (p.startsWith('**') && p.endsWith('**')) {
        return (
          <strong key={idx} className="text-white font-semibold">
            {p.slice(2, -2)}
          </strong>
        );
      }
      if (p.startsWith('_') && p.endsWith('_')) {
        return (
          <em key={idx} className="text-slate-400 not-italic">
            {p.slice(1, -1)}
          </em>
        );
      }
      return <React.Fragment key={idx}>{p}</React.Fragment>;
    });
  };

  return (
    <div className="fixed bottom-[88px] right-5 z-40 flex flex-col items-end gap-2">
      {open && (
        <div className="w-[355px] sm:w-[410px] h-[545px] max-h-[78vh] rounded-3xl border border-violet-500/40 bg-[#0B1220]/98 backdrop-blur-2xl shadow-2xl shadow-violet-500/20 flex flex-col overflow-hidden">
          {/* Header */}
          <div className="flex items-center justify-between gap-2 border-b border-slate-800 bg-gradient-to-r from-[#0F172A] via-[#1B1338] to-[#0B1220] px-4 py-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="h-9 w-9 rounded-xl bg-violet-500/20 border border-violet-400/40 flex items-center justify-center text-violet-300 shrink-0">
                <Bot className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-white flex items-center gap-1.5">
                  Copilote IA MarketSim
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 px-1.5 py-0.5 text-[9px] font-mono text-emerald-300">
                    <Sparkles className="w-2.5 h-2.5" /> LIVE DATA
                  </span>
                </div>
                <div className="text-[10px] text-slate-400 truncate">
                  Prix live · Portefeuille · Finance · Guide &amp; Support Admin
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1">
              {!isAdmin && !escalationOpen && (
                <button
                  type="button"
                  onClick={() => openInlineEscalation('')}
                  title="Ouvrir une réclamation directe avec l'Admin"
                  className="p-1.5 rounded-lg text-amber-400 hover:bg-amber-500/15 transition"
                >
                  <MessageSquareWarning className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Messages or Inline Escalation Form */}
          {escalationOpen && !isAdmin ? (
            <form onSubmit={handleQuickReclamationSubmit} className="flex-1 overflow-y-auto p-4 space-y-3">
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 flex items-start gap-2">
                <MessageSquareWarning className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div className="text-[11px] text-amber-100 leading-relaxed">
                  <strong>Conversation de Réclamation directe avec l’Admin</strong> : votre message déclenchera une bulle de notification en direct côté Administrateur.
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Catégorie</label>
                <select
                  value={recCategory}
                  onChange={(e) => setRecCategory(e.target.value as ReclamationCategory)}
                  className="w-full rounded-xl border border-slate-700 bg-[#070B14] px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
                >
                  <option value="BUG_TECHNIQUE">Bug Technique / Affichage</option>
                  <option value="PORTEFEUILLE_ORDRE">Portefeuille / Exécution d’Ordre</option>
                  <option value="DUEL_EQUITE">Duel 1v1 / Défi de l’Admin</option>
                  <option value="ACADEMIE_CERTIF">Académie / Certif &amp; Reward</option>
                  <option value="COMPORTEMENT_UTILISATEUR">Plainte Utilisateur</option>
                  <option value="AUTRE">Autre Demande</option>
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Priorité</label>
                <div className="grid grid-cols-4 gap-1.5">
                  {(['LOW', 'MEDIUM', 'HIGH', 'URGENT'] as ReclamationPriority[]).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setRecPriority(p)}
                      className={`py-1.5 rounded-lg border text-[10px] font-bold ${
                        recPriority === p
                          ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                          : 'border-slate-800 bg-[#070B14] text-slate-500'
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Objet</label>
                <input
                  type="text"
                  required
                  value={recSubject}
                  onChange={(e) => setRecSubject(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-[#070B14] px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                  Description du problème (min 10 car.)
                </label>
                <textarea
                  rows={4}
                  required
                  minLength={10}
                  value={recDesc}
                  onChange={(e) => setRecDesc(e.target.value)}
                  placeholder="Expliquez votre problème à l'Administrateur..."
                  className="w-full rounded-xl border border-slate-700 bg-[#070B14] px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none resize-none"
                />
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setEscalationOpen(false)}
                  className="px-3 py-2 rounded-xl border border-slate-700 text-xs text-slate-300 hover:text-white"
                >
                  Retour au Chat
                </button>
                <button
                  type="submit"
                  disabled={sendingRec}
                  className="flex-1 py-2 px-3 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {sendingRec ? 'Envoi...' : 'Envoyer à l’Admin'}
                </button>
              </div>
            </form>
          ) : (
            <>
              <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
                {entries.map((entry) => (
                  <div
                    key={entry.id}
                    className={`flex flex-col ${entry.sender === 'user' ? 'items-end' : 'items-start'}`}
                  >
                    {/* Live Quote Cards returned by backend */}
                    {entry.sender === 'bot' && entry.quoteCards && entry.quoteCards.length > 0 && (
                      <div className="w-[92%] mb-1.5 space-y-1.5">
                        {entry.quoteCards.map((card) => {
                          const positive = (card.changePct ?? 0) >= 0;
                          return (
                            <div
                              key={card.symbol}
                              className="rounded-2xl border border-sky-500/35 bg-gradient-to-r from-[#0A1628] to-[#101C32] px-3.5 py-2.5 flex items-center justify-between gap-2 shadow-md"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="font-mono text-xs font-black text-sky-300">
                                    {card.symbol.replace('BINANCE:', '')}
                                  </span>
                                  <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-mono text-slate-400">
                                    {card.source}
                                  </span>
                                </div>
                                <div className="text-[11px] text-slate-300 truncate">{card.displayName}</div>
                              </div>
                              <div className="text-right shrink-0">
                                <div className="font-mono text-sm font-black text-white">
                                  ${Number(card.price).toLocaleString('en-US', {
                                    minimumFractionDigits: card.price < 1 ? 4 : 2,
                                    maximumFractionDigits: card.price < 1 ? 4 : 2,
                                  })}
                                </div>
                                {card.changePct != null && (
                                  <div
                                    className={`inline-flex items-center gap-0.5 font-mono text-[10px] font-bold ${
                                      positive ? 'text-emerald-400' : 'text-rose-400'
                                    }`}
                                  >
                                    {positive ? (
                                      <TrendingUp className="w-3 h-3" />
                                    ) : (
                                      <TrendingDown className="w-3 h-3" />
                                    )}
                                    {positive ? '+' : ''}
                                    {Number(card.changePct).toFixed(2)}%
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    <div
                      className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                        entry.sender === 'user'
                          ? 'bg-violet-600 text-white rounded-br-sm'
                          : 'bg-[#111B2E] border border-slate-800 text-slate-200 rounded-bl-sm'
                      }`}
                    >
                      {renderFormattedText(entry.text)}
                    </div>

                    {entry.sender === 'bot' &&
                      ((entry.actions && entry.actions.length > 0) || entry.showEscalation) && (
                        <div className="mt-1.5 flex flex-wrap gap-1.5 max-w-[94%]">
                          {entry.actions?.map((act) => (
                            <button
                              key={act.label}
                              type="button"
                              onClick={() => {
                                setOpen(false);
                                navigate(act.to);
                              }}
                              className="inline-flex items-center gap-1 rounded-xl border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 text-[11px] font-bold text-sky-300 hover:bg-sky-500/25 transition"
                            >
                              {act.label} <ArrowRight className="w-3 h-3" />
                            </button>
                          ))}
                          {entry.showEscalation && !isAdmin && (
                            <>
                              <button
                                type="button"
                                onClick={() => openInlineEscalation(entry.escalationSeed)}
                                className="inline-flex items-center gap-1 rounded-xl border border-amber-500/45 bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-300 hover:bg-amber-500/25 transition"
                              >
                                <MessageSquareWarning className="w-3 h-3" />
                                Contacter Admin (Réclamation)
                              </button>
                              <button
                                type="button"
                                onClick={() => redirectToReclamationPage(entry.escalationSeed)}
                                className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-[#070B14] px-2.5 py-1 text-[11px] font-semibold text-slate-300 hover:text-white transition"
                              >
                                Page Réclamations →
                              </button>
                            </>
                          )}
                        </div>
                      )}
                  </div>
                ))}

                {thinking && (
                  <div className="flex items-start">
                    <div className="rounded-2xl rounded-bl-sm bg-[#111B2E] border border-violet-500/30 px-3.5 py-2 text-xs text-violet-300 flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full bg-violet-400 animate-ping" />
                      Analyse en cours (données marché en direct)...
                    </div>
                  </div>
                )}

                {/* Quick suggestion chips */}
                <div className="pt-1 flex flex-wrap gap-1.5">
                  {QUICK_CHIPS.filter((c) => !isAdmin || !c.label.includes('Problème')).map((chip) => (
                    <button
                      key={chip.label}
                      type="button"
                      disabled={thinking}
                      onClick={() => sendMessage(chip.query)}
                      className="rounded-full border border-slate-700/80 bg-[#070B14] hover:border-violet-400/60 hover:text-violet-200 px-2.5 py-1 text-[10px] font-medium text-slate-300 transition disabled:opacity-40"
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>

                <div ref={endRef} />
              </div>

              {/* Input bar */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  sendMessage(input);
                }}
                className="border-t border-slate-800 bg-[#070B14] p-2.5 flex items-center gap-1.5"
              >
                <input
                  type="text"
                  value={input}
                  disabled={thinking}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Prix Apple, Bitcoin, mon solde, RSI, calcul, problème..."
                  className="flex-1 rounded-xl border border-slate-700 bg-[#0B1220] px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-violet-400 focus:outline-none disabled:opacity-50"
                />
                <button
                  type="submit"
                  disabled={!input.trim() || thinking}
                  className="p-2 rounded-xl bg-gradient-to-r from-violet-500 to-indigo-600 text-white disabled:opacity-40 hover:brightness-110 transition"
                  title="Envoyer"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </>
          )}
        </div>
      )}

      {/* Circular Launcher */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title="Copilote IA MarketSim (Prix live, Finance, Aide & Réclamation)"
        className="relative h-13 w-13 p-3.5 rounded-full bg-gradient-to-br from-violet-500 via-purple-600 to-indigo-600 text-white shadow-2xl shadow-violet-500/35 border border-violet-400/50 flex items-center justify-center hover:scale-105 active:scale-95 transition-transform"
      >
        {open ? <X className="w-5 h-5" /> : <Bot className="w-5 h-5" />}
      </button>
    </div>
  );
};
