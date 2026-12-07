import React, { useEffect, useState } from 'react';
import { CheckCircle2, Clock, Mail, RefreshCw, Search } from 'lucide-react';
import { AdminMailboxResponse, getAdminMailOutbox, MailOutboxItem } from '../../api/auth';

export const AdminMailerOutboxPanel: React.FC = () => {
  const [data, setData] = useState<AdminMailboxResponse | null>(null);
  const [selected, setSelected] = useState<MailOutboxItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const res = await getAdminMailOutbox();
      setData(res);
      if (res.emails.length > 0 && !selected) {
        setSelected(res.emails[0]);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const filtered = (data?.emails ?? []).filter((e) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      e.recipientEmail.toLowerCase().includes(q) ||
      e.subject.toLowerCase().includes(q) ||
      e.mailType.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-4">
      <div className="rounded-3xl border border-sky-500/30 bg-[#0B1220] p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-sky-500/15 border border-sky-500/40 flex items-center justify-center text-sky-400">
            <Mail className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              Journal MarketSim Mailer
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-mono border ${
                  data?.smtpConfigured
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                    : 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                }`}
              >
                {data?.smtpConfigured ? 'ENVOI ACTIF' : 'BOÎTE MARKETSIM'}
              </span>
            </h3>
            <p className="text-xs text-slate-400">
              Suivi de tous les emails automatiques : confirmations d’inscription, certifications, récompenses Admin et réinitialisations mot de passe.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filtrer email, type ou objet..."
              className="rounded-xl border border-slate-700 bg-[#070B14] pl-8 pr-3 py-1.5 text-xs text-white focus:border-sky-400 focus:outline-none w-56"
            />
          </div>
          <button
            type="button"
            onClick={load}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#070B14] px-3 py-1.5 text-xs font-semibold text-slate-300 hover:text-white"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Actualiser
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 h-[560px]">
        <div className="lg:col-span-5 rounded-3xl border border-slate-800 bg-[#0B1220] p-3 overflow-y-auto space-y-2">
          {filtered.length === 0 ? (
            <div className="py-16 text-center text-xs text-slate-500">Aucun email archivé pour le moment.</div>
          ) : (
            filtered.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setSelected(item)}
                className={`w-full text-left rounded-2xl border p-3 transition space-y-1 ${
                  selected?.id === item.id
                    ? 'border-sky-400/70 bg-sky-500/10'
                    : 'border-slate-800 bg-[#070B14] hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                  <span className="px-2 py-0.5 rounded bg-slate-800 text-sky-300 font-bold">{item.mailType}</span>
                  <span className="text-slate-500">
                    {item.createdAt ? new Date(item.createdAt).toLocaleString('fr-FR') : ''}
                  </span>
                </div>
                <div className="text-xs font-bold text-white truncate">{item.subject}</div>
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span className="font-mono truncate">{item.recipientEmail}</span>
                  {item.deliveryStatus === 'SENT' ? (
                    <span className="text-emerald-400 flex items-center gap-1 shrink-0 text-[10px]">
                      <CheckCircle2 className="w-3 h-3" /> Envoyé
                    </span>
                  ) : (
                    <span className="text-amber-300 flex items-center gap-1 shrink-0 text-[10px]">
                      <Clock className="w-3 h-3" /> {item.deliveryStatus}
                    </span>
                  )}
                </div>
              </button>
            ))
          )}
        </div>

        <div className="lg:col-span-7 rounded-3xl border border-slate-800 bg-[#070B14] overflow-hidden flex flex-col">
          {selected ? (
            <>
              <div className="border-b border-slate-800 px-4 py-3 space-y-0.5">
                <div className="text-sm font-bold text-white">{selected.subject}</div>
                <div className="text-[11px] font-mono text-slate-400">
                  Destinataire : {selected.recipientEmail} · Type : {selected.mailType} · Statut : {selected.deliveryStatus}
                </div>
              </div>
              <iframe
                title={`admin-mail-${selected.id}`}
                srcDoc={selected.htmlBody}
                sandbox="allow-same-origin allow-popups allow-top-navigation-by-user-activation"
                className="flex-1 w-full bg-[#020617] border-0"
              />
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center text-xs text-slate-500">
              Sélectionnez un email à gauche pour visualiser le rendu HTML envoyé.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
