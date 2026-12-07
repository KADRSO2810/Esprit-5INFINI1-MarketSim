import React, { useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Clock,
  Crown,
  DollarSign,
  Gift,
  RefreshCw,
  Search,
  Sliders,
  Sparkles,
  Trophy,
  X,
  Zap,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import {
  adminApi,
  AdminCertificationsDashboard,
  AdminUserCertification,
  GrantCertificationRewardRequest,
} from '../../api/admin';
import { useToast } from '../ui';

interface AdminCertificationRewardsPanelProps {
  dashboard: AdminCertificationsDashboard | null;
  onRefresh: () => Promise<void>;
}

const REWARD_TYPE_OPTIONS = [
  {
    code: 'PACK_COMPLET',
    label: 'Pack Complet (Recommandé)',
    desc: 'Cash Portefeuille + Points XP Académie + Mention PDF + Statut VIP',
  },
  {
    code: 'CAPITAL_BONUS',
    label: 'Bonus Cash Portefeuille',
    desc: 'Crédit direct sur le solde Paper Trading',
  },
  {
    code: 'LEADERBOARD_XP_BOOST',
    label: 'Boost Points XP Académie',
    desc: 'Points d’excellence officiels ajoutés au profil académique',
  },
  {
    code: 'DISTINCTION_TITLE',
    label: 'Mention Honorifique PDF',
    desc: 'Titre gravé sur le Certificat officiel téléchargeable',
  },
  {
    code: 'VIP_DESK_PRIVILEGE',
    label: 'Privilège VIP Salle de Marché',
    desc: 'Statut exclusif affiché sur le profil académique',
  },
] as const;

export const AdminCertificationRewardsPanel: React.FC<AdminCertificationRewardsPanelProps> = ({
  dashboard,
  onRefresh,
}) => {
  const toast = useToast();
  const [filterStatus, setFilterStatus] = useState<'ALL' | 'PENDING' | 'REWARDED'>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [showPresetsCatalog, setShowPresetsCatalog] = useState<boolean>(false);
  const [quickGrantingKey, setQuickGrantingKey] = useState<string | null>(null);

  // Customization modal state
  const [modalTarget, setModalTarget] = useState<AdminUserCertification | null>(null);
  const [rewardType, setRewardType] = useState<string>('PACK_COMPLET');
  const [rewardTitle, setRewardTitle] = useState<string>('');
  const [cashBonusAmount, setCashBonusAmount] = useState<number>(0);
  const [xpBonusPoints, setXpBonusPoints] = useState<number>(0);
  const [honorsTitle, setHonorsTitle] = useState<string>('');
  const [vipPrivilegeLabel, setVipPrivilegeLabel] = useState<string>('');
  const [adminNote, setAdminNote] = useState<string>('');
  const [submittingCustom, setSubmittingCustom] = useState<boolean>(false);

  const certifications = dashboard?.certifications ?? [];
  const presets = dashboard?.rewardPresets ?? [];

  const filteredCertifications = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return certifications.filter((c) => {
      if (filterStatus === 'PENDING' && c.rewarded) return false;
      if (filterStatus === 'REWARDED' && !c.rewarded) return false;
      if (!q) return true;
      return (
        c.userEmail.toLowerCase().includes(q) ||
        c.userName.toLowerCase().includes(q) ||
        c.certificateTitle.toLowerCase().includes(q) ||
        c.badgeCode.toLowerCase().includes(q)
      );
    });
  }, [certifications, filterStatus, searchQuery]);

  const openCustomModal = (cert: AdminUserCertification) => {
    const preset = cert.recommendedPreset;
    setModalTarget(cert);
    setRewardType(preset.rewardType || 'PACK_COMPLET');
    setRewardTitle(preset.rewardTitle);
    setCashBonusAmount(Number(preset.cashBonusAmount || 0));
    setXpBonusPoints(Number(preset.xpBonusPoints || 0));
    setHonorsTitle(preset.honorsTitle || '');
    setVipPrivilegeLabel(preset.vipPrivilegeLabel || '');
    setAdminNote(
      `Félicitations ${cert.userName} pour l'obtention de la certification "${cert.certificateTitle}" avec ${Number(cert.quizScorePct).toFixed(0)}% !`
    );
  };

  const applyRewardTypeMode = (newType: string) => {
    setRewardType(newType);
    if (!modalTarget) return;
    const p = modalTarget.recommendedPreset;
    if (newType === 'PACK_COMPLET') {
      setCashBonusAmount(Number(p.cashBonusAmount || 0));
      setXpBonusPoints(Number(p.xpBonusPoints || 0));
      setHonorsTitle(p.honorsTitle || '');
      setVipPrivilegeLabel(p.vipPrivilegeLabel || '');
    } else if (newType === 'CAPITAL_BONUS') {
      setCashBonusAmount(Number(p.cashBonusAmount || 5000));
      setXpBonusPoints(0);
      setHonorsTitle('');
      setVipPrivilegeLabel('');
    } else if (newType === 'LEADERBOARD_XP_BOOST') {
      setCashBonusAmount(0);
      setXpBonusPoints(Number(p.xpBonusPoints || 500));
      setHonorsTitle('');
      setVipPrivilegeLabel('');
    } else if (newType === 'DISTINCTION_TITLE') {
      setCashBonusAmount(0);
      setXpBonusPoints(0);
      setHonorsTitle(p.honorsTitle || `Mention Très Bien · ${modalTarget.certificateTitle}`);
      setVipPrivilegeLabel('');
    } else if (newType === 'VIP_DESK_PRIVILEGE') {
      setCashBonusAmount(0);
      setXpBonusPoints(0);
      setHonorsTitle('');
      setVipPrivilegeLabel(p.vipPrivilegeLabel || 'Pass VIP Desk MarketSim');
    }
  };

  const handleQuickGrantRecommended = async (cert: AdminUserCertification) => {
    const key = `${cert.userId}_${cert.badgeCode}`;
    try {
      setQuickGrantingKey(key);
      const p = cert.recommendedPreset;
      const payload: GrantCertificationRewardRequest = {
        userId: cert.userId,
        badgeCode: cert.badgeCode,
        rewardType: 'PACK_COMPLET',
        rewardTitle: p.rewardTitle,
        cashBonusAmount: p.cashBonusAmount,
        xpBonusPoints: p.xpBonusPoints,
        honorsTitle: p.honorsTitle,
        vipPrivilegeLabel: p.vipPrivilegeLabel,
        adminNote: `Félicitations ${cert.userName} pour la réussite de la certification "${cert.certificateTitle}" !`,
      };
      await adminApi.grantCertificationReward(payload);
      toast.success(
        'Pack Récompense Attribué !',
        `${cert.userName} a reçu +$${Number(p.cashBonusAmount).toLocaleString()} Cash, +${p.xpBonusPoints} XP, la mention "${p.honorsTitle}" et son statut VIP.`
      );
      await onRefresh();
    } catch (err: any) {
      toast.error(
        'Attribution impossible',
        err?.response?.data?.message || err?.message || 'Erreur lors de la distribution de la récompense'
      );
    } finally {
      setQuickGrantingKey(null);
    }
  };

  const handleSubmitCustomReward = async () => {
    if (!modalTarget) return;
    try {
      setSubmittingCustom(true);
      const payload: GrantCertificationRewardRequest = {
        userId: modalTarget.userId,
        badgeCode: modalTarget.badgeCode,
        rewardType,
        rewardTitle: rewardTitle.trim() || modalTarget.recommendedPreset.rewardTitle,
        cashBonusAmount: Number(cashBonusAmount) || 0,
        xpBonusPoints: Number(xpBonusPoints) || 0,
        honorsTitle: honorsTitle.trim() || undefined,
        vipPrivilegeLabel: vipPrivilegeLabel.trim() || undefined,
        adminNote: adminNote.trim() || undefined,
      };
      await adminApi.grantCertificationReward(payload);
      toast.success(
        'Récompense Officielle Envoyée !',
        `Récompense attribuée à ${modalTarget.userName} pour "${modalTarget.certificateTitle}".`
      );
      setModalTarget(null);
      await onRefresh();
    } catch (err: any) {
      toast.error(
        'Attribution impossible',
        err?.response?.data?.message || err?.message || 'Vérifiez les montants saisis.'
      );
    } finally {
      setSubmittingCustom(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* KPI Overview Tiles */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <div className="rounded-2xl border border-slate-800 bg-[#0B1220] p-4">
          <div className="flex items-center justify-between text-sky-400 mb-1">
            <span className="text-[10px] font-bold uppercase text-slate-400">Certifications Obtenues</span>
            <Award className="h-4 w-4" />
          </div>
          <div className="font-mono text-2xl font-black text-white">{dashboard?.totalCertifications ?? 0}</div>
          <span className="text-[10px] text-slate-500">Tous utilisateurs confondus</span>
        </div>

        <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4">
          <div className="flex items-center justify-between text-amber-400 mb-1">
            <span className="text-[10px] font-bold uppercase text-amber-300">En Attente de Reward</span>
            <Clock className="h-4 w-4" />
          </div>
          <div className="font-mono text-2xl font-black text-amber-300">{dashboard?.pendingRewardsCount ?? 0}</div>
          <span className="text-[10px] text-amber-200/70">Action Admin recommandée</span>
        </div>

        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4">
          <div className="flex items-center justify-between text-emerald-400 mb-1">
            <span className="text-[10px] font-bold uppercase text-emerald-300">Récompensées</span>
            <CheckCircle2 className="h-4 w-4" />
          </div>
          <div className="font-mono text-2xl font-black text-emerald-300">{dashboard?.rewardedCount ?? 0}</div>
          <span className="text-[10px] text-emerald-200/70">Distribuées & enregistrées</span>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-[#0B1220] p-4">
          <div className="flex items-center justify-between text-emerald-400 mb-1">
            <span className="text-[10px] font-bold uppercase text-slate-400">Bonus Cash Injecté</span>
            <DollarSign className="h-4 w-4" />
          </div>
          <div className="font-mono text-2xl font-black text-emerald-400">
            +${Number(dashboard?.totalCashBonusDistributed ?? 0).toLocaleString('en-US')}
          </div>
          <span className="text-[10px] text-slate-500">Crédité en portefeuille réel</span>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-[#0B1220] p-4">
          <div className="flex items-center justify-between text-violet-400 mb-1">
            <span className="text-[10px] font-bold uppercase text-slate-400">Points XP Offerts</span>
            <Trophy className="h-4 w-4" />
          </div>
          <div className="font-mono text-2xl font-black text-violet-300">
            +{Number(dashboard?.totalXpBonusDistributed ?? 0).toLocaleString('en-US')} pts
          </div>
          <span className="text-[10px] text-slate-500">Score d'excellence académique</span>
        </div>
      </div>

      {/* Collapsible Reward Blueprint Reference Guide */}
      <div className="rounded-3xl border border-amber-500/25 bg-gradient-to-r from-amber-500/10 via-[#0B1220] to-violet-500/10 p-5">
        <button
          onClick={() => setShowPresetsCatalog((prev) => !prev)}
          className="w-full flex items-center justify-between gap-3 text-left"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30">
              <Gift className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                Barème Officiel des Packs Récompenses par Certification
                <span className="rounded-full border border-amber-400/40 bg-amber-500/20 px-2 py-0.5 text-[10px] text-amber-300">
                  7 Packs Clés-en-Main
                </span>
              </h3>
              <p className="text-xs text-slate-400">
                Cash portefeuille crédité en temps réel · Points XP Académie · Mention officielle gravée sur le Certificat PDF · Statut VIP Desk.
              </p>
            </div>
          </div>
          <span className="flex items-center gap-1 rounded-xl border border-slate-700 bg-[#070B14] px-3 py-1.5 text-xs font-semibold text-slate-300">
            {showPresetsCatalog ? 'Masquer barème' : 'Voir le barème'}
            {showPresetsCatalog ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </span>
        </button>

        {showPresetsCatalog && (
          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            {presets.map((p) => (
              <div
                key={p.badgeCode}
                className="rounded-2xl border border-slate-800 bg-[#070B14]/90 p-4 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-white">{p.certificateTitle}</span>
                  <span className="font-mono text-[10px] text-amber-400 font-bold">
                    +${Number(p.cashBonusAmount).toLocaleString()}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5 text-[10px] font-mono">
                  <span className="rounded-md bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-emerald-300">
                    +${Number(p.cashBonusAmount).toLocaleString()} Cash
                  </span>
                  <span className="rounded-md bg-violet-500/15 border border-violet-500/30 px-2 py-0.5 text-violet-300">
                    +{p.xpBonusPoints} XP
                  </span>
                </div>
                <div className="text-[11px] text-amber-200/90 font-medium">🏅 {p.honorsTitle}</div>
                <div className="text-[11px] text-sky-300">👑 {p.vipPrivilegeLabel}</div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Main Certified Users Table */}
      <div className="rounded-3xl border border-slate-800 bg-[#0B1220] p-6 shadow-xl space-y-4">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Crown className="h-5 w-5 text-amber-400" />
              Suivi des Utilisateurs Certifiés & Attribution des Récompenses
            </h3>
            <p className="text-xs text-slate-400">
              Dès qu'un utilisateur termine les cours et réussit le QCM (≥ 75%), sa certification apparaît automatiquement ici pour validation et attribution de récompense.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Filter pills */}
            <div className="flex items-center rounded-xl border border-slate-800 bg-[#070B14] p-1 text-xs">
              {(
                [
                  { id: 'ALL', label: `Toutes (${certifications.length})` },
                  { id: 'PENDING', label: `En attente (${dashboard?.pendingRewardsCount ?? 0})` },
                  { id: 'REWARDED', label: `Récompensées (${dashboard?.rewardedCount ?? 0})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setFilterStatus(tab.id)}
                  className={`rounded-lg px-3 py-1.5 text-[11px] font-bold transition ${
                    filterStatus === tab.id
                      ? 'bg-amber-500 text-black'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Search */}
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Rechercher utilisateur ou certif..."
                className="rounded-xl border border-slate-700 bg-[#070B14] pl-8 pr-3 py-1.5 text-xs text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none w-56"
              />
            </div>
          </div>
        </div>

        {filteredCertifications.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-800 bg-[#070B14]/60 py-14 text-center space-y-2">
            <Award className="h-10 w-10 text-slate-600 mx-auto" />
            <p className="text-sm font-semibold text-slate-300">
              {certifications.length === 0
                ? 'Aucune certification achevée pour le moment'
                : 'Aucune certification ne correspond à ce filtre'}
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Dès qu'un étudiant ou trader valide toutes les leçons d'un module de l'Académie Financière et réussit son QCM à ≥ 75%, sa ligne s'affiche ici instantanément.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#070B14] text-[10px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-3.5 px-4">Utilisateur</th>
                  <th className="py-3.5 px-4">Certification Achevée</th>
                  <th className="py-3.5 px-4 text-center">Score QCM</th>
                  <th className="py-3.5 px-4 text-right">Portefeuille Actuel</th>
                  <th className="py-3.5 px-4">Statut / Récompense</th>
                  <th className="py-3.5 px-4 text-right">Actions Admin</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filteredCertifications.map((cert) => {
                  const key = `${cert.userId}_${cert.badgeCode}`;
                  const isGranting = quickGrantingKey === key;

                  return (
                    <tr key={cert.badgeId} className="hover:bg-slate-800/30 transition align-top">
                      <td className="py-3.5 px-4">
                        <div className="font-bold text-white">{cert.userName}</div>
                        <div className="font-mono text-[11px] text-slate-400">{cert.userEmail}</div>
                        <div className="text-[10px] text-slate-500 mt-0.5">
                          Obtenue le{' '}
                          {cert.unlockedAt
                            ? new Date(cert.unlockedAt).toLocaleDateString('fr-FR', {
                                day: '2-digit',
                                month: 'short',
                                year: 'numeric',
                              })
                            : 'Aujourd’hui'}
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2">
                          <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-400 shrink-0">
                            <Award className="h-4 w-4" />
                          </span>
                          <div>
                            <div className="font-bold text-white">{cert.certificateTitle}</div>
                            <div className="font-mono text-[10px] text-slate-400">
                              {cert.category} · {cert.certificateId}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-center">
                        <span className="inline-flex items-center rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 font-mono text-xs font-bold text-emerald-300">
                          {Number(cert.quizScorePct || 100).toFixed(0)}%
                        </span>
                      </td>

                      <td className="py-3.5 px-4 text-right font-mono">
                        <div className="text-emerald-300 font-bold">
                          ${Number(cert.currentPortfolioCash || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          Equity: ${Number(cert.currentPortfolioEquity || 0).toLocaleString('en-US', { minimumFractionDigits: 0 })}
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        {cert.rewarded && cert.reward ? (
                          <div className="space-y-1">
                            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300">
                              <CheckCircle2 className="h-3 w-3" /> RÉCOMPENSÉ
                            </span>
                            <div className="flex flex-wrap gap-1 font-mono text-[10px]">
                              {cert.reward.cashBonusAmount > 0 && (
                                <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-emerald-300">
                                  +${Number(cert.reward.cashBonusAmount).toLocaleString()}
                                </span>
                              )}
                              {cert.reward.xpBonusPoints > 0 && (
                                <span className="rounded bg-violet-500/15 px-1.5 py-0.5 text-violet-300">
                                  +{cert.reward.xpBonusPoints} XP
                                </span>
                              )}
                            </div>
                            {cert.reward.honorsTitle && (
                              <div className="text-[10px] text-amber-300">🏅 {cert.reward.honorsTitle}</div>
                            )}
                            {cert.reward.vipPrivilegeLabel && (
                              <div className="text-[10px] text-sky-300">👑 {cert.reward.vipPrivilegeLabel}</div>
                            )}
                          </div>
                        ) : (
                          <div className="space-y-1">
                            <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-bold text-amber-300">
                              <Clock className="h-3 w-3" /> EN ATTENTE
                            </span>
                            <div className="text-[10px] text-slate-400">
                              Pack suggéré :{' '}
                              <span className="text-emerald-300 font-mono">
                                +${Number(cert.recommendedPreset.cashBonusAmount).toLocaleString()}
                              </span>{' '}
                              ·{' '}
                              <span className="text-violet-300 font-mono">
                                +{cert.recommendedPreset.xpBonusPoints} XP
                              </span>
                            </div>
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-right">
                        {cert.rewarded && cert.reward ? (
                          <div className="text-[10px] text-slate-400 font-mono">
                            <div>Par {cert.reward.grantedByEmail.split('@')[0]}</div>
                            <div>
                              {cert.reward.grantedAt
                                ? new Date(cert.reward.grantedAt).toLocaleDateString('fr-FR')
                                : ''}
                            </div>
                          </div>
                        ) : (
                          <div className="flex flex-col sm:flex-row items-end sm:items-center justify-end gap-2">
                            <button
                              onClick={() => handleQuickGrantRecommended(cert)}
                              disabled={isGranting}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 px-3 py-1.5 text-[11px] font-bold text-black shadow-md shadow-amber-500/20 hover:brightness-110 transition disabled:opacity-50"
                            >
                              {isGranting ? (
                                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Zap className="h-3.5 w-3.5" />
                              )}
                              Pack Recommandé
                            </button>

                            <button
                              onClick={() => openCustomModal(cert)}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-violet-500/40 bg-violet-500/15 px-3 py-1.5 text-[11px] font-semibold text-violet-200 hover:bg-violet-500/25 transition"
                            >
                              <Sliders className="h-3.5 w-3.5" />
                              Personnaliser
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Reward Customization Modal */}
      {modalTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-3xl border border-amber-500/40 bg-[#0B1220] p-6 shadow-2xl space-y-5">
            <div className="flex items-start justify-between border-b border-slate-800 pb-4">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-500/20 border border-amber-500/40 text-amber-400">
                  <Gift className="h-6 w-6" />
                </div>
                <div>
                  <span className="text-[10px] font-mono font-bold uppercase text-amber-400 block">
                    Attribution de Récompense Officielle
                  </span>
                  <h3 className="text-lg font-bold text-white">
                    {modalTarget.userName} · {modalTarget.certificateTitle}
                  </h3>
                  <span className="text-xs text-slate-400 font-mono">
                    {modalTarget.userEmail} · Score QCM : {Number(modalTarget.quizScorePct).toFixed(0)}%
                  </span>
                </div>
              </div>
              <button
                onClick={() => setModalTarget(null)}
                className="rounded-xl border border-slate-800 p-2 text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Reward Type Selector */}
            <div className="space-y-2">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                1. Type de Récompense
              </label>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {REWARD_TYPE_OPTIONS.map((opt) => (
                  <button
                    key={opt.code}
                    type="button"
                    onClick={() => applyRewardTypeMode(opt.code)}
                    className={`rounded-xl border p-3 text-left transition ${
                      rewardType === opt.code
                        ? 'border-amber-400 bg-amber-500/15 text-white'
                        : 'border-slate-800 bg-[#070B14] text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <div className="text-xs font-bold">{opt.label}</div>
                    <div className="text-[10px] text-slate-400 mt-0.5">{opt.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Editable Fields */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                  Bonus Cash Portefeuille ($ USD)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100000}
                  step={500}
                  value={cashBonusAmount}
                  onChange={(e) => setCashBonusAmount(Math.max(0, Number(e.target.value)))}
                  className="w-full rounded-xl border border-slate-700 bg-[#070B14] px-3 py-2 font-mono text-sm font-bold text-emerald-400 focus:border-emerald-400 focus:outline-none"
                />
                <span className="text-[10px] text-slate-500">
                  Injecté immédiatement sur le solde Paper Trading
                </span>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                  Points Bonus Académie (XP)
                </label>
                <input
                  type="number"
                  min={0}
                  max={10000}
                  step={50}
                  value={xpBonusPoints}
                  onChange={(e) => setXpBonusPoints(Math.max(0, Number(e.target.value)))}
                  className="w-full rounded-xl border border-slate-700 bg-[#070B14] px-3 py-2 font-mono text-sm font-bold text-violet-300 focus:border-violet-400 focus:outline-none"
                />
                <span className="text-[10px] text-slate-500">
                  Affichés immédiatement sur le profil académique de l'utilisateur
                </span>
              </div>

              <div className="sm:col-span-2">
                <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                  Mention Honorifique Officielle (gravée sur le Certificat PDF)
                </label>
                <input
                  type="text"
                  value={honorsTitle}
                  onChange={(e) => setHonorsTitle(e.target.value)}
                  placeholder="ex: Mention Très Bien · Lauréat Analyse Quantitative"
                  className="w-full rounded-xl border border-slate-700 bg-[#070B14] px-3 py-2 text-xs text-amber-200 focus:border-amber-400 focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                  Privilège / Statut VIP Salle de Marché
                </label>
                <input
                  type="text"
                  value={vipPrivilegeLabel}
                  onChange={(e) => setVipPrivilegeLabel(e.target.value)}
                  placeholder="ex: Accès Desk Quant — Stratégies Multi-Facteurs"
                  className="w-full rounded-xl border border-slate-700 bg-[#070B14] px-3 py-2 text-xs text-sky-200 focus:border-sky-400 focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                  Intitulé du Pack & Note de Félicitations de l'Administrateur
                </label>
                <input
                  type="text"
                  value={rewardTitle}
                  onChange={(e) => setRewardTitle(e.target.value)}
                  placeholder="Titre officiel de la récompense"
                  className="w-full rounded-xl border border-slate-700 bg-[#070B14] px-3 py-2 text-xs text-white mb-2 focus:border-sky-400 focus:outline-none"
                />
                <textarea
                  rows={2}
                  value={adminNote}
                  onChange={(e) => setAdminNote(e.target.value)}
                  placeholder="Message personnalisé affiché dans l'espace Académie de l'utilisateur..."
                  className="w-full rounded-xl border border-slate-700 bg-[#070B14] px-3 py-2 text-xs text-slate-200 focus:border-sky-400 focus:outline-none"
                />
              </div>
            </div>

            {/* Live Impact Preview */}
            <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs space-y-1">
              <div className="font-bold text-emerald-300 flex items-center gap-1.5">
                <Sparkles className="h-4 w-4" />
                Effets immédiats à la validation :
              </div>
              <p className="text-slate-200 leading-relaxed">
                {cashBonusAmount > 0
                  ? `+$${Number(cashBonusAmount).toLocaleString()} crédités en portefeuille · `
                  : ''}
                {xpBonusPoints > 0 ? `+${xpBonusPoints} XP ajoutés au profil Académie · ` : ''}
                {honorsTitle ? `Mention "${honorsTitle}" gravée sur le Certificat PDF · ` : ''}
                {vipPrivilegeLabel ? `Privilège "${vipPrivilegeLabel}" activé sur le profil.` : ''}
              </p>
            </div>

            <div className="flex items-center justify-end gap-3 border-t border-slate-800 pt-4">
              <button
                onClick={() => setModalTarget(null)}
                className="rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-semibold text-slate-300 hover:text-white"
              >
                Annuler
              </button>
              <button
                onClick={handleSubmitCustomReward}
                disabled={submittingCustom}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 via-amber-500 to-amber-600 px-5 py-2.5 text-xs font-bold text-black shadow-lg shadow-amber-500/20 hover:brightness-110 transition disabled:opacity-50"
              >
                {submittingCustom ? (
                  <RefreshCw className="h-4 w-4 animate-spin" />
                ) : (
                  <Gift className="h-4 w-4" />
                )}
                Attribuer la Récompense Officielle
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
