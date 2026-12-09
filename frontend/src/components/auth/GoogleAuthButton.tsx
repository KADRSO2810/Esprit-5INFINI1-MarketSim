import React, { useEffect, useRef, useState } from 'react';
import { AtSign, CheckCircle2, Mail, ShieldCheck, User, X, XCircle } from 'lucide-react';
import axios from 'axios';
import {
  checkPseudoAvailability,
  getPublicAuthConfig,
  GoogleLoginResponse,
  GooglePasswordResetVerifyResponse,
  loginWithGoogle,
  PublicAuthConfig,
  verifyGoogleForPasswordReset,
} from '../../api/auth';
import { OrbitalSpinner } from '../ui';

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (cfg: {
            client_id: string;
            callback: (response: { credential?: string }) => void;
          }) => void;
          renderButton: (el: HTMLElement, options: Record<string, unknown>) => void;
        };
      };
    };
  }
}

interface GoogleAuthButtonProps {
  mode?: 'login' | 'register' | 'reset';
  onSuccess?: (accessToken: string, email: string, pseudo?: string) => Promise<void> | void;
  onResetVerified?: (res: GooglePasswordResetVerifyResponse) => void;
  onError: (msg: string) => void;
}

const GoogleLogoSvg: React.FC = () => (
  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#EA4335"
      d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.8-5.4 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.3 14.6 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12S6.7 21.6 12 21.6c6.9 0 9.2-4.8 9.2-7.3 0-.5-.1-.9-.1-1.3H12z"
    />
    <path
      fill="#34A853"
      d="M3.5 7.4l3.2 2.3C7.6 7.6 9.6 6 12 6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.3 14.6 2.4 12 2.4 8.3 2.4 5.1 4.5 3.5 7.4z"
    />
    <path
      fill="#FBBC05"
      d="M12 21.6c3.5 0 6.5-1.2 8.7-3.2l-3.1-2.5c-.9.6-2.1 1.1-3.6 1.1-3.1 0-5.7-2.1-6.6-4.9l-3.2 2.5C5.7 18.8 8.6 21.6 12 21.6z"
    />
    <path
      fill="#4285F4"
      d="M21.2 14.3c0-.5-.1-.9-.1-1.3H12v3.9h5.4c-.3 1.2-1 2.2-1.9 2.8l3.1 2.5c1.8-1.7 2.6-4.1 2.6-7.9z"
    />
  </svg>
);

export const GoogleAuthButton: React.FC<GoogleAuthButtonProps> = ({
  mode = 'login',
  onSuccess,
  onResetVerified,
  onError,
}) => {
  const [config, setConfig] = useState<PublicAuthConfig | null>(null);
  const [loading, setLoading] = useState(false);

  // Dev fallback Google email picker modal (strictement en dev local si activé côté serveur)
  const [devModalOpen, setDevModalOpen] = useState(false);
  const [devEmail, setDevEmail] = useState('');
  const [devName, setDevName] = useState('');

  // Mandatory unique immutable @pseudo completion modal for new Google users
  const [pendingGoogle, setPendingGoogle] = useState<{
    idToken?: string;
    devGoogleEmail?: string;
    devGoogleName?: string;
    email: string;
    displayName?: string;
  } | null>(null);
  const [pseudo, setPseudo] = useState('');
  const [pseudoStatus, setPseudoStatus] = useState<'idle' | 'checking' | 'available' | 'taken' | 'invalid'>('idle');
  const [modalError, setModalError] = useState<string | null>(null);

  const gsiBtnRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    getPublicAuthConfig()
      .then((cfg) => {
        if (active) setConfig(cfg);
      })
      .catch(() => {
        if (active) {
          setConfig({
            googleClientId: (import.meta.env.VITE_GOOGLE_CLIENT_ID as string) || '',
            googleDevFallbackEnabled: false,
            smtpConfigured: false,
          });
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const effectiveClientId =
    (config?.googleClientId && config.googleClientId.trim()) ||
    ((import.meta.env.VITE_GOOGLE_CLIENT_ID as string) || '').trim();

  const devFallbackAllowed = config?.googleDevFallbackEnabled === true;

  const handleGooglePayload = async (payload: {
    idToken?: string;
    devGoogleEmail?: string;
    devGoogleName?: string;
    pseudo?: string;
  }) => {
    setLoading(true);
    setModalError(null);
    try {
      if (mode === 'reset') {
        const res = await verifyGoogleForPasswordReset({
          idToken: payload.idToken,
          devGoogleEmail: payload.devGoogleEmail,
          devGoogleName: payload.devGoogleName,
        });
        setDevModalOpen(false);
        onResetVerified?.(res);
        return;
      }

      const res: GoogleLoginResponse = await loginWithGoogle(payload);
      if (res.needsPseudo) {
        setDevModalOpen(false);
        setPendingGoogle({
          idToken: payload.idToken,
          devGoogleEmail: payload.devGoogleEmail,
          devGoogleName: payload.devGoogleName,
          email: res.email,
          displayName: res.displayName,
        });
        setPseudo(res.suggestedPseudo || '');
        return;
      }
      if (res.accessToken && onSuccess) {
        setPendingGoogle(null);
        setDevModalOpen(false);
        await onSuccess(res.accessToken, res.email, res.pseudo);
      }
    } catch (err: unknown) {
      const msg = axios.isAxiosError(err)
        ? err.response?.data?.message || 'Échec de l’authentification Google.'
        : 'Échec de l’authentification Google.';
      if (pendingGoogle || devModalOpen) {
        setModalError(msg);
      } else {
        onError(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  // Render real Google Identity Services button when clientId is configured
  useEffect(() => {
    if (!effectiveClientId || !gsiBtnRef.current) return;

    const initGsi = () => {
      if (!window.google?.accounts?.id || !gsiBtnRef.current) return;
      gsiBtnRef.current.innerHTML = '';
      window.google.accounts.id.initialize({
        client_id: effectiveClientId,
        callback: (resp) => {
          if (resp.credential) {
            handleGooglePayload({ idToken: resp.credential });
          }
        },
      });
      window.google.accounts.id.renderButton(gsiBtnRef.current, {
        theme: 'filled_black',
        size: 'large',
        shape: 'pill',
        width: 340,
        text: mode === 'register' ? 'signup_with' : 'continue_with',
        locale: 'fr',
      });
    };

    if (window.google?.accounts?.id) {
      initGsi();
      return;
    }

    const existing = document.querySelector('script[src="https://accounts.google.com/gsi/client"]');
    if (existing) {
      existing.addEventListener('load', initGsi);
      return () => existing.removeEventListener('load', initGsi);
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = initGsi;
    document.head.appendChild(script);
  }, [effectiveClientId, mode]);

  // Live @pseudo availability check inside the Google pseudo step
  useEffect(() => {
    if (!pendingGoogle) return;
    const clean = pseudo.trim().replace(/^@/, '');
    if (!clean) {
      setPseudoStatus('idle');
      return;
    }
    if (!/^[a-zA-Z0-9_-]{3,30}$/.test(clean) || /^admin($|_)/i.test(clean)) {
      setPseudoStatus('invalid');
      return;
    }
    setPseudoStatus('checking');
    const timer = window.setTimeout(async () => {
      try {
        const res = await checkPseudoAvailability(clean);
        setPseudoStatus(res.available ? 'available' : 'taken');
      } catch {
        setPseudoStatus('idle');
      }
    }, 280);
    return () => window.clearTimeout(timer);
  }, [pseudo, pendingGoogle]);

  const submitDevGoogle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!devEmail.trim()) {
      setModalError('Veuillez saisir votre adresse Gmail / Google.');
      return;
    }
    await handleGooglePayload({
      devGoogleEmail: devEmail.trim(),
      devGoogleName: devName.trim() || undefined,
    });
  };

  const submitPseudoForGoogle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingGoogle) return;
    const clean = pseudo.trim().replace(/^@/, '');
    if (!/^[a-zA-Z0-9_-]{3,30}$/.test(clean) || /^admin($|_)/i.test(clean)) {
      setModalError("Choisissez un pseudo valide (3-30 car., sans espace, 'admin' réservé).");
      return;
    }
    if (pseudoStatus === 'taken') {
      setModalError(`Le pseudo @${clean} est déjà utilisé par un autre trader.`);
      return;
    }
    await handleGooglePayload({
      idToken: pendingGoogle.idToken,
      devGoogleEmail: pendingGoogle.devGoogleEmail,
      devGoogleName: pendingGoogle.devGoogleName,
      pseudo: clean,
    });
  };

  const fallbackLabel =
    mode === 'register'
      ? 'S’inscrire avec Google'
      : mode === 'reset'
      ? 'Réinitialiser le mot de passe avec Google'
      : 'Continuer avec Google';

  return (
    <>
      <div className="my-5 flex items-center gap-3">
        <div className="h-px flex-1 bg-slate-800" />
        <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500">ou</span>
        <div className="h-px flex-1 bg-slate-800" />
      </div>

      {effectiveClientId ? (
        <div className="flex flex-col items-center gap-2">
          {mode === 'reset' && (
            <p className="text-[11px] text-slate-400 text-center">
              Vérifiez instantanément votre identité Google pour définir un nouveau mot de passe :
            </p>
          )}
          <div ref={gsiBtnRef} className="w-full flex justify-center" />
          {loading && (
            <div className="flex items-center gap-2 text-xs text-sky-300">
              <OrbitalSpinner size="xs" /> Vérification du compte Google...
            </div>
          )}
        </div>
      ) : devFallbackAllowed ? (
        <button
          type="button"
          disabled={loading}
          onClick={() => {
            setModalError(null);
            setDevModalOpen(true);
          }}
          className="w-full flex items-center justify-center gap-2.5 py-2.5 px-4 rounded-xl bg-white hover:bg-slate-100 text-slate-900 font-semibold text-xs border border-slate-200 shadow-sm transition active:scale-[0.985] disabled:opacity-50"
        >
          <GoogleLogoSvg />
          <span>{fallbackLabel}</span>
        </button>
      ) : (
        <div className="rounded-xl border border-slate-700/60 bg-slate-900/50 px-3.5 py-2.5 text-center space-y-1">
          <div className="flex items-center justify-center gap-2 text-xs font-semibold text-slate-300">
            <GoogleLogoSvg />
            <span>{fallbackLabel}</span>
          </div>
          <p className="text-[10px] text-slate-500">
            Ajoutez <code className="font-mono text-sky-400">GOOGLE_CLIENT_ID</code> sur le serveur pour activer Google OAuth en production.
          </p>
        </div>
      )}

      {/* Modal Google OAuth Local Dev (when GOOGLE_CLIENT_ID is not yet set in env) */}
      {devModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-[#0B1220] p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="h-9 w-9 rounded-xl bg-white flex items-center justify-center shadow">
                  <GoogleLogoSvg />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">
                    {mode === 'reset' ? 'Réinitialisation via Google' : 'Connexion avec Google'}
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    {mode === 'reset'
                      ? 'Vérifiez votre compte Google pour choisir un nouveau mot de passe'
                      : 'Authentification Google OAuth · Choix du @pseudo automatique si nouveau compte'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDevModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 p-3 text-[11px] text-sky-200 leading-relaxed">
              Mode test local actif (aucun <code className="font-mono text-sky-300">GOOGLE_CLIENT_ID</code> détecté).
              Saisissez votre adresse Gmail / Google pour tester le flux complet.
            </div>

            {modalError && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
                {modalError}
              </div>
            )}

            <form onSubmit={submitDevGoogle} className="space-y-3">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-300 mb-1">
                  Adresse Gmail / Google
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={devEmail}
                    onChange={(e) => setDevEmail(e.target.value)}
                    placeholder="prenom.nom@gmail.com"
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#070B14] border border-slate-700 text-xs text-white focus:border-sky-400 focus:outline-none"
                  />
                </div>
              </div>

              {mode !== 'reset' && (
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-300 mb-1">
                    Nom du profil Google (optionnel)
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={devName}
                      onChange={(e) => setDevName(e.target.value)}
                      placeholder="ex: Mohamed Aziz"
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#070B14] border border-slate-700 text-xs text-white focus:border-sky-400 focus:outline-none"
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 rounded-xl bg-white hover:bg-slate-100 text-slate-950 font-bold text-xs flex items-center justify-center gap-2 transition disabled:opacity-50"
              >
                <GoogleLogoSvg />
                {loading
                  ? 'Vérification Google...'
                  : mode === 'reset'
                  ? 'Vérifier ce compte Google'
                  : 'Poursuivre avec ce compte Google'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Mandatory Unique Immutable @pseudo Modal for First-Time Google Users */}
      {pendingGoogle && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl border border-sky-500/40 bg-[#0B1220] p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="h-10 w-10 rounded-xl bg-sky-500/15 border border-sky-500/40 flex items-center justify-center text-sky-400">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Choisissez votre Pseudo Unique</h3>
                  <p className="text-[11px] text-slate-400">
                    Compte Google : <span className="text-sky-300 font-mono">{pendingGoogle.email}</span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPendingGoogle(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">
              Pour finaliser votre inscription Google sur MarketSim, choisissez votre identifiant{' '}
              <span className="font-mono text-sky-300 font-semibold">@pseudo</span> unique. Il sera utilisé pour vos duels 1v1, vos amis et la messagerie, et ne pourra plus être modifié.
            </p>

            {modalError && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
                {modalError}
              </div>
            )}

            <form onSubmit={submitPseudoForGoogle} className="space-y-4">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                    Votre Pseudo Unique (Définitif)
                  </label>
                  {pseudoStatus === 'available' && (
                    <span className="text-[10px] font-mono font-bold text-emerald-400 flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" /> Disponible
                    </span>
                  )}
                  {pseudoStatus === 'taken' && (
                    <span className="text-[10px] font-mono font-bold text-rose-400 flex items-center gap-1">
                      <XCircle className="w-3 h-3" /> Déjà pris
                    </span>
                  )}
                  {pseudoStatus === 'invalid' && (
                    <span className="text-[10px] font-mono font-bold text-amber-400">
                      3-30 car. (non réservé)
                    </span>
                  )}
                </div>

                <div className="relative">
                  <AtSign className="w-4 h-4 text-sky-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={30}
                    value={pseudo}
                    onChange={(e) => setPseudo(e.target.value.replace(/\s+/g, ''))}
                    placeholder="ex: aziz_trader"
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#070B14] border border-slate-700 text-sm font-mono text-white focus:border-sky-400 focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading || pseudoStatus === 'taken' || pseudoStatus === 'invalid'}
                className="w-full py-2.5 rounded-xl btn-primary-cyan text-slate-950 font-bold text-xs flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {loading ? 'Création du compte Google...' : `Confirmer @${pseudo.replace(/^@/, '') || 'pseudo'} & Entrer`}
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
