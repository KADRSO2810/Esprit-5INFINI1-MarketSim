import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState, AppStateStatus } from 'react-native';
import { Client, IMessage } from '@stomp/stompjs';
import {
  ApiHttpError,
  setApiAccessToken,
  setAuthInvalidatedHandler,
  setServerStatusHandler,
  setServerWakingHandler,
} from '../api/client';
import {
  checkApiHealth,
  getMe,
  GoogleLoginResponse,
  loginUser,
  loginWithGoogle,
  registerUser,
} from '../api/endpoints';
import { WS_URL } from '../config/env';
import {
  authenticateWithBiometrics,
  BiometricCapability,
  getBiometricCapability,
} from '../services/biometrics';
import {
  hapticError,
  hapticSuccess,
  setGlobalHapticsEnabled,
} from '../services/haptics';
import {
  clearAuthToken,
  clearCachedUserProfile,
  getAuthToken,
  getBiometricPreference,
  getHapticsPreference,
  loadCachedUserProfile,
  saveAuthToken,
  saveCachedUserProfile,
  setBiometricPreference,
  setHapticsPreference,
} from '../services/secureStorage';
import { clearAllApiCache } from '../services/apiCache';
import type { ModerationNotice, UserProfile } from '../types/models';
import { ensureTextEncodingPolyfill } from '../utils/textPolyfill';

function isJwtExpired(jwt: string): boolean {
  try {
    const parts = jwt.split('.');
    if (parts.length < 2) return false;
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
    const atobFn = (globalThis as unknown as { atob?: (s: string) => string }).atob;
    if (typeof atobFn !== 'function') return false;
    const payload = JSON.parse(atobFn(b64 + pad)) as { exp?: number };
    return Boolean(payload.exp && payload.exp * 1000 <= Date.now());
  } catch {
    return false;
  }
}

function decodeOptimisticProfileFromJwt(jwt: string): UserProfile | null {
  try {
    const parts = jwt.split('.');
    if (parts.length < 2) return null;
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
    const atobFn = (globalThis as unknown as { atob?: (s: string) => string }).atob;
    if (typeof atobFn !== 'function') return null;
    const payload = JSON.parse(atobFn(b64 + pad)) as { sub?: string; exp?: number; role?: string };
    if (payload.exp && payload.exp * 1000 < Date.now()) return null;
    if (!payload.sub) return null;
    return {
      id: 0,
      email: payload.sub,
      pseudo: payload.sub.split('@')[0],
      role: payload.role === 'ADMIN' ? 'ADMIN' : 'USER',
    };
  } catch {
    return null;
  }
}

export type ServerHealthState = 'checking' | 'online' | 'waking' | 'offline';

interface AuthContextValue {
  user: UserProfile | null;
  token: string | null;
  loading: boolean;
  serverWaking: boolean;
  serverStatus: ServerHealthState;
  biometricLocked: boolean;
  biometricEnabled: boolean;
  biometricCapability: BiometricCapability;
  hapticsEnabled: boolean;
  moderationNotice: ModerationNotice | null;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, pseudo: string, password: string) => Promise<void>;
  completeGoogleSignIn: (idToken: string, pseudo?: string) => Promise<GoogleLoginResponse>;
  signOut: (notice?: ModerationNotice | null) => Promise<void>;
  wakeServerNow: () => Promise<void>;
  unlockWithBiometrics: () => Promise<boolean>;
  toggleBiometrics: (enabled: boolean) => Promise<boolean>;
  toggleHaptics: (enabled: boolean) => Promise<void>;
  clearModerationNotice: () => void;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [serverWaking, setServerWaking] = useState(false);
  const [serverStatus, setServerStatus] = useState<ServerHealthState>('checking');
  const [biometricLocked, setBiometricLocked] = useState(false);
  const [biometricEnabled, setBiometricEnabled] = useState(false);
  const [biometricCapability, setBiometricCapability] = useState<BiometricCapability>({
    available: false,
    label: 'Vérification...',
  });
  const [hapticsEnabled, setHapticsEnabled] = useState(true);
  const [moderationNotice, setModerationNotice] = useState<ModerationNotice | null>(null);

  const backgroundTimestampRef = useRef<number | null>(null);
  const moderationClientRef = useRef<Client | null>(null);

  const signOut = useCallback(async (notice: ModerationNotice | null = null) => {
    setApiAccessToken(null);
    await Promise.all([clearAuthToken(), clearCachedUserProfile(), clearAllApiCache()]);
    setToken(null);
    setUser(null);
    setBiometricLocked(false);
    if (notice) {
      setModerationNotice(notice);
      await hapticError();
    }
  }, []);

  const wakeServerNow = useCallback(async () => {
    setServerStatus('checking');
    try {
      await checkApiHealth();
      setServerStatus('online');
      setServerWaking(false);
    } catch {
      setServerStatus('offline');
    }
  }, []);

  useEffect(() => {
    setAuthInvalidatedHandler((notice) => {
      void signOut(notice);
    });
    setServerWakingHandler((waking) => {
      setServerWaking(waking);
    });
    setServerStatusHandler((st) => {
      setServerStatus(st);
    });
    return () => {
      setAuthInvalidatedHandler(null);
      setServerWakingHandler(null);
      setServerStatusHandler(null);
    };
  }, [signOut]);

  // Bootstrap instantané (< 100 ms) : lecture locale uniquement, puis sync réseau non-bloquante
  useEffect(() => {
    let mounted = true;

    const bootstrap = async () => {
      try {
        const [cap, bioPref, hapPref, savedToken, cachedProfile] = await Promise.all([
          getBiometricCapability(),
          getBiometricPreference(),
          getHapticsPreference(),
          getAuthToken(),
          loadCachedUserProfile(),
        ]);

        if (!mounted) return;
        setBiometricCapability(cap);
        setBiometricEnabled(bioPref && cap.available);
        setHapticsEnabled(hapPref);
        setGlobalHapticsEnabled(hapPref);

        if (savedToken) {
          setApiAccessToken(savedToken);
          setToken(savedToken);

          if (bioPref && cap.available) {
            setBiometricLocked(true);
          }

          const optimisticUser = cachedProfile ?? decodeOptimisticProfileFromJwt(savedToken);
          if (optimisticUser) {
            setUser(optimisticUser);
            setLoading(false);
          }

          // Validation & synchronisation profil en arrière-plan (ne bloque jamais l'ouverture)
          void getMe()
            .then((profile) => {
              if (!mounted) return;
              setUser(profile);
              setServerStatus('online');
              setServerWaking(false);
              void saveCachedUserProfile(profile);
            })
            .catch((err) => {
              if (!mounted) return;
              const isAuthRejected =
                err instanceof ApiHttpError && (err.status === 401 || err.status === 403);
              if (isAuthRejected || !optimisticUser) {
                setApiAccessToken(null);
                void Promise.all([clearAuthToken(), clearCachedUserProfile()]);
                setToken(null);
                setUser(null);
                setBiometricLocked(false);
              }
            })
            .finally(() => {
              if (mounted) setLoading(false);
            });
        } else {
          setLoading(false);
          // Pré-réveil silencieux Render Free seulement sur l'écran Login (non-bloquant)
          void wakeServerNow();
        }
      } catch {
        if (mounted) setLoading(false);
      }
    };

    void bootstrap();
    return () => {
      mounted = false;
    };
  }, [wakeServerNow]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      if (nextState === 'background' || nextState === 'inactive') {
        backgroundTimestampRef.current = Date.now();
        if (moderationClientRef.current?.active) {
          void moderationClientRef.current.deactivate();
        }
      } else if (nextState === 'active') {
        if (token && isJwtExpired(token)) {
          void signOut({
            type: 'SESSION_EXPIRED',
            message: 'Votre session a expiré. Veuillez vous reconnecter.',
          });
          return;
        }
        if (moderationClientRef.current && !moderationClientRef.current.active && user?.id) {
          moderationClientRef.current.activate();
        }
        const leftAt = backgroundTimestampRef.current;
        backgroundTimestampRef.current = null;
        if (leftAt && Date.now() - leftAt > 30_000 && biometricEnabled && token && user) {
          setBiometricLocked(true);
        }
      }
    });
    return () => subscription.remove();
  }, [biometricEnabled, token, user, signOut]);

  // Écoute WebSocket temps réel Kick / Ban Admin (`/topic/moderation/{userId}`) — différé de 2.5s au boot
  useEffect(() => {
    if (!user?.id || user.id <= 0 || !token) return;

    let activeClient: Client | null = null;
    const delayTimer = setTimeout(() => {
      ensureTextEncodingPolyfill();
      const client = new Client({
        brokerURL: WS_URL,
        reconnectDelay: 6000,
        heartbeatIncoming: 15000,
        heartbeatOutgoing: 15000,
        debug: () => {},
        onConnect: () => {
          client.subscribe(`/topic/moderation/${user.id}`, (message: IMessage) => {
            try {
              const payload = JSON.parse(message.body) as {
                action?: 'KICK' | 'BAN';
                message?: string;
                reason?: string;
                bannedUntil?: string | null;
              };
              const notice: ModerationNotice = {
                type: payload.action === 'BAN' ? 'ACCOUNT_BANNED' : 'SESSION_KICKED',
                message:
                  payload.message ||
                  (payload.action === 'BAN'
                    ? 'Votre compte vient d’être suspendu par un administrateur.'
                    : 'Votre session a été déconnectée par un administrateur.'),
                reason: payload.reason,
                bannedUntil: payload.bannedUntil ?? null,
              };
              void signOut(notice);
            } catch {
              // ignore
            }
          });
        },
      });

      client.activate();
      activeClient = client;
      moderationClientRef.current = client;
    }, 2500);

    return () => {
      clearTimeout(delayTimer);
      if (activeClient) {
        void activeClient.deactivate();
      }
      moderationClientRef.current = null;
    };
  }, [user?.id, token, signOut]);

  const signIn = useCallback(async (email: string, password: string) => {
    setModerationNotice(null);
    const res = await loginUser(email, password);
    setApiAccessToken(res.accessToken);
    await saveAuthToken(res.accessToken);
    setToken(res.accessToken);
    const profile = await getMe();
    setUser(profile);
    void saveCachedUserProfile(profile);
    setBiometricLocked(false);
    await hapticSuccess();
  }, []);

  const signUp = useCallback(
    async (email: string, pseudo: string, password: string) => {
      setModerationNotice(null);
      await registerUser(email, pseudo, password);
      await signIn(email, password);
    },
    [signIn]
  );

  const completeGoogleSignIn = useCallback(
    async (idToken: string, pseudo?: string): Promise<GoogleLoginResponse> => {
      setModerationNotice(null);
      const res = await loginWithGoogle({ idToken, pseudo });
      if (!res.needsPseudo && res.accessToken) {
        setApiAccessToken(res.accessToken);
        await saveAuthToken(res.accessToken);
        setToken(res.accessToken);
        const profile = await getMe();
        setUser(profile);
        void saveCachedUserProfile(profile);
        setBiometricLocked(false);
        await hapticSuccess();
      }
      return res;
    },
    []
  );

  const unlockWithBiometrics = useCallback(async (): Promise<boolean> => {
    const ok = await authenticateWithBiometrics('Déverrouiller MarketSim Quant');
    if (ok) {
      setBiometricLocked(false);
      await hapticSuccess();
    } else {
      await hapticError();
    }
    return ok;
  }, []);

  const toggleBiometrics = useCallback(
    async (enabled: boolean): Promise<boolean> => {
      if (enabled) {
        if (!biometricCapability.available) return false;
        const ok = await authenticateWithBiometrics('Activer le verrouillage biométrique');
        if (!ok) return false;
      }
      await setBiometricPreference(enabled);
      setBiometricEnabled(enabled);
      await hapticSuccess();
      return true;
    },
    [biometricCapability.available]
  );

  const toggleHaptics = useCallback(async (enabled: boolean) => {
    await setHapticsPreference(enabled);
    setHapticsEnabled(enabled);
    setGlobalHapticsEnabled(enabled);
  }, []);

  const clearModerationNotice = useCallback(() => {
    setModerationNotice(null);
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!token) return;
    const profile = await getMe();
    setUser(profile);
    void saveCachedUserProfile(profile);
  }, [token]);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        serverWaking,
        serverStatus,
        biometricLocked,
        biometricEnabled,
        biometricCapability,
        hapticsEnabled,
        moderationNotice,
        signIn,
        signUp,
        completeGoogleSignIn,
        signOut,
        wakeServerNow,
        unlockWithBiometrics,
        toggleBiometrics,
        toggleHaptics,
        clearModerationNotice,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth doit être utilisé dans AuthProvider');
  return ctx;
}
