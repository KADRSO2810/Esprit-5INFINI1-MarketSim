import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Accelerometer } from 'expo-sensors';
import { hapticImpact, hapticSuccess } from '../services/haptics';

const SHAKE_KEY = 'marketsim_shake_privacy_enabled';
const BIO_TRADE_KEY = 'marketsim_biometric_trade_guard';

interface MobileFeaturesContextValue {
  privacyMode: boolean;
  shakePrivacyEnabled: boolean;
  biometricTradeGuard: boolean;
  lastShakeToast: string | null;
  togglePrivacyMode: () => void;
  setShakePrivacyEnabled: (enabled: boolean) => Promise<void>;
  setBiometricTradeGuard: (enabled: boolean) => Promise<void>;
  maskValue: (formatted: string) => string;
}

const MobileFeaturesContext = createContext<MobileFeaturesContextValue | null>(null);

export const MobileFeaturesProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [privacyMode, setPrivacyMode] = useState(false);
  const [shakePrivacyEnabled, setShakeState] = useState(true);
  const [biometricTradeGuard, setBioTradeState] = useState(false);
  const [lastShakeToast, setLastShakeToast] = useState<string | null>(null);

  const lastShakeAtRef = useRef(0);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    void Promise.all([
      AsyncStorage.getItem(SHAKE_KEY),
      AsyncStorage.getItem(BIO_TRADE_KEY),
    ]).then(([s, b]) => {
      if (s !== null) setShakeState(s !== 'false');
      if (b !== null) setBioTradeState(b === 'true');
    });
  }, []);

  const showToast = useCallback((msg: string) => {
    setLastShakeToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setLastShakeToast(null), 2400);
  }, []);

  const togglePrivacyMode = useCallback(() => {
    setPrivacyMode((prev) => {
      const next = !prev;
      void hapticImpact('medium');
      showToast(
        next ? 'Mode Discrétion activé · Soldes masqués' : 'Mode Discrétion désactivé'
      );
      return next;
    });
  }, [showToast]);

  // Accéléromètre natif : Secouer le téléphone pour masquer/réafficher tous les montants
  useEffect(() => {
    if (!shakePrivacyEnabled || Platform.OS === 'web') return;

    let sub: { remove: () => void } | null = null;
    const startSensor = () => {
      try {
        Accelerometer.setUpdateInterval(140);
        sub = Accelerometer.addListener(({ x, y, z }) => {
          const gForce = Math.sqrt(x * x + y * y + z * z);
          if (gForce > 2.45) {
            const now = Date.now();
            if (now - lastShakeAtRef.current > 1500) {
              lastShakeAtRef.current = now;
              togglePrivacyMode();
            }
          }
        });
      } catch {
        // non-fatal on simulators without accelerometer
      }
    };

    const bootTimer = setTimeout(startSensor, 1500);
    const appSub = AppState.addEventListener('change', (state) => {
      if (state === 'background') {
        sub?.remove();
        sub = null;
      } else if (state === 'active' && !sub) {
        startSensor();
      }
    });

    return () => {
      clearTimeout(bootTimer);
      sub?.remove();
      appSub.remove();
    };
  }, [shakePrivacyEnabled, togglePrivacyMode]);

  const setShakePrivacyEnabled = useCallback(async (enabled: boolean) => {
    setShakeState(enabled);
    await AsyncStorage.setItem(SHAKE_KEY, enabled ? 'true' : 'false');
    await hapticSuccess();
  }, []);

  const setBiometricTradeGuard = useCallback(async (enabled: boolean) => {
    setBioTradeState(enabled);
    await AsyncStorage.setItem(BIO_TRADE_KEY, enabled ? 'true' : 'false');
    await hapticSuccess();
  }, []);

  const maskValue = useCallback(
    (formatted: string) => (privacyMode ? '••••••' : formatted),
    [privacyMode]
  );

  return (
    <MobileFeaturesContext.Provider
      value={{
        privacyMode,
        shakePrivacyEnabled,
        biometricTradeGuard,
        lastShakeToast,
        togglePrivacyMode,
        setShakePrivacyEnabled,
        setBiometricTradeGuard,
        maskValue,
      }}
    >
      {children}
    </MobileFeaturesContext.Provider>
  );
};

export function useMobileFeatures(): MobileFeaturesContextValue {
  const ctx = useContext(MobileFeaturesContext);
  if (!ctx) throw new Error('useMobileFeatures doit être utilisé dans MobileFeaturesProvider');
  return ctx;
}
