import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  MessageSquareWarning,
  RefreshCw,
  Send,
  ShieldCheck,
  XCircle,
  AlertCircle,
} from 'lucide-react';
import { AppShell } from '../components/layout/AppShell';
import { PageTransition, QuantOrbitalLoader, useToast } from '../components/ui';
import {
  reclamationApi,
  ReclamationCategory,
  ReclamationItem,
  ReclamationPriority,
} from '../api/reclamation';

const CATEGORY_OPTIONS: Array<{ value: ReclamationCategory; label: string }> = [
  { value: 'BUG_TECHNIQUE', label: 'Bug Technique / Affichage' },
  { value: 'DUEL_EQUITE', label: 'Duel 1v1 / Défi de l’Admin' },
  { value: 'PORTEFEUILLE_ORDRE', label: 'Portefeuille / Exécution d’Ordre' },
  { value: 'ACADEMIE_CERTIF', label: 'Académie / Certification & Reward' },
  { value: 'COMPORTEMENT_UTILISATEUR', label: 'Plainte Comportement Utilisateur' },
  { value: 'AUTRE', label: 'Autre Demande / Réclamation' },
];

const PRIORITY_OPTIONS: Array<{ value: ReclamationPriority; label: string; style: string }> = [
  { value: 'LOW', label: 'Basse', style: 'border-slate-700 text-slate-300' },
  { value: 'MEDIUM', label: 'Normale', style: 'border-sky-500/40 bg-sky-500/15 text-sky-300' },
  { value: 'HIGH', label: 'Haute', style: 'border-amber-500/40 bg-amber-500/15 text-amber-300' },
  { value: 'URGENT', label: 'Urgente', style: 'border-rose-500/40 bg-rose-500/15 text-rose-300' },
];

export const ReclamationsPage: React.FC = () => {
  const toast = useToast();
  const [searchParams] = useSearchParams();
  const [items, setItems] = useState<ReclamationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [category, setCategory] = useState<ReclamationCategory>('BUG_TECHNIQUE');
  const [priority, setPriority] = useState<ReclamationPriority>('MEDIUM');
  const [subject, setSubject] = useState(() => searchParams.get('subject') || '');
  const [description, setDescription] = useState(() => searchParams.get('description') || '');
  const [replyDrafts, setReplyDrafts] = useState<Record<number, string>>({});
  const [replyingId, setReplyingId] = useState<number | null>(null);

  const fetchMine = async () => {
    try {
      const data = await reclamationApi.getMine();
      setItems(data);
    } catch (err: any) {
      toast.error('Erreur', err?.response?.data?.message || 'Impossible de charger vos réclamations.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMine();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || description.trim().length < 10) {
      toast.warning(
        'Formulaire incomplet',
        'Indiquez un objet clair et décrivez votre réclamation en au moins 10 caractères.'
      );
      return;
    }

    try {
      setSubmitting(true);
      await reclamationApi.submit({
        category,
        priority,
        subject: subject.trim(),
        description: description.trim(),
      });
      toast.success(
        'Réclamation envoyée à l’Admin !',
        'Votre dossier a été transmis et vous serez notifié dès la réponse de l’administrateur.'
      );
      setSubject('');
      setDescription('');
      setPriority('MEDIUM');
      await fetchMine();
    } catch (err: any) {
      toast.error(
        'Envoi impossible',
        err?.response?.data?.message || err?.message || 'Erreur lors de l’envoi.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleFollowUpReply = async (reclamationId: number) => {
    const text = (replyDrafts[reclamationId] || '').trim();
    if (!text) return;
    try {
      setReplyingId(reclamationId);
      await reclamationApi.replyAsTrader(reclamationId, text);
      setReplyDrafts((prev) => ({ ...prev, [reclamationId]: '' }));
      toast.success('Suivi envoyé à l’Admin', 'Votre message a été ajouté à la conversation et notifié à l’administrateur.');
      await fetchMine();
    } catch (err: any) {
      toast.error('Erreur', err?.response?.data?.message || 'Impossible d’envoyer votre message.');
    } finally {
      setReplyingId(null);
    }
  };

  const renderStatusBadge = (status: string) => {
    switch (status) {
      case 'RESOLVED':
        return (
          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300">
            <CheckCircle2 className="w-3 h-3" /> RÉSOLUE
          </span>
        );
      case 'IN_PROGRESS':
        return (
          <span className="inline-flex items-center gap-1 rounded-full border border-sky-500/40 bg-sky-500/15 px-2.5 py-0.5 text-[10px] font-bold text-sky-300">
            <AlertCircle className="w-3 h-3" /> EN COURS
          </span>
        );
      case 'REJECTED':
        return (
          <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/40 bg-rose-500/15 px-2.5 py-0.5 text-[10px] font-bold text-rose-300">
            <XCircle className="w-3 h-3" /> REJETÉE
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-bold text-amber-300">
            <Clock className="w-3 h-3" /> OUVERTE
          </span>
        );
    }
  };

  return (
    <AppShell title="Centre de Réclamations & Plaintes" section="Communauté & Support" badge="SUPPORT ADMIN">
      <PageTransition>
        {loading ? (
          <div className="py-24 flex justify-center">
            <QuantOrbitalLoader
              tone="amber"
              title="Module Réclamations & Plaintes"
              subtitle="Chargement de votre historique de tickets..."
            />
          </div>
        ) : (
          <div className="space-y-6">
            {/* Header */}
            <div className="rounded-3xl border border-amber-500/30 bg-gradient-to-br from-[#0B1220] via-[#070B14] to-[#1A1308] p-6 shadow-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-500/40 bg-amber-500/15 text-amber-400">
                  <MessageSquareWarning className="w-6 h-6" />
                </div>
                <div>
                  <h1 className="text-xl font-bold text-white">
                    Déposer une Réclamation ou Plainte à l’Administrateur
                  </h1>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Signalez un incident technique, une plainte utilisateur, un problème sur un duel ou une demande sur vos certifications.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={fetchMine}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#070B14] px-3.5 py-2 text-xs font-semibold text-slate-300 hover:text-white transition self-start sm:self-center"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Actualiser
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* FORMULAIRE DE SOUMISSION */}
              <form
                onSubmit={handleSubmit}
                className="lg:col-span-5 rounded-3xl border border-slate-800 bg-[#0B1220] p-6 shadow-xl space-y-4 h-fit"
              >
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <Send className="w-4 h-4 text-amber-400" />
                  Nouvelle Réclamation / Plainte
                </h2>

                <div>
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block mb-1.5">
                    Catégorie
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as ReclamationCategory)}
                    className="w-full rounded-xl border border-slate-700 bg-[#070B14] px-3.5 py-2.5 text-xs text-white focus:border-amber-400 focus:outline-none"
                  >
                    {CATEGORY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block mb-1.5">
                    Niveau de Priorité
                  </label>
                  <div className="grid grid-cols-4 gap-2">
                    {PRIORITY_OPTIONS.map((p) => (
                      <button
                        key={p.value}
                        type="button"
                        onClick={() => setPriority(p.value)}
                        className={`rounded-xl border py-2 text-[11px] font-bold transition ${
                          priority === p.value
                            ? p.style
                            : 'border-slate-800 bg-[#070B14] text-slate-500 hover:text-slate-300'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block mb-1.5">
                    Objet
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={180}
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="ex: Signalement d'un problème sur mon duel / plainte..."
                    className="w-full rounded-xl border border-slate-700 bg-[#070B14] px-3.5 py-2.5 text-xs text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block mb-1.5">
                    Description Détaillée
                  </label>
                  <textarea
                    rows={5}
                    required
                    minLength={10}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Expliquez clairement les faits, l'heure ou le pseudo concerné pour permettre à l'Admin d'agir rapidement..."
                    className="w-full rounded-xl border border-slate-700 bg-[#070B14] px-3.5 py-2.5 text-xs text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none resize-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3 rounded-xl bg-gradient-to-r from-amber-400 via-amber-500 to-orange-500 text-slate-950 font-black text-xs shadow-lg shadow-amber-500/20 hover:brightness-110 disabled:opacity-50 transition flex items-center justify-center gap-2"
                >
                  <Send className="w-4 h-4" />
                  {submitting ? 'Transmission en cours...' : 'Transmettre ma Réclamation à l’Admin'}
                </button>
              </form>

              {/* HISTORIQUE DES RÉCLAMATIONS */}
              <div className="lg:col-span-7 rounded-3xl border border-slate-800 bg-[#0B1220] p-6 shadow-xl space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold text-white">
                    Mes Réclamations & Suivi ({items.length})
                  </h2>
                </div>

                {items.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-800 bg-[#070B14]/60 py-16 text-center space-y-2">
                    <MessageSquareWarning className="w-9 h-9 text-slate-600 mx-auto" />
                    <p className="text-sm font-semibold text-slate-300">Aucune réclamation soumise</p>
                    <p className="text-xs text-slate-500">
                      Utilisez le formulaire à gauche pour envoyer une plainte ou demande directement à l'administrateur.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {items.map((rec) => (
                      <div
                        key={rec.id}
                        className="rounded-2xl border border-slate-800 bg-[#070B14] p-4 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[11px] font-bold text-slate-500">
                              #{rec.id}
                            </span>
                            <span className="rounded-md bg-slate-800 px-2 py-0.5 text-[10px] font-mono text-slate-300">
                              {rec.category}
                            </span>
                            <span className="rounded-md border border-slate-700 px-2 py-0.5 text-[10px] font-mono text-amber-300">
                              {rec.priority}
                            </span>
                          </div>
                          {renderStatusBadge(rec.status)}
                        </div>

                        <div>
                          <h3 className="text-sm font-bold text-white">{rec.subject}</h3>
                          {(!rec.messages || rec.messages.length === 0) && (
                            <p className="text-xs text-slate-300 mt-1 leading-relaxed whitespace-pre-wrap">
                              {rec.description}
                            </p>
                          )}
                        </div>

                        {/* Fil de conversation Trader <-> Admin */}
                        {rec.messages && rec.messages.length > 0 ? (
                          <div className="space-y-2 pt-1">
                            {rec.messages.map((m) => {
                              const fromAdmin = m.senderRole === 'ADMIN';
                              return (
                                <div
                                  key={m.id}
                                  className={`rounded-xl border p-3 text-xs leading-relaxed ${
                                    fromAdmin
                                      ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-50 ml-4'
                                      : 'border-slate-800 bg-[#0B1220] text-slate-200 mr-4'
                                  }`}
                                >
                                  <div className="flex items-center justify-between text-[10px] font-mono mb-1">
                                    <span className={fromAdmin ? 'text-emerald-300 font-bold flex items-center gap-1' : 'text-sky-300 font-bold'}>
                                      {fromAdmin && <ShieldCheck className="w-3.5 h-3.5" />}
                                      {fromAdmin ? 'Réponse Officielle Administrateur' : `Vous (@${m.senderPseudo})`}
                                    </span>
                                    <span className="text-slate-500">
                                      {m.createdAt ? new Date(m.createdAt).toLocaleString('fr-FR') : ''}
                                    </span>
                                  </div>
                                  <p className="whitespace-pre-wrap">{m.content}</p>
                                </div>
                              );
                            })}
                          </div>
                        ) : rec.adminResponse ? (
                          <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3.5 space-y-1">
                            <div className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-300">
                              <ShieldCheck className="w-4 h-4" />
                              Réponse Officielle de l’Administrateur
                            </div>
                            <p className="text-xs text-slate-100 leading-relaxed whitespace-pre-wrap">
                              {rec.adminResponse}
                            </p>
                          </div>
                        ) : null}

                        {/* Réponse de suivi vers l'Admin */}
                        {rec.status !== 'REJECTED' && (
                          <div className="flex items-center gap-2 pt-1">
                            <input
                              type="text"
                              value={replyDrafts[rec.id] || ''}
                              onChange={(e) =>
                                setReplyDrafts((prev) => ({ ...prev, [rec.id]: e.target.value }))
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleFollowUpReply(rec.id);
                                }
                              }}
                              placeholder="Répondre à l’Administrateur dans cette conversation..."
                              className="flex-1 rounded-xl border border-slate-800 bg-[#0B1220] px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
                            />
                            <button
                              type="button"
                              disabled={!(replyDrafts[rec.id] || '').trim() || replyingId === rec.id}
                              onClick={() => handleFollowUpReply(rec.id)}
                              className="inline-flex items-center gap-1 rounded-xl bg-amber-500/20 border border-amber-500/40 px-3 py-2 text-xs font-bold text-amber-300 hover:bg-amber-500/30 disabled:opacity-40 transition"
                            >
                              <Send className="w-3.5 h-3.5" />
                              Envoyer
                            </button>
                          </div>
                        )}

                        <div className="text-[10px] font-mono text-slate-500 flex items-center justify-between pt-1 border-t border-slate-800/80">
                          <span>
                            Créée le{' '}
                            {rec.createdAt ? new Date(rec.createdAt).toLocaleString('fr-FR') : '—'}
                          </span>
                          {rec.resolvedAt && (
                            <span className="text-emerald-400">
                              Traitée le {new Date(rec.resolvedAt).toLocaleString('fr-FR')}
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </PageTransition>
    </AppShell>
  );
};
