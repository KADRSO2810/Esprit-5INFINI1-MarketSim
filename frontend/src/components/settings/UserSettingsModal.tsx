import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bell,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Moon,
  Palette,
  RotateCcw,
  Send,
  Settings,
  ShieldCheck,
  Sliders,
  Sun,
  User,
  Volume2,
  X,
} from 'lucide-react';
import axios from 'axios';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { changePassword, resendVerificationEmail } from '../../api/auth';
import { useToast } from '../ui';

export interface UserPreferences {
  showTickerTape: boolean;
  soundEnabled: boolean;
  chatNotifications: boolean;
  reclamationNotifications: boolean;
  defaultOrderType: 'MARKET' | 'LIMIT';
  defaultRiskPct: number;
  preferredLanguage: 'fr' | 'en' | 'ar';
}

const PREFS_STORAGE_KEY = 'ms_user_preferences';

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  showTickerTape: true,
  soundEnabled: true,
  chatNotifications: true,
  reclamationNotifications: true,
  defaultOrderType: 'MARKET',
  defaultRiskPct: 2,
  preferredLanguage: 'fr',
};

export const loadUserPreferences = (): UserPreferences => {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_USER_PREFERENCES;
    return { ...DEFAULT_USER_PREFERENCES, ...(JSON.parse(raw) as Partial<UserPreferences>) };
  } catch {
    return DEFAULT_USER_PREFERENCES;
  }
};

export const saveUserPreferences = (prefs: UserPreferences) => {
  try {
    localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
};

interface UserSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  sidebarCollapsed: boolean;
  onToggleSidebarCollapsed: () => void;
  preferences: UserPreferences;
  onUpdatePreferences: (next: UserPreferences) => void;
  onOpenTraderMailbox?: () => void;
}

type SettingsTab = 'profile' | 'security' | 'appearance' | 'notifications';

export const UserSettingsModal: React.FC<UserSettingsModalProps> = ({
  isOpen,
  onClose,
  sidebarCollapsed,
  onToggleSidebarCollapsed,
  preferences,
  onUpdatePreferences,
  onOpenTraderMailbox,
}) => {
  const { user } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const toast = useToast();

  const [activeTab, setActiveTab] = useState<SettingsTab>('profile');

  // Change password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [pwdSubmitting, setPwdSubmitting] = useState(false);
  const [pwdError, setPwdError] = useState<string | null>(null);
  const [resendingVerif, setResendingVerif] = useState(false);

  if (!isOpen || !user) return null;

  const isAdmin = user.role === 'ADMIN';

  const updatePref = <K extends keyof UserPreferences>(key: K, value: UserPreferences[K]) => {
    const next = { ...preferences, [key]: value };
    saveUserPreferences(next);
    onUpdatePreferences(next);
  };

  const handleResetPrefs = () => {
    saveUserPreferences(DEFAULT_USER_PREFERENCES);
    onUpdatePreferences(DEFAULT_USER_PREFERENCES);
    toast.info('Préférences réinitialisées', 'Tous les réglages d’interface et de notifications ont été rétablis.');
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdError(null);

    if (!currentPassword) {
      setPwdError('Veuillez saisir votre mot de passe actuel.');
      return;
    }
    if (newPassword.length < 8) {
      setPwdError('Le nouveau mot de passe doit contenir au moins 8 caractères.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwdError('La confirmation du nouveau mot de passe ne correspond pas.');
      return;
    }

    try {
      setPwdSubmitting(true);
      const res = await changePassword({ currentPassword, newPassword, confirmPassword });
      toast.success('Mot de passe mis à jour', res.message);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err: unknown) {
      setPwdError(
        axios.isAxiosError(err)
          ? err.response?.data?.message || 'Impossible de modifier le mot de passe.'
          : 'Impossible de modifier le mot de passe.'
      );
    } finally {
      setPwdSubmitting(false);
    }
  };

  const handleResendVerification = async () => {
    try {
      setResendingVerif(true);
      const res = await resendVerificationEmail();
      toast.success('Email de confirmation envoyé', res.message);
    } catch {
      toast.error('Erreur', 'Impossible de renvoyer l’email de confirmation.');
    } finally {
      setResendingVerif(false);
    }
  };

  const tabs: Array<{ id: SettingsTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'profile', label: 'Compte & Profil', icon: User },
    { id: 'security', label: 'Sécurité & Mot de passe', icon: KeyRound },
    { id: 'appearance', label: 'Apparence & Affichage', icon: Palette },
    { id: 'notifications', label: 'Notifications & Trading', icon: Bell },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
      <div className="w-full max-w-3xl max-h-[86vh] rounded-3xl border border-sky-500/35 bg-[#0B1220] shadow-2xl flex flex-col overflow-hidden">
        {/* Top Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-800 bg-[#070B14] px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-sky-500/15 border border-sky-500/40 flex items-center justify-center text-sky-400">
              <Settings className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">Paramètres &amp; Réglages</h2>
              <p className="text-[11px] text-slate-400 font-mono">
                @{user.pseudo || user.email.split('@')[0]} · {isAdmin ? 'Administrateur' : 'Trader'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl border border-slate-700 text-slate-400 hover:text-white hover:bg-slate-800 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12 overflow-hidden">
          {/* Left Navigation */}
          <div className="md:col-span-4 border-b md:border-b-0 md:border-r border-slate-800 bg-[#080E1A] p-3 space-y-1.5">
            {tabs.map((t) => {
              const Icon = t.icon;
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition text-left ${
                    active
                      ? 'bg-sky-500/15 border border-sky-500/40 text-sky-300'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800/60 border border-transparent'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{t.label}</span>
                </button>
              );
            })}

            {!isAdmin && onOpenTraderMailbox && (
              <div className="pt-3 mt-3 border-t border-slate-800/80">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenTraderMailbox();
                  }}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold text-emerald-300 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 transition text-left"
                >
                  <Mail className="w-4 h-4 shrink-0" />
                  <span>Mes Emails MarketSim</span>
                </button>
              </div>
            )}
          </div>

          {/* Right Panel Content */}
          <div className="md:col-span-8 overflow-y-auto p-6 space-y-5">
            {activeTab === 'profile' && (
              <div className="space-y-4">
                <div>
                  <h3 className="text-sm font-bold text-white">Informations du Compte</h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Votre identifiant unique <span className="font-mono text-sky-300">@pseudo</span> est définitif et utilisé pour vos duels 1v1, amis et messagerie.
                  </p>
                </div>

                <div className="rounded-2xl border border-slate-800 bg-[#070B14] p-4 space-y-3 text-xs">
                  <div className="flex items-center justify-between py-1 border-b border-slate-800/70">
                    <span className="text-slate-400">Pseudo unique (définitif)</span>
                    <span className="font-mono font-bold text-sky-300 flex items-center gap-1.5">
                      <Lock className="w-3 h-3 text-slate-500" />@{user.pseudo || 'trader'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-1 border-b border-slate-800/70">
                    <span className="text-slate-400">Adresse Email</span>
                    <span className="font-mono text-white">{user.email}</span>
                  </div>
                  <div className="flex items-center justify-between py-1 border-b border-slate-800/70">
                    <span className="text-slate-400">Rôle Plateforme</span>
                    <span
                      className={`font-mono font-bold px-2 py-0.5 rounded-full text-[10px] border ${
                        isAdmin
                          ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                          : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                      }`}
                    >
                      {isAdmin ? '👑 ADMIN' : '⚡ TRADER'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-1">
                    <span className="text-slate-400">Statut Email</span>
                    {user.emailVerified !== false ? (
                      <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Confirmé
                      </span>
                    ) : (
                      <div className="flex items-center gap-2">
                        <span className="text-amber-300 font-semibold">En attente</span>
                        <button
                          type="button"
                          disabled={resendingVerif}
                          onClick={handleResendVerification}
                          className="inline-flex items-center gap-1 rounded-lg bg-amber-500/20 border border-amber-500/40 px-2.5 py-1 text-[10px] font-bold text-amber-200 hover:bg-amber-500/30 disabled:opacity-50"
                        >
                          <Send className="w-3 h-3" />
                          {resendingVerif ? 'Envoi...' : 'Renvoyer'}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'security' && (
              <div className="space-y-4">
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-amber-400" />
                    Changer votre Mot de Passe
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Saisissez votre mot de passe actuel puis votre nouveau mot de passe avec confirmation.
                  </p>
                </div>

                {pwdError && (
                  <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
                    {pwdError}
                  </div>
                )}

                <form onSubmit={handleChangePassword} className="space-y-3">
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-300 mb-1">
                      Mot de passe actuel
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type={showPwd ? 'text' : 'password'}
                        required
                        value={currentPassword}
                        onChange={(e) => setCurrentPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full pl-9 pr-10 py-2.5 rounded-xl bg-[#070B14] border border-slate-700 text-xs text-white focus:border-sky-400 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPwd((v) => !v)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200"
                      >
                        {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-300 mb-1">
                      Nouveau mot de passe (min 8 caractères)
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-sky-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type={showPwd ? 'text' : 'password'}
                        required
                        minLength={8}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Nouveau mot de passe"
                        className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#070B14] border border-slate-700 text-xs text-white focus:border-sky-400 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-300 mb-1">
                      Confirmer le nouveau mot de passe
                    </label>
                    <div className="relative">
                      <ShieldCheck className="w-4 h-4 text-emerald-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type={showPwd ? 'text' : 'password'}
                        required
                        minLength={8}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Confirmez le nouveau mot de passe"
                        className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#070B14] border border-slate-700 text-xs text-white focus:border-sky-400 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-800 bg-[#070B14]/80 p-3 space-y-1 text-[11px] text-slate-400">
                    <div className="flex items-center gap-2">
                      <CheckCircle2
                        className={`w-3.5 h-3.5 ${newPassword.length >= 8 ? 'text-emerald-400' : 'text-slate-600'}`}
                      />
                      <span>Minimum 8 caractères requis</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <CheckCircle2
                        className={`w-3.5 h-3.5 ${
                          newPassword && newPassword === confirmPassword ? 'text-emerald-400' : 'text-slate-600'
                        }`}
                      />
                      <span>Correspondance avec la confirmation</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <Link
                      to="/forgot-password"
                      onClick={onClose}
                      className="text-[11px] text-sky-400 hover:text-sky-300 font-semibold"
                    >
                      Mot de passe oublié ? Réinitialiser par mail →
                    </Link>
                    <button
                      type="submit"
                      disabled={pwdSubmitting}
                      className="px-4 py-2 rounded-xl btn-primary-cyan text-slate-950 font-bold text-xs disabled:opacity-50"
                    >
                      {pwdSubmitting ? 'Mise à jour...' : 'Mettre à jour'}
                    </button>
                  </div>
                </form>
              </div>
            )}

            {activeTab === 'appearance' && (
              <div className="space-y-4">
                <div>
                  <h3 className="text-sm font-bold text-white">Apparence &amp; Affichage du Terminal</h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Personnalisez le thème visuel, la barre latérale et les éléments affichés.
                  </p>
                </div>

                <div className="space-y-3">
                  <div className="rounded-2xl border border-slate-800 bg-[#070B14] p-4 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-bold text-white flex items-center gap-2">
                        {isDark ? <Moon className="w-4 h-4 text-sky-400" /> : <Sun className="w-4 h-4 text-amber-400" />}
                        Thème de l’interface
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Mode actif : {isDark ? 'Sombre (Quant Terminal)' : 'Clair (Daylight)'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={toggleTheme}
                      className="px-3.5 py-1.5 rounded-xl border border-sky-500/40 bg-sky-500/15 text-xs font-bold text-sky-300 hover:bg-sky-500/25 transition"
                    >
                      Passer en {isDark ? 'Clair' : 'Sombre'}
                    </button>
                  </div>

                  <div className="rounded-2xl border border-slate-800 bg-[#070B14] p-4 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-bold text-white">Barre latérale compacte</div>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Réduit le menu de gauche en icônes pour maximiser l’espace graphique.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={onToggleSidebarCollapsed}
                      className={`px-3.5 py-1.5 rounded-xl border text-xs font-bold transition ${
                        sidebarCollapsed
                          ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                          : 'border-slate-700 bg-slate-900 text-slate-300'
                      }`}
                    >
                      {sidebarCollapsed ? 'Compacte' : 'Étendue'}
                    </button>
                  </div>

                  <div className="rounded-2xl border border-slate-800 bg-[#070B14] p-4 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-bold text-white">Bandeau Ticker Live en haut</div>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Affiche les cotations en continu sous la barre supérieure.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => updatePref('showTickerTape', !preferences.showTickerTape)}
                      className={`px-3.5 py-1.5 rounded-xl border text-xs font-bold transition ${
                        preferences.showTickerTape
                          ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                          : 'border-slate-700 bg-slate-900 text-slate-400'
                      }`}
                    >
                      {preferences.showTickerTape ? 'Affiché' : 'Masqué'}
                    </button>
                  </div>

                  <div className="rounded-2xl border border-slate-800 bg-[#070B14] p-4 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-bold text-white">Langue préférée (Journal &amp; Interface)</div>
                      <p className="text-[11px] text-slate-400 mt-0.5">Français, Anglais ou Arabe.</p>
                    </div>
                    <div className="flex items-center gap-1">
                      {(
                        [
                          { id: 'fr', label: 'FR' },
                          { id: 'en', label: 'EN' },
                          { id: 'ar', label: 'AR' },
                        ] as const
                      ).map((lang) => (
                        <button
                          key={lang.id}
                          type="button"
                          onClick={() => updatePref('preferredLanguage', lang.id)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-mono font-bold border transition ${
                            preferences.preferredLanguage === lang.id
                              ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                              : 'border-slate-700 text-slate-400 hover:text-white'
                          }`}
                        >
                          {lang.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'notifications' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      <Sliders className="w-4 h-4 text-sky-400" />
                      Notifications &amp; Préférences Trading
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Contrôlez vos alertes sonores, bulles flottantes et paramètres d’ordres par défaut.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleResetPrefs}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-700 px-2.5 py-1.5 text-[11px] font-semibold text-slate-400 hover:text-white"
                  >
                    <RotateCcw className="w-3 h-3" /> Réinitialiser
                  </button>
                </div>

                <div className="space-y-3">
                  <div className="rounded-2xl border border-slate-800 bg-[#070B14] p-4 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <Volume2 className="w-4 h-4 text-cyan-400 shrink-0" />
                      <div>
                        <div className="text-xs font-bold text-white">Effets sonores &amp; Alertes</div>
                        <p className="text-[11px] text-slate-400">Sons d’exécution d’ordres et Duels 1v1.</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => updatePref('soundEnabled', !preferences.soundEnabled)}
                      className={`px-3.5 py-1.5 rounded-xl border text-xs font-bold transition ${
                        preferences.soundEnabled
                          ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                          : 'border-slate-700 bg-slate-900 text-slate-400'
                      }`}
                    >
                      {preferences.soundEnabled ? 'Activé' : 'Désactivé'}
                    </button>
                  </div>

                  <div className="rounded-2xl border border-slate-800 bg-[#070B14] p-4 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-bold text-white">Bulle de Messagerie &amp; Notifications Amis</div>
                      <p className="text-[11px] text-slate-400">Affiche la bulle flottante en bas à droite.</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => updatePref('chatNotifications', !preferences.chatNotifications)}
                      className={`px-3.5 py-1.5 rounded-xl border text-xs font-bold transition ${
                        preferences.chatNotifications
                          ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                          : 'border-slate-700 bg-slate-900 text-slate-400'
                      }`}
                    >
                      {preferences.chatNotifications ? 'Activé' : 'Désactivé'}
                    </button>
                  </div>

                  <div className="rounded-2xl border border-slate-800 bg-[#070B14] p-4 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-bold text-white">Bulle de Réclamations en temps réel</div>
                      <p className="text-[11px] text-slate-400">Notifications live Admin ↔ Trader sur les tickets.</p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        updatePref('reclamationNotifications', !preferences.reclamationNotifications)
                      }
                      className={`px-3.5 py-1.5 rounded-xl border text-xs font-bold transition ${
                        preferences.reclamationNotifications
                          ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                          : 'border-slate-700 bg-slate-900 text-slate-400'
                      }`}
                    >
                      {preferences.reclamationNotifications ? 'Activé' : 'Désactivé'}
                    </button>
                  </div>

                  <div className="rounded-2xl border border-slate-800 bg-[#070B14] p-4 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-bold text-white">Type d’ordre par défaut</div>
                      <p className="text-[11px] text-slate-400">Préférence d’exécution au marché ou limite.</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {(['MARKET', 'LIMIT'] as const).map((ord) => (
                        <button
                          key={ord}
                          type="button"
                          onClick={() => updatePref('defaultOrderType', ord)}
                          className={`px-3 py-1 rounded-lg text-xs font-mono font-bold border transition ${
                            preferences.defaultOrderType === ord
                              ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                              : 'border-slate-700 text-slate-400 hover:text-white'
                          }`}
                        >
                          {ord}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-2xl border border-slate-800 bg-[#070B14] p-4 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-bold text-white">Plafond de risque par trade</div>
                      <p className="text-[11px] text-slate-400">Repère de gestion du risque (Stop-Loss recommandé).</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {[1, 2, 3, 5].map((pct) => (
                        <button
                          key={pct}
                          type="button"
                          onClick={() => updatePref('defaultRiskPct', pct)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-mono font-bold border transition ${
                            preferences.defaultRiskPct === pct
                              ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                              : 'border-slate-700 text-slate-400 hover:text-white'
                          }`}
                        >
                          {pct}%
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
