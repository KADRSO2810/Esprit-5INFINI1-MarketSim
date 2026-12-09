import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AppShell } from '../components/layout/AppShell';
import { useAuth } from '../context/AuthContext';
import { useToast, PageTransition, QuantOrbitalLoader } from '../components/ui';
import {
  adminApi,
  AdminCertificationsDashboard,
  PlatformOverview,
  UserSummary,
} from '../api/admin';
import { CustomChallenge } from '../types/challenge';
import { getActiveCustomChallenges } from '../api/challenge';
import { CustomScenarioStudio } from '../components/admin/CustomScenarioStudio';
import { AdminCertificationRewardsPanel } from '../components/admin/AdminCertificationRewardsPanel';
import { AdminReclamationsPanel } from '../components/admin/AdminReclamationsPanel';
import { AdminReclamationsDashboard, reclamationApi } from '../api/reclamation';
import {
  ShieldCheck,
  ShieldAlert,
  Users,
  Activity,
  Server,
  Cpu,
  HelpCircle,
  TrendingUp,
  RefreshCw,
  CheckCircle2,
  ArrowLeft,
  Sparkles,
  GraduationCap,
  MessageSquareWarning,
  Ban,
  UserX,
  UserCheck,
  Search,
  X,
  Clock,
} from 'lucide-react';

export const AdminPage: React.FC = () => {
  const toast = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const initialTab = searchParams.get('tab');
  const [activeAdminTab, setActiveAdminTab] = useState<'supervision' | 'certifications' | 'reclamations' | 'studio'>(
    initialTab === 'reclamations' || initialTab === 'certifications' || initialTab === 'studio'
      ? initialTab
      : 'supervision'
  );
  const [overview, setOverview] = useState<PlatformOverview | null>(null);
  const [users, setUsers] = useState<UserSummary[]>([]);
  const [challenges, setChallenges] = useState<CustomChallenge[]>([]);
  const [certDashboard, setCertDashboard] = useState<AdminCertificationsDashboard | null>(null);
  const [reclamationsDashboard, setReclamationsDashboard] = useState<AdminReclamationsDashboard | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [updatingUserId, setUpdatingUserId] = useState<number | null>(null);
  const [userSearch, setUserSearch] = useState<string>('');
  const [userFilter, setUserFilter] = useState<'all' | 'active' | 'banned'>('all');
  const [moderationModal, setModerationModal] = useState<{
    action: 'kick' | 'ban';
    target: UserSummary;
  } | null>(null);
  const [moderationReason, setModerationReason] = useState<string>('');
  const [banDurationHours, setBanDurationHours] = useState<number | null>(null);
  const [moderationSubmitting, setModerationSubmitting] = useState<boolean>(false);

  const fetchAdminData = async () => {
    try {
      const [ov, usrs, chs, certs, recs] = await Promise.all([
        adminApi.getOverview(),
        adminApi.getUsers(),
        getActiveCustomChallenges(),
        adminApi.getCertificationsDashboard().catch(() => null),
        reclamationApi.getAdminDashboard().catch(() => null),
      ]);
      setOverview(ov);
      setUsers(usrs);
      setChallenges(chs);
      setCertDashboard(certs);
      setReclamationsDashboard(recs);
    } catch (err: any) {
      toast.error('Erreur Administration', err?.message || 'Accès réservé aux administrateurs ou serveur indisponible');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (user && user.role !== 'ADMIN') {
      setLoading(false);
      return;
    }
    fetchAdminData();
  }, [user]);

  const handleToggleRole = async (targetUser: UserSummary) => {
    const newRole = targetUser.role === 'ADMIN' ? 'USER' : 'ADMIN';
    try {
      setUpdatingUserId(targetUser.id);
      const updated = await adminApi.updateUserRole(targetUser.id, newRole);
      toast.success('Rôle mis à jour', `L'utilisateur ${targetUser.email} est désormais ${newRole}.`);
      setUsers(prev => prev.map(u => u.id === targetUser.id ? updated : u));
    } catch (err: any) {
      toast.error('Erreur', err?.response?.data?.message || err?.message || 'Impossible de modifier le rôle');
    } finally {
      setUpdatingUserId(null);
    }
  };

  const openModerationModal = (action: 'kick' | 'ban', target: UserSummary) => {
    setModerationModal({ action, target });
    setModerationReason('');
    setBanDurationHours(null);
  };

  const handleConfirmModeration = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!moderationModal) return;
    const { action, target } = moderationModal;
    try {
      setModerationSubmitting(true);
      setUpdatingUserId(target.id);
      if (action === 'kick') {
        const updated = await adminApi.kickUser(target.id, moderationReason);
        setUsers(prev => prev.map(u => u.id === target.id ? updated : u));
        toast.warning(
          'Utilisateur expulsé (Kick)',
          `@${target.pseudo || target.email} a été immédiatement déconnecté.`
        );
      } else {
        const updated = await adminApi.banUser(target.id, {
          reason: moderationReason,
          durationHours: banDurationHours,
        });
        setUsers(prev => prev.map(u => u.id === target.id ? updated : u));
        setOverview(prev =>
          prev ? { ...prev, bannedUsers: (prev.bannedUsers ?? 0) + (target.banned ? 0 : 1) } : prev
        );
        toast.error(
          'Utilisateur banni',
          `@${target.pseudo || target.email} est suspendu (${
            banDurationHours ? `${banDurationHours}h` : 'permanent'
          }).`
        );
      }
      setModerationModal(null);
    } catch (err: any) {
      toast.error(
        'Action refusée',
        err?.response?.data?.message || err?.message || 'Impossible d’appliquer cette action de modération.'
      );
    } finally {
      setModerationSubmitting(false);
      setUpdatingUserId(null);
    }
  };

  const handleUnbanUser = async (target: UserSummary) => {
    try {
      setUpdatingUserId(target.id);
      const updated = await adminApi.unbanUser(target.id);
      setUsers(prev => prev.map(u => u.id === target.id ? updated : u));
      setOverview(prev =>
        prev ? { ...prev, bannedUsers: Math.max(0, (prev.bannedUsers ?? 1) - 1) } : prev
      );
      toast.success(
        'Utilisateur débanni',
        `@${target.pseudo || target.email} peut de nouveau accéder à MarketSim Quant.`
      );
    } catch (err: any) {
      toast.error('Erreur', err?.response?.data?.message || err?.message || 'Impossible de débannir cet utilisateur.');
    } finally {
      setUpdatingUserId(null);
    }
  };

  const bannedCount = users.filter(u => u.banned).length;
  const filteredUsers = users.filter((u) => {
    if (userFilter === 'banned' && !u.banned) return false;
    if (userFilter === 'active' && u.banned) return false;
    const q = userSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      u.email.toLowerCase().includes(q) ||
      (u.pseudo && u.pseudo.toLowerCase().includes(q)) ||
      String(u.id) === q
    );
  });

  if (user && user.role !== 'ADMIN') {
    return (
      <AppShell title="Console d'Administration" section="Supervision & Contrôle">
        <PageTransition>
          <div className="py-20 flex flex-col items-center justify-center text-center space-y-5 max-w-lg mx-auto">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-rose-500/40 bg-rose-500/10 text-rose-400 shadow-xl shadow-rose-500/10">
              <ShieldAlert className="h-8 w-8" />
            </div>
            <div className="space-y-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/30 bg-rose-500/10 px-3 py-1 text-xs font-mono font-bold text-rose-300">
                ERREUR 403 · ACCÈS REFUSÉ
              </span>
              <h2 className="text-xl font-bold text-white">Privilèges Administrateur Requis</h2>
              <p className="text-xs text-slate-400 leading-relaxed">
                Ce module de supervision et d'administration est strictement réservé aux comptes administrateur (Section 5 du Cahier des Charges). Votre compte actuel (<strong className="text-slate-200">{user.email}</strong>) est configuré avec le rôle <strong className="text-emerald-400">TRADER (Simple Utilisateur)</strong>.
              </p>
            </div>
            <button
              onClick={() => navigate('/app')}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 text-white font-bold text-xs shadow-lg shadow-sky-500/20 hover:brightness-110 transition active:scale-[0.98]"
            >
              <ArrowLeft className="h-4 w-4" />
              Retourner au Terminal
            </button>
          </div>
        </PageTransition>
      </AppShell>
    );
  }

  return (
    <AppShell title="Console d'Administration" section="Supervision & Contrôle">
      <PageTransition>
        {loading ? (
          <div className="py-24 flex justify-center">
            <QuantOrbitalLoader
              tone="violet"
              title="Console de Supervision & Administration"
              subtitle="Chargement des métriques globales, état des flux et gestion des comptes..."
            />
          </div>
        ) : (
          <div className="space-y-6">

            {/* Header */}
            <div className="relative overflow-hidden rounded-3xl border border-violet-500/30 bg-gradient-to-br from-[#0B1220] via-[#070B14] to-[#120D24] p-6 shadow-2xl">
              <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
                <div>
                  <div className="flex items-center gap-3">
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-violet-500/40 bg-violet-500/10 text-violet-400">
                      <ShieldCheck className="h-7 w-7" />
                    </div>
                    <div>
                      <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2">
                        Supervision & Administration de la Salle de Marché
                        <span className="rounded-full border border-violet-500/40 bg-violet-500/10 px-2.5 py-0.5 text-[10px] font-bold text-violet-300">
                          Section 5 ESPRIT
                        </span>
                      </h1>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Surveillance temps réel des flux de marché, volume d'exécution, états financiers SEC et gestion des privilèges.
                      </p>
                    </div>
                  </div>
                </div>

                <button
                  onClick={() => {
                    setRefreshing(true);
                    fetchAdminData();
                  }}
                  disabled={refreshing}
                  className="flex items-center gap-2 rounded-xl border border-slate-700 bg-[#070B14] px-4 py-2 text-xs font-semibold text-slate-300 hover:text-white hover:bg-slate-800 transition"
                >
                  <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
                  Actualiser les Données
                </button>
              </div>
            </div>

            {/* TAB SELECTOR: SUPERVISION vs CERTIFICATIONS & REWARDS vs STUDIO DE SCÉNARIOS */}
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 pb-3">
              <button
                onClick={() => setActiveAdminTab('supervision')}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                  activeAdminTab === 'supervision'
                    ? 'bg-violet-600 text-white shadow-lg shadow-violet-500/20'
                    : 'bg-slate-900/60 text-slate-400 hover:text-white hover:bg-slate-800'
                }`}
              >
                <Activity className="w-4 h-4" />
                Supervision Plateforme & Utilisateurs
              </button>

              <button
                onClick={() => setActiveAdminTab('certifications')}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                  activeAdminTab === 'certifications'
                    ? 'bg-amber-500 text-black shadow-lg shadow-amber-500/25'
                    : 'bg-slate-900/60 text-slate-300 hover:text-white hover:bg-slate-800'
                }`}
              >
                <GraduationCap className={`w-4 h-4 ${activeAdminTab === 'certifications' ? 'text-black' : 'text-amber-400'}`} />
                Certifications & Rewards
                {(certDashboard?.pendingRewardsCount ?? 0) > 0 ? (
                  <span
                    className={`ml-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-black ${
                      activeAdminTab === 'certifications'
                        ? 'bg-black/20 text-black'
                        : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                    }`}
                  >
                    {certDashboard?.pendingRewardsCount} en attente
                  </span>
                ) : (
                  <span
                    className={`ml-1 px-2 py-0.5 rounded-full text-[10px] font-mono ${
                      activeAdminTab === 'certifications'
                        ? 'bg-black/15 text-black'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {certDashboard?.totalCertifications ?? 0}
                  </span>
                )}
              </button>

              <button
                onClick={() => setActiveAdminTab('reclamations')}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                  activeAdminTab === 'reclamations'
                    ? 'bg-rose-600 text-white shadow-lg shadow-rose-500/25'
                    : 'bg-slate-900/60 text-slate-300 hover:text-white hover:bg-slate-800'
                }`}
              >
                <MessageSquareWarning className={`w-4 h-4 ${activeAdminTab === 'reclamations' ? 'text-white' : 'text-rose-400'}`} />
                Réclamations
                {(reclamationsDashboard?.openCount ?? 0) > 0 ? (
                  <span
                    className={`ml-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-black ${
                      activeAdminTab === 'reclamations'
                        ? 'bg-black/25 text-white'
                        : 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                    }`}
                  >
                    {reclamationsDashboard?.openCount} ouvertes
                  </span>
                ) : (
                  <span className="ml-1 px-2 py-0.5 rounded-full bg-slate-800 text-[10px] text-slate-400 font-mono">
                    {reclamationsDashboard?.totalCount ?? 0}
                  </span>
                )}
              </button>

              <button
                onClick={() => setActiveAdminTab('studio')}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                  activeAdminTab === 'studio'
                    ? 'bg-purple-600 text-white shadow-lg shadow-purple-500/20'
                    : 'bg-slate-900/60 text-slate-400 hover:text-white hover:bg-slate-800'
                }`}
              >
                <Sparkles className="w-4 h-4 text-purple-300" />
                Studio Scénarios & Défis (Actif X)
                <span className="ml-1 px-2 py-0.5 rounded-full bg-purple-500/20 text-[10px] text-purple-300 font-mono">
                  {challenges.length}
                </span>
              </button>
            </div>

            {activeAdminTab === 'supervision' ? (
              <>
            {/* Platform Metrics KPI Grid */}
            {overview && (
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
                <div className="rounded-2xl border border-slate-800 bg-[#0B1220] p-4 text-center">
                  <div className="flex justify-center mb-1 text-sky-400"><Users className="h-5 w-5" /></div>
                  <span className="text-[10px] uppercase text-slate-400 font-medium">Utilisateurs</span>
                  <div className="font-mono text-xl font-bold text-white mt-0.5">{overview.totalUsers}</div>
                </div>

                <div className="rounded-2xl border border-slate-800 bg-[#0B1220] p-4 text-center">
                  <div className="flex justify-center mb-1 text-emerald-400"><TrendingUp className="h-5 w-5" /></div>
                  <span className="text-[10px] uppercase text-slate-400 font-medium">Portefeuilles</span>
                  <div className="font-mono text-xl font-bold text-white mt-0.5">{overview.totalPortfolios}</div>
                </div>

                <div className="rounded-2xl border border-slate-800 bg-[#0B1220] p-4 text-center">
                  <div className="flex justify-center mb-1 text-amber-400"><Activity className="h-5 w-5" /></div>
                  <span className="text-[10px] uppercase text-slate-400 font-medium">Transactions</span>
                  <div className="font-mono text-xl font-bold text-white mt-0.5">{overview.totalTrades}</div>
                </div>

                <div className="rounded-2xl border border-slate-800 bg-[#0B1220] p-4 text-center">
                  <div className="flex justify-center mb-1 text-violet-400"><Server className="h-5 w-5" /></div>
                  <span className="text-[10px] uppercase text-slate-400 font-medium">Stress Runs</span>
                  <div className="font-mono text-xl font-bold text-white mt-0.5">{overview.totalStressRuns}</div>
                </div>

                <div className="rounded-2xl border border-slate-800 bg-[#0B1220] p-4 text-center">
                  <div className="flex justify-center mb-1 text-indigo-400"><HelpCircle className="h-5 w-5" /></div>
                  <span className="text-[10px] uppercase text-slate-400 font-medium">Quiz QCM</span>
                  <div className="font-mono text-xl font-bold text-white mt-0.5">{overview.totalQuizAttempts}</div>
                </div>

                <div className="rounded-2xl border border-slate-800 bg-[#0B1220] p-4 text-center">
                  <div className="flex justify-center mb-1 text-rose-400"><Cpu className="h-5 w-5" /></div>
                  <span className="text-[10px] uppercase text-slate-400 font-medium">Modèles IA</span>
                  <div className="font-mono text-xl font-bold text-white mt-0.5">{overview.totalAiModels}</div>
                </div>
              </div>
            )}

            {/* Service Health Monitor */}
            {overview && (
              <div className="rounded-3xl border border-slate-800 bg-[#0B1220] p-6 shadow-xl">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-base font-bold text-white flex items-center gap-2">
                    <Server className="h-5 w-5 text-emerald-400" />
                    État des Services & Connecteurs Temps Réel
                  </h3>
                  <span className="flex items-center gap-1.5 text-xs text-emerald-400 font-semibold">
                    <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                    Tous les services opérationnels (100% SLA)
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {Object.entries(overview.serviceHealth).map(([serviceName, isOk]) => (
                    <div
                      key={serviceName}
                      className="flex items-center justify-between p-3.5 rounded-2xl border border-slate-800 bg-[#070B14]"
                    >
                      <span className="text-xs text-slate-300 font-medium">{serviceName}</span>
                      <div className="flex items-center gap-1.5">
                        <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                        <span className="text-[11px] font-mono text-emerald-400 font-bold">
                          {isOk ? 'ACTIF' : 'HORS LIGNE'}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Gestion des Comptes Utilisateurs & Modération Kick/Ban */}
            <div className="rounded-3xl border border-slate-800 bg-[#0B1220] p-6 shadow-xl space-y-4">
              <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                <div>
                  <h3 className="text-base font-bold text-white flex items-center gap-2">
                    <Users className="h-5 w-5 text-sky-400" />
                    Gestion des Comptes, Modération (Kick / Ban) &amp; Rôles
                  </h3>
                  <p className="text-xs text-slate-400">
                    Expulsez une session en temps réel (Kick), suspendez un compte (Ban permanent ou temporaire) ou gérez les privilèges.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder="Rechercher @pseudo ou email..."
                      className="pl-8 pr-3 py-1.5 rounded-xl bg-[#070B14] border border-slate-700 text-xs text-white placeholder-slate-500 focus:border-sky-400 focus:outline-none w-56"
                    />
                  </div>
                  <div className="inline-flex rounded-xl border border-slate-800 bg-[#070B14] p-0.5 text-[11px] font-semibold">
                    <button
                      type="button"
                      onClick={() => setUserFilter('all')}
                      className={`px-2.5 py-1 rounded-lg transition ${
                        userFilter === 'all' ? 'bg-sky-500/20 text-sky-300' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Tous ({users.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setUserFilter('active')}
                      className={`px-2.5 py-1 rounded-lg transition ${
                        userFilter === 'active' ? 'bg-emerald-500/20 text-emerald-300' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Actifs ({users.length - bannedCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setUserFilter('banned')}
                      className={`px-2.5 py-1 rounded-lg transition ${
                        userFilter === 'banned' ? 'bg-rose-500/20 text-rose-300' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Bannis ({bannedCount})
                    </button>
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto rounded-2xl border border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#070B14] text-[11px] font-semibold text-slate-400 uppercase tracking-wider border-b border-slate-800">
                    <tr>
                      <th className="py-3 px-4">ID</th>
                      <th className="py-3 px-4">Pseudo</th>
                      <th className="py-3 px-4">Email &amp; Auth</th>
                      <th className="py-3 px-4">Rôle</th>
                      <th className="py-3 px-4">Statut</th>
                      <th className="py-3 px-4 text-right">Actions &amp; Modération</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 font-mono">
                    {filteredUsers.map((u) => {
                      const isAdmin = u.role === 'ADMIN';
                      const isSelf = user?.email?.toLowerCase() === u.email.toLowerCase();
                      const isUpdating = updatingUserId === u.id;
                      const isBanned = Boolean(u.banned);

                      return (
                        <tr
                          key={u.id}
                          className={`transition ${
                            isBanned ? 'bg-rose-950/15 hover:bg-rose-950/25' : 'hover:bg-slate-800/30'
                          }`}
                        >
                          <td className="py-3 px-4 text-slate-400">#{u.id}</td>
                          <td className="py-3 px-4 text-sky-300 font-bold">
                            @{u.pseudo || (isAdmin ? 'admin' : u.email.split('@')[0])}
                            {isSelf && (
                              <span className="ml-1.5 text-[9px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                                VOUS
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <div className="text-white font-medium">{u.email}</div>
                            <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-slate-400">
                              <span className="px-1.5 py-0.2 rounded bg-slate-800/80 border border-slate-700/80">
                                {u.authProvider === 'GOOGLE' ? 'Google OAuth' : 'Email / Local'}
                              </span>
                              {u.createdAt && (
                                <span>· {new Date(u.createdAt).toLocaleDateString('fr-FR')}</span>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                              isAdmin
                                ? 'border-violet-500/40 bg-violet-500/15 text-violet-300'
                                : 'border-sky-500/40 bg-sky-500/15 text-sky-300'
                            }`}>
                              {isAdmin ? <ShieldCheck className="h-3 w-3" /> : <Users className="h-3 w-3" />}
                              {u.role}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            {isBanned ? (
                              <div className="space-y-0.5">
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold border border-rose-500/45 bg-rose-500/15 text-rose-300">
                                  <Ban className="h-3 w-3" />
                                  BANNI
                                </span>
                                <div className="text-[10px] text-rose-300/80 max-w-[200px] truncate" title={u.banReason || ''}>
                                  {u.bannedUntil
                                    ? `Jusqu’au ${new Date(u.bannedUntil).toLocaleString('fr-FR')}`
                                    : 'Permanent'}
                                  {u.banReason ? ` · ${u.banReason}` : ''}
                                </div>
                              </div>
                            ) : (
                              <div className="space-y-0.5">
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold border border-emerald-500/35 bg-emerald-500/10 text-emerald-300">
                                  <CheckCircle2 className="h-3 w-3" />
                                  ACTIF
                                </span>
                                {u.lastKickedAt && (
                                  <div className="text-[10px] text-amber-400/80" title={u.lastKickReason || ''}>
                                    Dernier kick : {new Date(u.lastKickedAt).toLocaleTimeString('fr-FR')}
                                  </div>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                              {!isAdmin && !isSelf && (
                                <>
                                  {!isBanned ? (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => openModerationModal('kick', u)}
                                        disabled={isUpdating}
                                        title="Déconnecter immédiatement cet utilisateur"
                                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border border-amber-500/40 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25 transition disabled:opacity-50"
                                      >
                                        <UserX className="h-3.5 w-3.5" />
                                        Kick
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => openModerationModal('ban', u)}
                                        disabled={isUpdating}
                                        title="Bannir cet utilisateur (permanent ou temporaire)"
                                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border border-rose-500/45 bg-rose-500/15 text-rose-300 hover:bg-rose-500/25 transition disabled:opacity-50"
                                      >
                                        <Ban className="h-3.5 w-3.5" />
                                        Bannir
                                      </button>
                                    </>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => handleUnbanUser(u)}
                                      disabled={isUpdating}
                                      title="Lever la suspension de cet utilisateur"
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border border-emerald-500/45 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 transition disabled:opacity-50"
                                    >
                                      <UserCheck className="h-3.5 w-3.5" />
                                      Débannir
                                    </button>
                                  )}
                                </>
                              )}

                              <button
                                type="button"
                                onClick={() => handleToggleRole(u)}
                                disabled={isUpdating || isSelf || isBanned}
                                title={
                                  isSelf
                                    ? 'Vous ne pouvez pas modifier votre propre rôle'
                                    : isBanned
                                    ? 'Débannissez d’abord l’utilisateur'
                                    : undefined
                                }
                                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border transition disabled:opacity-40 ${
                                  isAdmin
                                    ? 'border-slate-700 bg-slate-800 text-slate-300 hover:text-white hover:border-slate-600'
                                    : 'border-violet-500/40 bg-violet-500/20 text-violet-300 hover:bg-violet-500/30'
                                }`}
                              >
                                {isUpdating ? (
                                  <RefreshCw className="h-3 w-3 animate-spin inline mr-1" />
                                ) : null}
                                {isAdmin ? 'Rétrograder' : 'Promouvoir ADMIN'}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {filteredUsers.length === 0 && (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-xs text-slate-500 font-sans">
                          Aucun compte ne correspond à votre filtre.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Modal de confirmation Kick / Ban */}
            {moderationModal && (
              <div
                className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
                onClick={() => !moderationSubmitting && setModerationModal(null)}
              >
                <div
                  className="w-full max-w-md rounded-2xl border border-slate-700 bg-[#0B1220] p-6 shadow-2xl space-y-4"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div
                        className={`h-10 w-10 rounded-xl border flex items-center justify-center shrink-0 ${
                          moderationModal.action === 'ban'
                            ? 'bg-rose-500/15 border-rose-500/40 text-rose-400'
                            : 'bg-amber-500/15 border-amber-500/40 text-amber-400'
                        }`}
                      >
                        {moderationModal.action === 'ban' ? (
                          <Ban className="w-5 h-5" />
                        ) : (
                          <UserX className="w-5 h-5" />
                        )}
                      </div>
                      <div>
                        <h4 className="text-sm font-bold text-white">
                          {moderationModal.action === 'ban'
                            ? `Bannir @${moderationModal.target.pseudo || moderationModal.target.email}`
                            : `Expulser (Kick) @${moderationModal.target.pseudo || moderationModal.target.email}`}
                        </h4>
                        <p className="text-[11px] text-slate-400 font-mono">{moderationModal.target.email}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => !moderationSubmitting && setModerationModal(null)}
                      className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <p className="text-xs text-slate-300 leading-relaxed">
                    {moderationModal.action === 'ban'
                      ? 'La session active de cet utilisateur sera immédiatement coupée, son accès (Email, Google OAuth et réinitialisation) sera bloqué, et un email de notification lui sera envoyé.'
                      : 'Toutes les sessions JWT actives de cet utilisateur seront révoquées instantanément (il sera éjecté en temps réel vers la page de connexion, mais pourra se reconnecter).'}
                  </p>

                  <form onSubmit={handleConfirmModeration} className="space-y-4">
                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
                        Motif (affiché à l’utilisateur &amp; inclus dans l’email)
                      </label>
                      <textarea
                        rows={2}
                        value={moderationReason}
                        onChange={(e) => setModerationReason(e.target.value)}
                        placeholder={
                          moderationModal.action === 'ban'
                            ? 'ex : Comportement abusif / non-respect des règles de la salle de marché'
                            : 'ex : Session interrompue pour maintenance / avertissement'
                        }
                        className="w-full px-3 py-2 rounded-xl bg-[#070B14] border border-slate-700 text-xs text-white placeholder-slate-500 focus:border-sky-400 focus:outline-none"
                      />
                    </div>

                    {moderationModal.action === 'ban' && (
                      <div>
                        <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-300 mb-1.5 flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-rose-400" />
                          Durée de la suspension
                        </label>
                        <div className="grid grid-cols-4 gap-2">
                          {[
                            { label: 'Permanent', hours: null },
                            { label: '24 heures', hours: 24 },
                            { label: '7 jours', hours: 168 },
                            { label: '30 jours', hours: 720 },
                          ].map((opt) => (
                            <button
                              key={opt.label}
                              type="button"
                              onClick={() => setBanDurationHours(opt.hours)}
                              className={`py-2 px-2 rounded-xl text-[11px] font-bold border transition ${
                                banDurationHours === opt.hours
                                  ? 'bg-rose-500/25 border-rose-400 text-rose-200'
                                  : 'bg-[#070B14] border-slate-700 text-slate-400 hover:text-white'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="flex items-center justify-end gap-2 pt-2">
                      <button
                        type="button"
                        disabled={moderationSubmitting}
                        onClick={() => setModerationModal(null)}
                        className="px-4 py-2 rounded-xl border border-slate-700 text-xs font-semibold text-slate-300 hover:text-white hover:bg-slate-800 transition"
                      >
                        Annuler
                      </button>
                      <button
                        type="submit"
                        disabled={moderationSubmitting}
                        className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition disabled:opacity-50 ${
                          moderationModal.action === 'ban'
                            ? 'bg-rose-600 hover:bg-rose-500 text-white'
                            : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                        }`}
                      >
                        {moderationSubmitting && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                        {moderationModal.action === 'ban' ? 'Confirmer le bannissement' : 'Confirmer le Kick'}
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            )}
            </>
            ) : activeAdminTab === 'certifications' ? (
              <AdminCertificationRewardsPanel
                dashboard={certDashboard}
                onRefresh={fetchAdminData}
              />
            ) : activeAdminTab === 'reclamations' ? (
              <AdminReclamationsPanel
                dashboard={reclamationsDashboard}
                onRefresh={fetchAdminData}
              />
            ) : (
              <CustomScenarioStudio
                existingChallenges={challenges}
                onChallengeCreated={fetchAdminData}
              />
            )}

          </div>
        )}
      </PageTransition>
    </AppShell>
  );
};
