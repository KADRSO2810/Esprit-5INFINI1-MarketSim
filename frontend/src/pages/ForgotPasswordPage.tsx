import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, CheckCircle2, KeyRound, Mail, TrendingUp } from 'lucide-react';
import axios from 'axios';
import { forgotPassword, ForgotPasswordResponse } from '../api/auth';
import { CinematicLoginBackground } from '../components/auth';
import { GoogleAuthButton } from '../components/auth/GoogleAuthButton';
import { OrbitalSpinner, StatusAlert, ThemeToggle } from '../components/ui';
import { Seo } from '../components/seo/Seo';

export const ForgotPasswordPage: React.FC = () => {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ForgotPasswordResponse | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.trim()) {
      setError('Veuillez saisir votre adresse email.');
      return;
    }
    try {
      setSubmitting(true);
      const res = await forgotPassword(email.trim());
      setResult(res);
    } catch (err: unknown) {
      setError(
        axios.isAxiosError(err)
          ? err.response?.data?.message || 'Erreur lors de la demande de réinitialisation.'
          : 'Erreur lors de la demande de réinitialisation.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#070B14] flex flex-col justify-center py-12 px-4 sm:px-6 relative overflow-hidden">
      <Seo
        title="Mot de passe oublié — MarketSim Quant"
        description="Réinitialisez votre mot de passe MarketSim Quant en toute sécurité."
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
              SÉCURITÉ
            </span>
          </div>
        </div>

        <div className="workstation-panel-elevated rounded-2xl p-7 sm:p-8 backdrop-blur-2xl bg-[#0D1424]/86 border border-slate-700/45 shadow-2xl space-y-5">
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 rounded-xl bg-sky-500/15 border border-sky-500/40 flex items-center justify-center text-sky-400 shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-white">Mot de passe oublié ?</h1>
              <p className="text-xs text-slate-400">
                Recevez un code à 6 chiffres et un lien de réinitialisation par mail MarketSim.
              </p>
            </div>
          </div>

          {error && (
            <StatusAlert
              variant="error"
              compact
              title="Erreur"
              message={error}
              animKey={error}
              onDismiss={() => setError(null)}
            />
          )}

          {result ? (
            <div className="space-y-4">
              <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-4 space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-emerald-300">
                  <CheckCircle2 className="w-4 h-4" />
                  Demande envoyée !
                </div>
                <p className="text-xs text-slate-200 leading-relaxed">{result.message}</p>
              </div>

              {result.devResetCode && (
                <div className="rounded-2xl border border-sky-500/40 bg-[#070B14] p-4 space-y-2 text-center">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-sky-400">
                    Aperçu MarketSim Mailer (Boîte Locale)
                  </div>
                  <div className="text-2xl font-mono font-black tracking-[0.35em] text-white">
                    {result.devResetCode}
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Utilisez ce code ou cliquez directement ci-dessous pour définir votre nouveau mot de passe.
                  </p>
                </div>
              )}

              <button
                type="button"
                onClick={() =>
                  navigate(
                    result.devResetToken
                      ? `/reset-password?token=${encodeURIComponent(result.devResetToken)}&email=${encodeURIComponent(email.trim())}`
                      : `/reset-password?email=${encodeURIComponent(email.trim())}`
                  )
                }
                className="w-full py-2.5 rounded-xl btn-primary-cyan text-slate-950 font-bold text-xs flex items-center justify-center gap-2"
              >
                <span>Entrer mon code & Nouveau mot de passe</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
                  Votre Adresse Email MarketSim
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="trader@market.local"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-[#070B14] border border-subtle text-sm text-white placeholder-slate-500 focus:border-sky-400 focus:outline-none"
                  />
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
                    <span>Envoi de l’email...</span>
                  </>
                ) : (
                  <>
                    <span>Envoyer le lien & code par mail</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>

              <div className="text-center">
                <Link
                  to="/reset-password"
                  className="text-[11px] text-sky-400 hover:text-sky-300 font-semibold"
                >
                  J’ai déjà reçu mon code à 6 chiffres →
                </Link>
              </div>

              <GoogleAuthButton
                mode="reset"
                onResetVerified={(res) => {
                  navigate(
                    `/reset-password?token=${encodeURIComponent(res.resetToken)}&email=${encodeURIComponent(res.email)}&via=google`
                  );
                }}
                onError={(msg) => setError(msg)}
              />
            </form>
          )}

          <div className="pt-4 border-t border-subtle flex items-center justify-between text-xs">
            <Link
              to="/login"
              className="text-slate-400 hover:text-white flex items-center gap-1.5 transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Retour connexion
            </Link>
            <Link to="/register" className="text-sky-400 hover:text-sky-300 font-semibold">
              Créer un compte
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};
