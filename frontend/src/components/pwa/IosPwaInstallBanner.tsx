import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { PlusSquare, RefreshCw, Share, Smartphone, X } from 'lucide-react';
import {
  applyPendingPwaUpdate,
  detectIosEnvironment,
  registerPwaServiceWorker,
} from '../../utils/pwa';

const IOS_DISMISS_KEY = 'ms_ios_pwa_banner_dismissed_until';
const DISMISS_DURATION_MS = 14 * 24 * 60 * 60 * 1000; // 14 jours

/**
 * 1. Enregistre le Service Worker PWA et affiche un bandeau de mise à jour contrôlée
 *    lorsqu'une nouvelle version est prête (jamais de rechargement brutal non sollicité).
 * 2. Sur iPhone/iPad hors mode standalone, affiche un bandeau d'aide clair
 *    « Installer sur iPhone » (Safari -> Partager -> Sur l'écran d'accueil).
 */
export const IosPwaInstallBanner: React.FC = () => {
  const location = useLocation();
  const [showIosBanner, setShowIosBanner] = useState(false);
  const [isSafari, setIsSafari] = useState(true);
  const [updateReady, setUpdateReady] = useState(false);

  useEffect(() => {
    const cleanupSw = registerPwaServiceWorker(() => {
      setUpdateReady(true);
    });
    return cleanupSw;
  }, []);

  useEffect(() => {
    const env = detectIosEnvironment();
    if (!env.isIosDevice || env.isStandalone) {
      setShowIosBanner(false);
      return;
    }
    setIsSafari(env.isSafari);

    try {
      const untilRaw = localStorage.getItem(IOS_DISMISS_KEY);
      if (untilRaw && Number(untilRaw) > Date.now()) {
        return;
      }
    } catch {
      // ignore storage errors
    }

    const timer = window.setTimeout(() => {
      setShowIosBanner(true);
    }, 1800);
    return () => window.clearTimeout(timer);
  }, []);

  // Ne jamais afficher sur la passerelle technique OAuth mobile
  if (location.pathname.startsWith('/mobile-google-auth')) {
    return null;
  }

  const dismissIosBanner = () => {
    setShowIosBanner(false);
    try {
      localStorage.setItem(IOS_DISMISS_KEY, String(Date.now() + DISMISS_DURATION_MS));
    } catch {
      // ignore
    }
  };

  return (
    <>
      {/* Bandeau de mise à jour contrôlée du Service Worker */}
      {updateReady && (
        <div
          role="status"
          className="fixed top-4 right-4 left-4 sm:left-auto sm:max-w-sm z-50 rounded-2xl border border-sky-400/40 bg-[#0B1220]/95 backdrop-blur-md p-3.5 shadow-2xl flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <RefreshCw className="w-4 h-4 text-sky-400 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-xs font-bold text-white truncate">Nouvelle version prête</p>
              <p className="text-[11px] text-slate-400">Actualisez pour appliquer les nouveautés.</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => applyPendingPwaUpdate()}
              className="px-3 py-1.5 rounded-lg bg-sky-400 text-slate-950 text-xs font-bold hover:bg-sky-300 transition"
            >
              Actualiser
            </button>
            <button
              type="button"
              onClick={() => setUpdateReady(false)}
              className="p-1 text-slate-400 hover:text-white"
              aria-label="Fermer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Bandeau d'installation PWA sur iOS / iPadOS (hors mode standalone) */}
      {showIosBanner && (
        <aside
          aria-label="Installer MarketSim sur iPhone"
          className="fixed bottom-3 inset-x-3 sm:left-auto sm:right-4 sm:max-w-sm z-50 rounded-2xl border border-sky-400/35 bg-[#0B1220]/95 backdrop-blur-xl p-4 shadow-2xl text-slate-100"
          style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-sky-500/15 border border-sky-400/30 flex items-center justify-center shrink-0">
                <Smartphone className="w-4 h-4 text-sky-400" aria-hidden="true" />
              </div>
              <div>
                <p className="text-xs font-bold text-white">Installer sur votre iPhone</p>
                <p className="text-[11px] text-slate-400">Accès plein écran gratuit (PWA)</p>
              </div>
            </div>
            <button
              type="button"
              onClick={dismissIosBanner}
              className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              aria-label="Masquer le guide d'installation iOS"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {isSafari ? (
            <ol className="mt-3 space-y-2 text-[11.5px] text-slate-300">
              <li className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-sky-500/20 text-sky-300 font-mono text-[10px] font-bold flex items-center justify-center shrink-0">
                  1
                </span>
                <span className="flex items-center gap-1 flex-wrap">
                  Touchez <Share className="w-3.5 h-3.5 text-sky-400 inline" aria-hidden="true" />{' '}
                  <strong className="text-white">Partager</strong> dans la barre Safari
                </span>
              </li>
              <li className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-sky-500/20 text-sky-300 font-mono text-[10px] font-bold flex items-center justify-center shrink-0">
                  2
                </span>
                <span className="flex items-center gap-1 flex-wrap">
                  Choisissez{' '}
                  <PlusSquare className="w-3.5 h-3.5 text-emerald-400 inline" aria-hidden="true" />{' '}
                  <strong className="text-white">Sur l&apos;écran d&apos;accueil</strong> →{' '}
                  <strong className="text-white">Ajouter</strong>
                </span>
              </li>
            </ol>
          ) : (
            <p className="mt-3 text-[11.5px] text-slate-300 leading-relaxed">
              Sur iOS, l&apos;installation sur l&apos;écran d&apos;accueil nécessite{' '}
              <strong className="text-white">Safari</strong>. Copiez l&apos;adresse et ouvrez-la dans
              Safari puis touchez <strong className="text-white">Partager → Sur l&apos;écran d&apos;accueil</strong>.
            </p>
          )}
        </aside>
      )}
    </>
  );
};
