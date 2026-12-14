export interface IosPwaEnvironment {
  isIosDevice: boolean;
  isSafari: boolean;
  isStandalone: boolean;
}

/** Détecte si l'application tourne déjà en mode PWA installée (écran d'accueil). */
export function isStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  const iosStandalone = nav.standalone === true;
  const displayStandalone =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;
  return iosStandalone || displayStandalone;
}

/** Détecte iOS / iPadOS (y compris iPadOS en mode bureau) et si le navigateur est Safari. */
export function detectIosEnvironment(): IosPwaEnvironment {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return { isIosDevice: false, isSafari: false, isStandalone: false };
  }

  const ua = navigator.userAgent || '';
  const platform = navigator.platform || '';
  const maxTouchPoints = navigator.maxTouchPoints || 0;

  const isIosDevice =
    /iPad|iPhone|iPod/i.test(ua) || (platform === 'MacIntel' && maxTouchPoints > 1);

  const isOtherIosBrowser = /CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo|FBAN|FBAV|Instagram/i.test(ua);
  const isSafari = isIosDevice && /Safari/i.test(ua) && !isOtherIosBrowser;

  return {
    isIosDevice,
    isSafari,
    isStandalone: isStandaloneMode(),
  };
}

let waitingWorker: ServiceWorker | null = null;

/**
 * Enregistre le Service Worker `/sw.js` en production uniquement et notifie
 * l'interface lorsqu'une nouvelle version est prête (mise à jour contrôlée).
 */
export function registerPwaServiceWorker(onUpdateReady: () => void): () => void {
  if (
    typeof window === 'undefined' ||
    !('serviceWorker' in navigator) ||
    import.meta.env.DEV
  ) {
    return () => {};
  }

  let refreshing = false;

  const onControllerChange = () => {
    if (refreshing) return;
    refreshing = true;
    window.location.reload();
  };

  navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);

  let registrationRef: ServiceWorkerRegistration | null = null;

  const register = async () => {
    try {
      const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      registrationRef = reg;

      if (reg.waiting) {
        waitingWorker = reg.waiting;
        onUpdateReady();
      }

      reg.addEventListener('updatefound', () => {
        const installing = reg.installing;
        if (!installing) return;
        installing.addEventListener('statechange', () => {
          if (installing.state === 'installed' && navigator.serviceWorker.controller) {
            waitingWorker = installing;
            onUpdateReady();
          }
        });
      });
    } catch {
      // Service Worker indisponible (ex: navigation privée restrictive)
    }
  };

  const onVisibilityChange = () => {
    if (document.visibilityState === 'visible' && registrationRef) {
      void registrationRef.update().catch(() => {});
    }
  };

  if (document.readyState === 'complete') {
    void register();
  } else {
    window.addEventListener('load', register, { once: true });
  }
  document.addEventListener('visibilitychange', onVisibilityChange);

  return () => {
    navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
    document.removeEventListener('visibilitychange', onVisibilityChange);
  };
}

/** Active la nouvelle version du Service Worker après clic explicite de l'utilisateur. */
export function applyPendingPwaUpdate(): void {
  if (waitingWorker) {
    waitingWorker.postMessage({ type: 'SKIP_WAITING' });
  } else {
    window.location.reload();
  }
}
