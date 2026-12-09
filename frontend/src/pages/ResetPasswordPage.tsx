import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import axios from 'axios';
import { resetPassword } from '../api/auth';
import { CinematicLoginBackground } from '../components/auth';
import { OrbitalSpinner, StatusAlert, ThemeToggle, useToast } from '../components/ui';
import { Seo } from '../components/seo/Seo';

export const ResetPasswordPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();

  const urlToken = searchParams.get('token') || '';
  const urlEmail = searchParams.get('email') || '';
  const viaGoogle = searchParams.get('via') === 'google';

  const [email, setEmail] = useState(urlEmail);
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!urlToken && (!email.trim() || !code.trim())) {
      setError('Veuillez saisir votre email et le code à 6 chiffres reçu par email.');
      return;
    }
    if (newPassword.length < 8) {
      setError('Le nouveau mot de passe doit contenir au moins 8 caractères.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('La confirmation du nouveau mot de passe ne correspond pas.');
      return;
    }

    try {
      setSubmitting(true);
      const res = await resetPassword({
        token: urlToken || undefined,
        email: !urlToken ? email.trim() : undefined,
        code: !urlToken ? code.trim() : undefined,
        newPassword,
        confirmPassword,
      });
      setDone(true);
      toast.success('Mot de passe réinitialisé', res.message);
    } catch (err: unknown) {
      setError(
        axios.isAxiosError(err)
          ? err.response?.data?.message || 'Code ou lien invalide ou expiré.'
          : 'Impossible de réinitialiser le mot de passe.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#070B14] flex flex-col justify-center py-12 px-4 sm:px-6 relative overflow-hidden">
      <Seo
        title="Réinitialiser le mot de passe — MarketSim Quant"
        description="Définissez un nouveau mot de passe pour votre compte MarketSim Quant."
        noIndex
      />
      <CinematicLoginBackground />
      <div className="fixed top-4 right-4 z-30">
        <ThemeToggle compact />
      </div>

      <div className="sm:mx-auto sm:w-full sm:max-w-md relative z-10">
        <div className="flex items-center justify-center gap-2.5 mb-5">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-sky-500/20 to-violet-500/20 border border-sky-500/30 flex items-center justify-center">
            <TrendingUp className="w-5 h-5 text-sky-400" />
          </div>
          <div>
            <span className="text-xl font-bold text-white tracking-tight">MarketSim</span>
            <span className="ml-2 text-[10px] font-mono px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-400 border border-sky-500/20">
              RESET PASSWORD
            </span>
          </div>
        </div>

        <div className="workstation-panel-elevated rounded-2xl p-7 sm:p-8 backdrop-blur-2xl bg-[#0D1424]/86 border border-slate-700/45 shadow-2xl space-y-5">
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 rounded-xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-white">Nouveau Mot de Passe</h1>
              <p className="text-xs text-slate-400">
                {viaGoogle
                  ? `Compte Google vérifié (${urlEmail}) · Définissez votre nouveau mot de passe.`
                  : urlToken
                  ? 'Lien sécurisé détecté · Définissez votre nouveau mot de passe.'
                  : 'Saisissez votre email, le code à 6 chiffres et votre nouveau mot de passe.'}
              </p>
            </div>
          </div>

          {viaGoogle && urlToken && !done && (
            <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2.5 flex items-center gap-2.5 text-xs text-emerald-200">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>
                Identité vérifiée via Google pour <strong className="font-mono text-white">{urlEmail}</strong>.
              </span>
            </div>
          )}

          {error && (
            <StatusAlert
              variant="error"
              compact
              title="Réinitialisation refusée"
              message={error}
              animKey={error}
              onDismiss={() => setError(null)}
            />
          )}

          {done ? (
            <div className="space-y-4">
              <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-4 space-y-2 text-center">
                <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto" />
                <h2 className="text-sm font-bold text-white">Mot de passe mis à jour !</h2>
                <p className="text-xs text-slate-300">
                  Un email de confirmation de sécurité vient d’être envoyé par MarketSim Mailer.
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate('/login', { replace: true })}
                className="w-full py-2.5 rounded-xl btn-primary-cyan text-slate-950 font-bold text-xs flex items-center justify-center gap-2"
              >
                <span>Se connecter au Terminal</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3.5">
              {!urlToken && (
                <>
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-300 mb-1">
                      Adresse Email
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="trader@market.local"
                        className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#070B14] border border-subtle text-xs text-white focus:border-sky-400 focus:outline-none"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-300 mb-1">
                      Code à 6 chiffres reçu par mail
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={8}
                      value={code}
                      onChange={(e) => setCode(e.target.value.replace(/\s+/g, ''))}
                      placeholder="123456"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#070B14] border border-subtle text-sm font-mono tracking-[0.25em] text-center text-sky-300 focus:border-sky-400 focus:outline-none"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-300 mb-1">
                  Nouveau Mot de Passe
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPwd ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="8 caractères minimum"
                    className="w-full pl-9 pr-10 py-2.5 rounded-xl bg-[#070B14] border border-subtle text-xs text-white focus:border-sky-400 focus:outline-none"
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
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-300 mb-1">
                  Confirmer le Nouveau Mot de Passe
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
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#070B14] border border-subtle text-xs text-white focus:border-sky-400 focus:outline-none"
                  />
                </div>
              </div>

              <div className="rounded-xl border border-slate-800 bg-[#070B14]/70 p-3 space-y-1 text-[11px] text-slate-400">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className={`w-3.5 h-3.5 ${newPassword.length >= 8 ? 'text-emerald-400' : 'text-slate-600'}`} />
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

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 rounded-xl btn-primary-cyan text-slate-950 font-bold text-xs flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {submitting ? (
                  <>
                    <OrbitalSpinner size="xs" tone="slate" />
                    <span>Validation...</span>
                  </>
                ) : (
                  <>
                    <span>Enregistrer le nouveau mot de passe</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          )}

          <div className="pt-4 border-t border-subtle flex items-center justify-between text-xs">
            <Link to="/forgot-password" className="text-slate-400 hover:text-white flex items-center gap-1.5">
              <ArrowLeft className="w-3.5 h-3.5" /> Renvoyer un code
            </Link>
            <Link to="/login" className="text-sky-400 hover:text-sky-300 font-semibold">
              Connexion
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};
