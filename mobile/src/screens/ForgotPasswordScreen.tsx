import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { extractApiError } from '../api/client';
import {
  forgotPassword,
  GoogleResetVerifyResponse,
  resetPassword,
  resetPasswordWithToken,
} from '../api/endpoints';
import { GlassCard } from '../components/GlassCard';
import { GoogleMobileButton } from '../components/GoogleMobileButton';
import { ServerStatusBanner } from '../components/ServerStatusBanner';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import type { AuthStackParamList } from '../navigation/types';
import { hapticError, hapticSuccess, hapticTap } from '../services/haptics';
import { Gradients, Radii, type ThemePalette } from '../theme/tokens';

type Props = NativeStackScreenProps<AuthStackParamList, 'ForgotPassword'>;

export const ForgotPasswordScreen: React.FC<Props> = ({ navigation }) => {
  const { serverWaking } = useAuth();
  const { colors: Colors } = useTheme();
  const styles = useMemo(() => createStyles(Colors), [Colors]);
  const [step, setStep] = useState<'request' | 'verify-code' | 'verify-google'>('request');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [googleResetToken, setGoogleResetToken] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [info, setInfo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleRequestCode = async () => {
    setError(null);
    setInfo(null);
    if (!email.trim()) {
      setError('Veuillez saisir votre adresse email.');
      await hapticError();
      return;
    }
    setLoading(true);
    try {
      const res = await forgotPassword(email.trim());
      setInfo(res.message);
      setStep('verify-code');
      await hapticSuccess();
    } catch (err) {
      setError(extractApiError(err, 'Erreur lors de l’envoi du code de réinitialisation.'));
      await hapticError();
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleVerified = (res: GoogleResetVerifyResponse) => {
    setError(null);
    setEmail(res.email);
    setGoogleResetToken(res.resetToken);
    setInfo(`Identité Google vérifiée (${res.email}). Choisissez votre nouveau mot de passe.`);
    setStep('verify-google');
  };

  const handleReset = async () => {
    setError(null);
    if (newPassword.length < 8 || newPassword !== confirmPassword) {
      setError('Saisissez deux mots de passe identiques d’au moins 8 caractères.');
      await hapticError();
      return;
    }
    if (step === 'verify-code' && !code.trim()) {
      setError('Veuillez saisir le code à 6 chiffres reçu par email.');
      await hapticError();
      return;
    }

    setLoading(true);
    try {
      const res =
        step === 'verify-google' && googleResetToken
          ? await resetPasswordWithToken({
              token: googleResetToken,
              newPassword,
              confirmPassword,
            })
          : await resetPassword({
              email: email.trim().toLowerCase(),
              code: code.trim(),
              newPassword,
              confirmPassword,
            });
      await hapticSuccess();
      setInfo(res.message);
      setTimeout(() => navigation.navigate('Login'), 1200);
    } catch (err) {
      setError(extractApiError(err, 'Code ou jeton invalide ou expiré.'));
      await hapticError();
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.root}>
      <SafeAreaView style={styles.flex}>
        <ServerStatusBanner serverWaking={serverWaking} />
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
            <Pressable
              style={styles.backBtn}
              onPress={() => {
                void hapticTap();
                navigation.goBack();
              }}
            >
              <Ionicons name="arrow-back" size={20} color={Colors.textPrimary} />
              <Text style={styles.backText}>Retour connexion</Text>
            </Pressable>

            <GlassCard accentBar elevated padding={18}>
              <Text style={styles.title}>Réinitialiser le mot de passe</Text>
              <Text style={styles.subtitle}>
                {step === 'request'
                  ? 'Recevez un code à 6 chiffres par Gmail ou vérifiez directement votre compte Google.'
                  : 'Définissez maintenant votre nouveau mot de passe sécurisé.'}
              </Text>

              {info ? (
                <View style={styles.infoBox}>
                  <Ionicons name="checkmark-circle" size={16} color={Colors.bull} />
                  <Text style={styles.infoText}>{info}</Text>
                </View>
              ) : null}

              {error ? (
                <View style={styles.errorBox}>
                  <Ionicons name="alert-circle" size={16} color={Colors.bear} />
                  <Text style={styles.errorText}>{error}</Text>
                </View>
              ) : null}

              <Text style={styles.label}>Adresse email</Text>
              <View style={styles.inputRow}>
                <Ionicons name="mail-outline" size={18} color={Colors.textMuted} />
                <TextInput
                  style={styles.input}
                  value={email}
                  onChangeText={setEmail}
                  editable={step === 'request'}
                  placeholder="trader@gmail.com"
                  placeholderTextColor={Colors.textMuted}
                  autoCapitalize="none"
                  keyboardType="email-address"
                />
              </View>

              {step === 'verify-code' ? (
                <>
                  <Text style={[styles.label, { marginTop: 12 }]}>Code à 6 chiffres</Text>
                  <View style={styles.inputRow}>
                    <Ionicons name="key-outline" size={18} color={Colors.accent} />
                    <TextInput
                      style={[styles.input, { letterSpacing: 4, fontWeight: '800' }]}
                      value={code}
                      onChangeText={(t) => setCode(t.replace(/[^0-9]/g, '').slice(0, 6))}
                      placeholder="123456"
                      placeholderTextColor={Colors.textMuted}
                      keyboardType="number-pad"
                      maxLength={6}
                    />
                  </View>
                </>
              ) : null}

              {step !== 'request' ? (
                <>
                  <Text style={[styles.label, { marginTop: 12 }]}>Nouveau mot de passe</Text>
                  <View style={styles.inputRow}>
                    <Ionicons name="lock-closed-outline" size={18} color={Colors.textMuted} />
                    <TextInput
                      style={styles.input}
                      value={newPassword}
                      onChangeText={setNewPassword}
                      placeholder="Minimum 8 caractères"
                      placeholderTextColor={Colors.textMuted}
                      secureTextEntry
                    />
                  </View>

                  <Text style={[styles.label, { marginTop: 12 }]}>Confirmer</Text>
                  <View style={styles.inputRow}>
                    <Ionicons name="shield-checkmark-outline" size={18} color={Colors.textMuted} />
                    <TextInput
                      style={styles.input}
                      value={confirmPassword}
                      onChangeText={setConfirmPassword}
                      placeholder="Répétez le mot de passe"
                      placeholderTextColor={Colors.textMuted}
                      secureTextEntry
                    />
                  </View>
                </>
              ) : null}

              <Pressable
                style={[styles.primaryBtn, loading && { opacity: 0.7 }]}
                disabled={loading}
                onPress={() => void (step === 'request' ? handleRequestCode() : handleReset())}
              >
                <LinearGradient colors={[...Gradients.cyanAction]} style={styles.primaryGrad}>
                  {loading ? (
                    <ActivityIndicator color={Colors.surface0} />
                  ) : (
                    <Text style={styles.primaryText}>
                      {step === 'request' ? 'Envoyer le code Gmail' : 'Valider le nouveau mot de passe'}
                    </Text>
                  )}
                </LinearGradient>
              </Pressable>

              {step === 'request' ? (
                <GoogleMobileButton
                  mode="reset"
                  onResetVerified={handleGoogleVerified}
                  onError={(msg) => setError(msg)}
                />
              ) : null}
            </GlassCard>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
};

const createStyles = (Colors: ThemePalette) => StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.surface0 },
  flex: { flex: 1 },
  scroll: { flexGrow: 1, padding: 18, gap: 14 },
  backBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 },
  backText: { color: Colors.textSecondary, fontSize: 14, fontWeight: '600' },
  title: { fontSize: 20, fontWeight: '800', color: Colors.textPrimary },
  subtitle: { fontSize: 12.5, color: Colors.textTertiary, marginTop: 4, marginBottom: 14 },
  infoBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.bullSoft,
    borderWidth: 1,
    borderColor: Colors.bullBorder,
    borderRadius: Radii.sm,
    padding: 10,
    marginBottom: 12,
  },
  infoText: { flex: 1, color: '#86EFAC', fontSize: 12, lineHeight: 16 },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.bearSoft,
    borderWidth: 1,
    borderColor: Colors.bearBorder,
    borderRadius: Radii.sm,
    padding: 10,
    marginBottom: 12,
  },
  errorText: { flex: 1, color: Colors.bear, fontSize: 12 },
  label: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 6,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Colors.surface0,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    borderRadius: Radii.md,
    paddingHorizontal: 12,
    height: 46,
  },
  input: { flex: 1, color: Colors.textPrimary, fontSize: 14.5 },
  primaryBtn: { marginTop: 18, borderRadius: Radii.md, overflow: 'hidden' },
  primaryGrad: { height: 48, alignItems: 'center', justifyContent: 'center' },
  primaryText: { color: Colors.surface0, fontSize: 14.5, fontWeight: '800' },
});
