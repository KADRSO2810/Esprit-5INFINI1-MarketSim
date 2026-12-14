import React, { useEffect, useMemo, useState } from 'react';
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
import { checkPseudoAvailability } from '../api/endpoints';
import { GlassCard } from '../components/GlassCard';
import { GoogleMobileButton } from '../components/GoogleMobileButton';
import { ServerStatusBanner } from '../components/ServerStatusBanner';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import type { AuthStackParamList } from '../navigation/types';
import { hapticError, hapticTap } from '../services/haptics';
import { Gradients, Radii, type ThemePalette } from '../theme/tokens';

type Props = NativeStackScreenProps<AuthStackParamList, 'Register'>;

export const RegisterScreen: React.FC<Props> = ({ navigation }) => {
  const { signUp, serverWaking } = useAuth();
  const { colors: Colors } = useTheme();
  const styles = useMemo(() => createStyles(Colors), [Colors]);
  const [email, setEmail] = useState('');
  const [pseudo, setPseudo] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [pseudoStatus, setPseudoStatus] = useState<
    'idle' | 'checking' | 'available' | 'taken' | 'invalid'
  >('idle');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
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
  }, [pseudo]);

  const handleRegister = async () => {
    setError(null);
    const cleanPseudo = pseudo.trim().replace(/^@/, '');
    if (!email.trim() || !cleanPseudo || !password) {
      setError('Veuillez remplir tous les champs obligatoires.');
      await hapticError();
      return;
    }
    if (pseudoStatus === 'taken' || pseudoStatus === 'invalid') {
      setError('Veuillez choisir un @pseudo valide et disponible.');
      await hapticError();
      return;
    }
    if (password.length < 8) {
      setError('Le mot de passe doit contenir au moins 8 caractères.');
      await hapticError();
      return;
    }
    if (password !== confirm) {
      setError('Les mots de passe ne correspondent pas.');
      await hapticError();
      return;
    }

    setSubmitting(true);
    try {
      await signUp(email.trim(), cleanPseudo, password);
    } catch (err) {
      setError(extractApiError(err, 'Impossible de créer le compte pour le moment.'));
      await hapticError();
    } finally {
      setSubmitting(false);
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
              <Text style={styles.title}>Nouveau compte Trader</Text>
              <Text style={styles.subtitle}>
                Démarrez avec $100,000 virtuels synchronisés avec la plateforme web.
              </Text>

              {error ? (
                <View style={styles.errorBox}>
                  <Ionicons name="alert-circle" size={16} color={Colors.bear} />
                  <Text style={styles.errorText}>{error}</Text>
                </View>
              ) : null}

              <Text style={styles.label}>Email</Text>
              <View style={styles.inputRow}>
                <Ionicons name="mail-outline" size={18} color={Colors.textMuted} />
                <TextInput
                  style={styles.input}
                  value={email}
                  onChangeText={setEmail}
                  placeholder="prenom.nom@gmail.com"
                  placeholderTextColor={Colors.textMuted}
                  autoCapitalize="none"
                  keyboardType="email-address"
                />
              </View>

              <View style={styles.labelRow}>
                <Text style={styles.label}>Pseudo unique (définitif)</Text>
                {pseudoStatus === 'available' && (
                  <Text style={[styles.badge, { color: Colors.bull }]}>Disponible</Text>
                )}
                {pseudoStatus === 'taken' && (
                  <Text style={[styles.badge, { color: Colors.bear }]}>Déjà pris</Text>
                )}
                {pseudoStatus === 'invalid' && (
                  <Text style={[styles.badge, { color: Colors.warn }]}>3-30 car. (sans admin)</Text>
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

              <Text style={[styles.label, { marginTop: 12 }]}>Mot de passe (min. 8 car.)</Text>
              <View style={styles.inputRow}>
                <Ionicons name="lock-closed-outline" size={18} color={Colors.textMuted} />
                <TextInput
                  style={styles.input}
                  value={password}
                  onChangeText={setPassword}
                  placeholder="••••••••"
                  placeholderTextColor={Colors.textMuted}
                  secureTextEntry
                  autoCapitalize="none"
                />
              </View>

              <Text style={[styles.label, { marginTop: 12 }]}>Confirmer le mot de passe</Text>
              <View style={styles.inputRow}>
                <Ionicons name="shield-checkmark-outline" size={18} color={Colors.textMuted} />
                <TextInput
                  style={styles.input}
                  value={confirm}
                  onChangeText={setConfirm}
                  placeholder="••••••••"
                  placeholderTextColor={Colors.textMuted}
                  secureTextEntry
                  autoCapitalize="none"
                />
              </View>

              <Pressable
                style={[styles.primaryBtn, submitting && { opacity: 0.7 }]}
                disabled={submitting}
                onPress={() => void handleRegister()}
              >
                <LinearGradient
                  colors={[...Gradients.energy]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.primaryGrad}
                >
                  {submitting ? (
                    <ActivityIndicator color={Colors.surface0} />
                  ) : (
                    <Text style={styles.primaryText}>Créer mon portefeuille $100k</Text>
                  )}
                </LinearGradient>
              </Pressable>

              <GoogleMobileButton
                mode="register"
                onError={(msg) => setError(msg)}
              />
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
  labelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 12,
    marginBottom: 6,
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 6,
  },
  badge: { fontSize: 11, fontWeight: '700' },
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
