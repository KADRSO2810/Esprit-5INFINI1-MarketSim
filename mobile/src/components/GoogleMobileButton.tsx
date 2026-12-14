import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { extractApiError } from '../api/client';
import {
  checkPseudoAvailability,
  GoogleResetVerifyResponse,
  verifyGoogleForPasswordReset,
} from '../api/endpoints';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { GoogleBridgeMode, launchGoogleAuthBridge } from '../services/googleAuth';
import { hapticError, hapticSuccess, hapticTap } from '../services/haptics';
import { Radii, type ThemePalette } from '../theme/tokens';

interface GoogleMobileButtonProps {
  mode: GoogleBridgeMode;
  onError: (msg: string) => void;
  onResetVerified?: (res: GoogleResetVerifyResponse) => void;
}

const GoogleLogo: React.FC = () => (
  <Svg width={18} height={18} viewBox="0 0 24 24">
    <Path
      fill="#EA4335"
      d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.8-5.4 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.3 14.6 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12S6.7 21.6 12 21.6c6.9 0 9.2-4.8 9.2-7.3 0-.5-.1-.9-.1-1.3H12z"
    />
    <Path
      fill="#34A853"
      d="M3.5 7.4l3.2 2.3C7.6 7.6 9.6 6 12 6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.3 14.6 2.4 12 2.4 8.3 2.4 5.1 4.5 3.5 7.4z"
    />
    <Path
      fill="#FBBC05"
      d="M12 21.6c3.5 0 6.5-1.2 8.7-3.2l-3.1-2.5c-.9.6-2.1 1.1-3.6 1.1-3.1 0-5.7-2.1-6.6-4.9l-3.2 2.5C5.7 18.8 8.6 21.6 12 21.6z"
    />
    <Path
      fill="#4285F4"
      d="M21.2 14.3c0-.5-.1-.9-.1-1.3H12v3.9h5.4c-.3 1.2-1 2.2-1.9 2.8l3.1 2.5c1.8-1.7 2.6-4.1 2.6-7.9z"
    />
  </Svg>
);

export const GoogleMobileButton: React.FC<GoogleMobileButtonProps> = ({
  mode,
  onError,
  onResetVerified,
}) => {
  const { completeGoogleSignIn } = useAuth();
  const { colors: Colors } = useTheme();
  const styles = useMemo(() => createStyles(Colors), [Colors]);
  const [busy, setBusy] = useState(false);

  // Modale choix du @pseudo unique pour les nouveaux utilisateurs Google
  const [pendingGoogle, setPendingGoogle] = useState<{
    idToken: string;
    email: string;
    displayName?: string;
  } | null>(null);
  const [pseudo, setPseudo] = useState('');
  const [pseudoStatus, setPseudoStatus] = useState<
    'idle' | 'checking' | 'available' | 'taken' | 'invalid'
  >('idle');
  const [modalErr, setModalErr] = useState<string | null>(null);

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
    const timer = setTimeout(async () => {
      try {
        const res = await checkPseudoAvailability(clean);
        setPseudoStatus(res.available ? 'available' : 'taken');
      } catch {
        setPseudoStatus('idle');
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [pseudo, pendingGoogle]);

  const handlePress = async () => {
    void hapticTap();
    setBusy(true);
    try {
      const bridge = await launchGoogleAuthBridge(mode);
      if (bridge.cancelled) {
        return;
      }
      if (bridge.error || !bridge.idToken) {
        onError(bridge.error || 'Authentification Google annulée.');
        await hapticError();
        return;
      }

      if (mode === 'reset') {
        const res = await verifyGoogleForPasswordReset(bridge.idToken);
        await hapticSuccess();
        onResetVerified?.(res);
        return;
      }

      const authRes = await completeGoogleSignIn(bridge.idToken);
      if (authRes.needsPseudo) {
        setPendingGoogle({
          idToken: bridge.idToken,
          email: authRes.email,
          displayName: authRes.displayName,
        });
        setPseudo(authRes.suggestedPseudo || '');
        setModalErr(null);
      }
    } catch (err) {
      await hapticError();
      onError(extractApiError(err, 'Échec de l’authentification Google.'));
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmPseudo = async () => {
    if (!pendingGoogle) return;
    const clean = pseudo.trim().replace(/^@/, '');
    if (!/^[a-zA-Z0-9_-]{3,30}$/.test(clean) || /^admin($|_)/i.test(clean)) {
      setModalErr("Choisissez un pseudo valide (3-30 car., 'admin' réservé).");
      await hapticError();
      return;
    }
    if (pseudoStatus === 'taken') {
      setModalErr(`Le pseudo @${clean} est déjà pris.`);
      await hapticError();
      return;
    }

    setBusy(true);
    setModalErr(null);
    try {
      await completeGoogleSignIn(pendingGoogle.idToken, clean);
      setPendingGoogle(null);
    } catch (err) {
      await hapticError();
      setModalErr(extractApiError(err, 'Impossible de finaliser la création du compte Google.'));
    } finally {
      setBusy(false);
    }
  };

  const label =
    mode === 'register'
      ? 'S’inscrire avec Google'
      : mode === 'reset'
        ? 'Réinitialiser avec Google'
        : 'Continuer avec Google';

  return (
    <>
      <View style={styles.dividerRow}>
        <View style={styles.dividerLine} />
        <Text style={styles.dividerText}>OU</Text>
        <View style={styles.dividerLine} />
      </View>

      <Pressable
        style={({ pressed }) => [
          styles.googleBtn,
          (busy || pressed) && { opacity: 0.85 },
        ]}
        disabled={busy}
        onPress={() => void handlePress()}
      >
        {busy ? (
          <ActivityIndicator color="#0F172A" size="small" />
        ) : (
          <GoogleLogo />
        )}
        <Text style={styles.googleText}>
          {busy ? 'Connexion Google en cours...' : label}
        </Text>
      </Pressable>

      {/* Modale Choix du @pseudo unique pour nouveau compte Google */}
      <Modal
        visible={!!pendingGoogle}
        animationType="fade"
        transparent
        onRequestClose={() => setPendingGoogle(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHead}>
              <Text style={styles.modalTitle}>Choisissez votre @pseudo</Text>
              <Pressable onPress={() => setPendingGoogle(null)} hitSlop={10}>
                <Ionicons name="close" size={20} color={Colors.textPrimary} />
              </Pressable>
            </View>

            <Text style={styles.modalSub}>
              Compte Google :{' '}
              <Text style={{ color: Colors.accent, fontWeight: '700' }}>
                {pendingGoogle?.email}
              </Text>
            </Text>

            {modalErr ? (
              <View style={styles.errBox}>
                <Text style={styles.errText}>{modalErr}</Text>
              </View>
            ) : null}

            <View style={styles.pseudoHead}>
              <Text style={styles.label}>Pseudo unique (définitif)</Text>
              {pseudoStatus === 'available' && (
                <Text style={[styles.statusTxt, { color: Colors.bull }]}>Disponible</Text>
              )}
              {pseudoStatus === 'taken' && (
                <Text style={[styles.statusTxt, { color: Colors.bear }]}>Déjà pris</Text>
              )}
              {pseudoStatus === 'invalid' && (
                <Text style={[styles.statusTxt, { color: Colors.warn }]}>Invalide</Text>
              )}
            </View>

            <View style={styles.inputRow}>
              <Ionicons name="at" size={18} color={Colors.accent} />
              <TextInput
                style={styles.input}
                value={pseudo}
                onChangeText={(t) => setPseudo(t.replace(/\s+/g, ''))}
                placeholder="aziz_trader"
                placeholderTextColor={Colors.textMuted}
                autoCapitalize="none"
                autoCorrect={false}
              />
            </View>

            <Pressable
              style={[
                styles.confirmBtn,
                (busy || pseudoStatus === 'taken' || pseudoStatus === 'invalid') && {
                  opacity: 0.6,
                },
              ]}
              disabled={busy || pseudoStatus === 'taken' || pseudoStatus === 'invalid'}
              onPress={() => void handleConfirmPseudo()}
            >
              {busy ? (
                <ActivityIndicator color={Colors.surface0} />
              ) : (
                <Text style={styles.confirmText}>
                  Confirmer @{pseudo.replace(/^@/, '') || 'pseudo'}
                </Text>
              )}
            </Pressable>
          </View>
        </View>
      </Modal>
    </>
  );
};

const createStyles = (Colors: ThemePalette) => StyleSheet.create({
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginVertical: 14,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: Colors.borderSubtle,
  },
  dividerText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: Colors.textMuted,
    letterSpacing: 1,
  },
  googleBtn: {
    height: 48,
    borderRadius: Radii.md,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  googleText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.78)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: Colors.surface1,
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: Colors.accentBorder,
    padding: 18,
  },
  modalHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  modalTitle: { fontSize: 17, fontWeight: '800', color: Colors.textPrimary },
  modalSub: { fontSize: 12.5, color: Colors.textTertiary, marginTop: 6, marginBottom: 14 },
  errBox: {
    backgroundColor: Colors.bearSoft,
    borderWidth: 1,
    borderColor: Colors.bearBorder,
    borderRadius: Radii.sm,
    padding: 9,
    marginBottom: 10,
  },
  errText: { color: Colors.bear, fontSize: 12 },
  pseudoHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.textSecondary,
    textTransform: 'uppercase',
  },
  statusTxt: { fontSize: 11, fontWeight: '800' },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.surface0,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    borderRadius: Radii.md,
    paddingHorizontal: 12,
    height: 46,
  },
  input: { flex: 1, color: Colors.textPrimary, fontSize: 14.5 },
  confirmBtn: {
    marginTop: 16,
    height: 48,
    borderRadius: Radii.md,
    backgroundColor: Colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmText: { fontSize: 14.5, fontWeight: '800', color: Colors.surface0 },
});
