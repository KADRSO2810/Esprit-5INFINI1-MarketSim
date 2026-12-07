import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  MessageSquareWarning,
  Search,
  Send,
  XCircle,
} from 'lucide-react';
import {
  AdminReclamationsDashboard,
  reclamationApi,
  ReclamationItem,
  ReclamationStatus,
} from '../../api/reclamation';
import { useToast } from '../ui';

interface AdminReclamationsPanelProps {
  dashboard: AdminReclamationsDashboard | null;
  onRefresh: () => Promise<void>;
}

export const AdminReclamationsPanel: React.FC<AdminReclamationsPanelProps> = ({
  dashboard,
  onRefresh,
}) => {
  const toast = useToast();
  const [filter, setFilter] = useState<'ALL' | ReclamationStatus>('ALL');
  const [search, setSearch] = useState('');
  const [activeTicketId, setActiveTicketId] = useState<number | null>(null);
  const [replyStatus, setReplyStatus] = useState<ReclamationStatus>('RESOLVED');
  const [replyText, setReplyText] = useState('');
  const [saving, setSaving] = useState(false);

  const list = dashboard?.reclamations ?? [];

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return list.filter((r) => {
      if (filter !== 'ALL' && r.status !== filter) return false;
      if (!q) return true;
      return (
        r.userPseudo.toLowerCase().includes(q) ||
        r.userEmail.toLowerCase().includes(q) ||
        r.subject.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q)
      );
    });
  }, [list, filter, search]);

  const openReplyBox = (rec: ReclamationItem) => {
    setActiveTicketId(rec.id);
    setReplyStatus((rec.status === 'OPEN' ? 'RESOLVED' : rec.status) as ReclamationStatus);
    setReplyText(rec.adminResponse || '');
  };

  const handleRespond = async (reclamationId: number) => {
    if (!replyText.trim()) {
      toast.warning('Réponse requise', 'Veuillez rédiger une réponse officielle pour le trader.');
      return;
    }
    try {
      setSaving(true);
      await reclamationApi.respondAsAdmin(reclamationId, {
        status: replyStatus,
        adminResponse: replyText.trim(),
      });
      toast.success('Réclamation mise à jour', 'La réponse officielle a été transmise au trader.');
      setActiveTicketId(null);
      setReplyText('');
      await onRefresh();
    } catch (err: any) {
      toast.error('Erreur', err?.response?.data?.message || 'Impossible de répondre.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* KPI Tiles */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-800 bg-[#0B1220] p-4">
          <span className="text-[10px] font-bold uppercase text-slate-400">Total Réclamations</span>
          <div className="font-mono text-2xl font-black text-white mt-1">{dashboard?.totalCount ?? 0}</div>
        </div>
        <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4">
          <span className="text-[10px] font-bold uppercase text-amber-300">Ouvertes (À traiter)</span>
          <div className="font-mono text-2xl font-black text-amber-300 mt-1">{dashboard?.openCount ?? 0}</div>
        </div>
        <div className="rounded-2xl border border-sky-500/35 bg-sky-500/10 p-4">
          <span className="text-[10px] font-bold uppercase text-sky-300">En Cours</span>
          <div className="font-mono text-2xl font-black text-sky-300 mt-1">{dashboard?.inProgressCount ?? 0}</div>
        </div>
        <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-4">
          <span className="text-[10px] font-bold uppercase text-emerald-300">Résolues</span>
          <div className="font-mono text-2xl font-black text-emerald-300 mt-1">{dashboard?.resolvedCount ?? 0}</div>
        </div>
      </div>

      {/* Main List */}
      <div className="rounded-3xl border border-slate-800 bg-[#0B1220] p-6 shadow-xl space-y-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <MessageSquareWarning className="w-5 h-5 text-rose-400" />
              Gestion des Réclamations & Plaintes Traders
            </h3>
            <p className="text-xs text-slate-400">
              Traitez les réclamations envoyées par les traders. Votre réponse est transmise en temps réel.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center rounded-xl border border-slate-800 bg-[#070B14] p-1 text-xs">
              {(
                [
                  { id: 'ALL', label: 'Toutes' },
                  { id: 'OPEN', label: 'Ouvertes' },
                  { id: 'IN_PROGRESS', label: 'En cours' },
                  { id: 'RESOLVED', label: 'Résolues' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setFilter(t.id)}
                  className={`rounded-lg px-3 py-1 text-[11px] font-bold transition ${
                    filter === t.id ? 'bg-rose-500 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher @pseudo ou objet..."
                className="rounded-xl border border-slate-700 bg-[#070B14] pl-8 pr-3 py-1.5 text-xs text-white placeholder-slate-500 focus:border-rose-400 focus:outline-none w-52"
              />
            </div>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-800 bg-[#070B14]/60 py-14 text-center text-xs text-slate-400">
            Aucune réclamation correspondant à ce filtre.
          </div>
        ) : (
          <div className="space-y-4">
            {filtered.map((rec) => {
              const isReplying = activeTicketId === rec.id;
              return (
                <div
                  key={rec.id}
                  className="rounded-2xl border border-slate-800 bg-[#070B14] p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-slate-400">#{rec.id}</span>
                      {rec.adminUnread && (
                        <span className="rounded-full bg-rose-500 px-2 py-0.5 text-[9px] font-black text-white uppercase">
                          NOUVEAU
                        </span>
                      )}
                      <span className="rounded-lg bg-sky-500/15 border border-sky-500/30 px-2.5 py-0.5 font-mono text-xs font-bold text-sky-300">
                        @{rec.userPseudo}
                      </span>
                      <span className="text-[11px] text-slate-500 font-mono">{rec.userEmail}</span>
                      <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] font-mono text-slate-300">
                        {rec.category}
                      </span>
                      <span
                        className={`rounded px-2 py-0.5 text-[10px] font-bold font-mono ${
                          rec.priority === 'URGENT'
                            ? 'bg-rose-500/20 text-rose-300'
                            : rec.priority === 'HIGH'
                            ? 'bg-amber-500/20 text-amber-300'
                            : 'bg-slate-800 text-slate-300'
                        }`}
                      >
                        {rec.priority}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold border ${
                          rec.status === 'RESOLVED'
                            ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                            : rec.status === 'IN_PROGRESS'
                            ? 'border-sky-500/40 bg-sky-500/15 text-sky-300'
                            : rec.status === 'REJECTED'
                            ? 'border-rose-500/40 bg-rose-500/15 text-rose-300'
                            : 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                        }`}
                      >
                        {rec.status === 'RESOLVED' ? (
                          <CheckCircle2 className="w-3 h-3" />
                        ) : rec.status === 'IN_PROGRESS' ? (
                          <AlertCircle className="w-3 h-3" />
                        ) : rec.status === 'REJECTED' ? (
                          <XCircle className="w-3 h-3" />
                        ) : (
                          <Clock className="w-3 h-3" />
                        )}
                        {rec.status}
                      </span>

                      <button
                        type="button"
                        onClick={() => (isReplying ? setActiveTicketId(null) : openReplyBox(rec))}
                        className="rounded-xl border border-violet-500/40 bg-violet-500/15 px-3 py-1 text-[11px] font-bold text-violet-200 hover:bg-violet-500/25 transition"
                      >
                        {isReplying ? 'Fermer' : rec.adminResponse ? 'Modifier réponse' : 'Répondre & Traiter'}
                      </button>
                    </div>
                  </div>

                  <div>
                    <h4 className="text-sm font-bold text-white">{rec.subject}</h4>
                    {rec.messages && rec.messages.length > 0 ? (
                      <div className="mt-2 space-y-2">
                        {rec.messages.map((m) => {
                          const fromAdmin = m.senderRole === 'ADMIN';
                          return (
                            <div
                              key={m.id}
                              className={`rounded-xl border p-3 text-xs leading-relaxed ${
                                fromAdmin
                                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-100 ml-5'
                                  : 'border-slate-800 bg-[#0B1220] text-slate-200 mr-5'
                              }`}
                            >
                              <div className="flex items-center justify-between text-[10px] font-mono mb-0.5">
                                <span className={fromAdmin ? 'text-emerald-300 font-bold' : 'text-sky-300 font-bold'}>
                                  {fromAdmin ? '👑 Admin' : `@${m.senderPseudo}`}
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
                    ) : (
                      <>
                        <p className="text-xs text-slate-300 mt-1 leading-relaxed whitespace-pre-wrap">
                          {rec.description}
                        </p>
                        {rec.adminResponse && !isReplying && (
                          <div className="mt-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-100">
                            <span className="font-bold text-emerald-300 block mb-0.5">Réponse Admin enregistrée :</span>
                            {rec.adminResponse}
                          </div>
                        )}
                      </>
                    )}
                  </div>

                  {isReplying && (
                    <div className="rounded-2xl border border-violet-500/35 bg-[#0B1220] p-4 space-y-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[11px] font-bold text-slate-400">Nouveau Statut :</span>
                        {(['IN_PROGRESS', 'RESOLVED', 'REJECTED'] as ReclamationStatus[]).map((st) => (
                          <button
                            key={st}
                            type="button"
                            onClick={() => setReplyStatus(st)}
                            className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                              replyStatus === st
                                ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                                : 'border-slate-700 bg-[#070B14] text-slate-400 hover:text-white'
                            }`}
                          >
                            {st === 'IN_PROGRESS' ? 'En cours' : st === 'RESOLVED' ? 'Résolue' : 'Rejetée'}
                          </button>
                        ))}
                      </div>

                      <textarea
                        rows={3}
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        placeholder="Rédigez la réponse officielle pour le trader..."
                        className="w-full rounded-xl border border-slate-700 bg-[#070B14] px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-violet-400 focus:outline-none"
                      />

                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setActiveTicketId(null)}
                          className="rounded-xl border border-slate-700 px-3.5 py-1.5 text-xs font-semibold text-slate-400 hover:text-white"
                        >
                          Annuler
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => handleRespond(rec.id)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 px-4 py-1.5 text-xs font-bold text-slate-950 hover:brightness-110 disabled:opacity-50"
                        >
                          <Send className="w-3.5 h-3.5" />
                          {saving ? 'Envoi...' : 'Enregistrer & Notifier le Trader'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
