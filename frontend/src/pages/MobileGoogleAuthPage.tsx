import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { getPublicAuthConfig } from '../api/auth';
import { Seo } from '../components/seo/Seo';

const ALLOWED_MOBILE_SCHEME = /^(exp|exps|marketsim):\/\//i;

function isSafeMobileRedirect(url: string | null): url is string {
  if (!url) return false;
  return ALLOWED_MOBILE_SCHEME.test(url.trim());
}

/**
 * Passerelle sécurisée OAuth Google pour l'application mobile MarketSim (Expo Go & APK Android).
 * Hébergée sur l'origine HTTPS autorisée par Google Cloud (https://marketsim-2jp.pages.dev),
 * elle récupère un id_token Google signé puis le renvoie exclusivement vers un schéma mobile autorisé
 * (`exp://`, `exps://` ou `marketsim://`) dans le fragment `#idToken=...`.
 */
export const MobileGoogleAuthPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const redirect = searchParams.get('redirect');
  const mode = searchParams.get('mode') || 'login';

  const [clientId, setClientId] = useState<string>(
    ((import.meta.env.VITE_GOOGLE_CLIENT_ID as string) || '').trim()
  );
  const [error, setError] = useState<string | null>(null);
  const [callbackUrl, setCallbackUrl] = useState<string | null>(null);
  const btnRef = useRef<HTMLDivElement | null>(null);

  const validRedirect = isSafeMobileRedirect(redirect);

  useEffect(() => {
    if (clientId) return;
    getPublicAuthConfig()
      .then((cfg) => {
        if (cfg.googleClientId?.trim()) {
          setClientId(cfg.googleClientId.trim());
        } else {
          setError('Client ID Google non configuré sur le serveur.');
        }
      })
      .catch(() => {
        setError('Impossible de charger la configuration Google OAuth.');
      });
  }, [clientId]);

  useEffect(() => {
    if (!validRedirect || !clientId || !btnRef.current) return;

    const initGsi = () => {
      const gsi = window.google?.accounts?.id;
      if (!gsi || !btnRef.current) return;
      btnRef.current.innerHTML = '';
      gsi.initialize({
        client_id: clientId,
        callback: (resp: { credential?: string }) => {
          if (!resp.credential) {
            setError('Aucun jeton Google reçu. Veuillez réessayer.');
            return;
          }
          const target = `${redirect.trim()}#idToken=${encodeURIComponent(resp.credential)}`;
          setCallbackUrl(target);
          window.location.replace(target);
        },
      });
      gsi.renderButton(btnRef.current, {
        theme: 'filled_black',
        size: 'large',
        shape: 'pill',
        width: 300,
        text: mode === 'register' ? 'signup_with' : 'continue_with',
        locale: 'fr',
      });
    };

    if (window.google?.accounts?.id) {
      initGsi();
      return;
    }

    const existing = document.querySelector(
      'script[src="https://accounts.google.com/gsi/client"]'
    );
    if (existing) {
      existing.addEventListener('load', initGsi);
      return () => existing.removeEventListener('load', initGsi);
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = initGsi;
    script.onerror = () => setError('Impossible de charger Google Identity Services.');
    document.head.appendChild(script);
  }, [validRedirect, clientId, redirect, mode]);

  const titleLabel =
    mode === 'reset'
      ? 'Réinitialisation via Google'
      : mode === 'register'
        ? 'Inscription Google · MarketSim Mobile'
        : 'Connexion Google · MarketSim Mobile';

  return (
    <div className="min-h-screen bg-[#060A13] text-slate-100 flex items-center justify-center p-5">
      <Seo
        title="Authentification Google Mobile — MarketSim Quant"
        description="Passerelle sécurisée Google OAuth pour MarketSim Quant Mobile."
        canonicalPath="/mobile-google-auth"
        noIndex
      />

      <div className="w-full max-w-md rounded-2xl border border-sky-500/30 bg-[#0B1220] p-6 shadow-2xl space-y-5 text-center">
        <div className="mx-auto w-12 h-12 rounded-2xl bg-gradient-to-br from-sky-400 via-violet-500 to-fuchsia-500 flex items-center justify-center text-slate-950 font-black text-xl">
          ↗
        </div>

        <div className="space-y-1">
          <h1 className="text-lg font-extrabold text-white">{titleLabel}</h1>
          <p className="text-xs text-slate-400">
            Sélectionnez votre compte Google ci-dessous : vous serez automatiquement renvoyé vers l’application mobile.
          </p>
        </div>

        {!validRedirect ? (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 p-3 text-xs text-rose-200">
            Lien de redirection mobile invalide. Ouvrez cette page uniquement depuis l’application mobile MarketSim Quant.
          </div>
        ) : error ? (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 p-3 text-xs text-rose-200">
            {error}
          </div>
        ) : callbackUrl ? (
          <div className="space-y-3">
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 p-3 text-xs text-emerald-200">
              Compte Google vérifié ! Retour vers MarketSim Quant Mobile…
            </div>
            <a
              href={callbackUrl}
              className="block w-full py-3 rounded-xl bg-sky-400 text-slate-950 font-bold text-sm"
            >
              Retourner dans MarketSim Mobile
            </a>
          </div>
        ) : (
          <div className="py-2 flex flex-col items-center gap-3">
            <div ref={btnRef} className="flex justify-center min-h-[44px]" />
            {!clientId && (
              <p className="text-xs text-slate-400">Chargement de Google Sign-In…</p>
            )}
          </div>
        )}

        {validRedirect && !callbackUrl ? (
          <a
            href={`${redirect.trim()}#error=${encodeURIComponent('Connexion Google annulée.')}`}
            className="inline-block text-xs text-slate-400 hover:text-slate-200 underline"
          >
            Annuler et retourner à l’application
          </a>
        ) : null}
      </div>
    </div>
  );
};
