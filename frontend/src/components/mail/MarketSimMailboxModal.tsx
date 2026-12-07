import React, { useEffect, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Clock,
  Gift,
  KeyRound,
  Mail,
  RefreshCw,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  getMyEmails,
  MailOutboxItem,
  resendVerificationEmail,
  UserMailboxResponse,
} from '../../api/auth';
import { useToast } from '../ui';

interface MarketSimMailboxModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const MAIL_TYPE_META: Record<string, { label: string; badgeClass: string; icon: React.ComponentType<{ className?: string }> }> = {
  REGISTER_CONFIRMATION: {
    label: 'Confirmation Inscription',
    badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-500/35',
    icon: ShieldCheck,
  },
  CERTIFICATION_EARNED: {
    label: 'Certification Obtenue',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
    icon: Award,
  },
  CERTIFICATION_REWARD: {
    label: 'Récompense Admin',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
    icon: Gift,
  },
  PASSWORD_RESET: {
    label: 'Reset Mot de Passe',
    badgeClass: 'bg-violet-500/15 text-violet-300 border-violet-500/35',
    icon: KeyRound,
  },
  PASSWORD_CHANGED: {
    label: 'Alerte Sécurité',
    badgeClass: 'bg-rose-500/15 text-rose-300 border-rose-500/35',
    icon: KeyRound,
  },
};

export const MarketSimMailboxModal: React.FC<MarketSimMailboxModalProps> = ({ isOpen, onClose }) => {
  const toast = useToast();
  const [data, setData] = useState<UserMailboxResponse | null>(null);
  const [selected, setSelected] = useState<MailOutboxItem | null>(null);
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);

  const loadMailbox = async () => {
    setLoading(true);
    try {
      const res = await getMyEmails();
      setData(res);
      if (res.emails.length > 0 && (!selected || !res.emails.some((e) => e.id === selected.id))) {
        setSelected(res.emails[0]);
      }
    } catch {
      toast.error('Boîte Mail', 'Impossible de charger vos emails MarketSim.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      loadMailbox();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleResend = async () => {
    try {
      setResending(true);
      const res = await resendVerificationEmail();
      toast.success('Email renvoyé', res.message);
      await loadMailbox();
    } catch {
      toast.error('Erreur', 'Impossible de renvoyer le mail de confirmation.');
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
      <div className="w-full max-w-5xl h-[82vh] rounded-3xl border border-sky-500/35 bg-[#0B1220] shadow-2xl flex flex-col overflow-hidden">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-[#070B14] px-5 py-3.5">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-sky-500/15 border border-sky-500/40 flex items-center justify-center text-sky-400">
              <Mail className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                Boîte Mail Officielle MarketSim
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-mono border ${
                    data?.smtpConfigured
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                      : 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                  }`}
                >
                  {data?.smtpConfigured ? 'ENVOI EMAIL ACTIF' : 'BOÎTE MARKETSIM'}
                </span>
              </h3>
              <p className="text-[11px] text-slate-400">
                Confirmation d’inscription, certificats obtenus, récompenses Admin et alertes de sécurité
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {data && !data.emailVerified && (
              <button
                type="button"
                disabled={resending}
                onClick={handleResend}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-[11px] font-bold text-amber-200 hover:bg-amber-500/25 disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                {resending ? 'Envoi...' : 'Renvoyer lien confirmation'}
              </button>
            )}
            <button
              type="button"
              onClick={loadMailbox}
              className="p-2 rounded-xl border border-slate-700 text-slate-300 hover:text-white hover:bg-slate-800"
              title="Actualiser"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl border border-slate-700 text-slate-300 hover:text-white hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Split Inbox */}
        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12">
          {/* Email List */}
          <div className="md:col-span-5 border-r border-slate-800 overflow-y-auto p-3 space-y-2 bg-[#080E1A]">
            {!data || data.emails.length === 0 ? (
              <div className="py-20 text-center space-y-2 px-4">
                <Mail className="w-8 h-8 text-slate-600 mx-auto" />
                <p className="text-xs font-semibold text-slate-300">Aucun email MarketSim reçu</p>
                <p className="text-[11px] text-slate-500">
                  Vos emails de confirmation, certificats, récompenses Admin et réinitialisations apparaîtront ici.
                </p>
              </div>
            ) : (
              data.emails.map((item) => {
                const meta = MAIL_TYPE_META[item.mailType] || {
                  label: item.mailType,
                  badgeClass: 'bg-slate-800 text-slate-300 border-slate-700',
                  icon: Mail,
                };
                const Icon = meta.icon;
                const active = selected?.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelected(item)}
                    className={`w-full text-left rounded-2xl border p-3.5 transition space-y-1.5 ${
                      active
                        ? 'border-sky-400/70 bg-sky-500/10 shadow-lg shadow-sky-500/10'
                        : 'border-slate-800 bg-[#0B1220] hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${meta.badgeClass}`}
                      >
                        <Icon className="w-3 h-3" />
                        {meta.label}
                      </span>
                      <span className="text-[10px] font-mono text-slate-500">
                        {item.createdAt ? new Date(item.createdAt).toLocaleString('fr-FR') : ''}
                      </span>
                    </div>
                    <div className="text-xs font-bold text-white line-clamp-1">{item.subject}</div>
                    {item.plainPreview && (
                      <p className="text-[11px] text-slate-400 line-clamp-2">{item.plainPreview}</p>
                    )}
                    <div className="flex items-center gap-1.5 text-[10px] font-mono pt-0.5">
                      {item.deliveryStatus === 'SENT' ? (
                        <span className="text-emerald-400 flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" /> Envoyé par email
                        </span>
                      ) : (
                        <span className="text-sky-400 flex items-center gap-1">
                          <Clock className="w-3 h-3" /> Boîte MarketSim
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* HTML Email Preview */}
          <div className="md:col-span-7 flex flex-col min-h-0 bg-[#050912]">
            {selected ? (
              <>
                <div className="border-b border-slate-800 px-5 py-3 space-y-1 bg-[#070B14]">
                  <div className="text-sm font-bold text-white">{selected.subject}</div>
                  <div className="text-[11px] font-mono text-slate-400 flex flex-wrap gap-3">
                    <span>À : {selected.recipientEmail}</span>
                    <span>·</span>
                    <span>Statut : {selected.deliveryStatus}</span>
                  </div>
                </div>
                <iframe
                  title={`mail-${selected.id}`}
                  srcDoc={selected.htmlBody}
                  sandbox="allow-same-origin allow-popups allow-top-navigation-by-user-activation"
                  className="flex-1 w-full bg-[#020617] border-0"
                />
              </>
            ) : (
              <div className="flex-1 flex items-center justify-center text-xs text-slate-500">
                Sélectionnez un email à gauche pour afficher son aperçu complet.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
