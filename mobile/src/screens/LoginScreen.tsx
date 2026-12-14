import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Linking,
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
import { AmbientBackground } from '../components/AmbientBackground';
import { GlassCard } from '../components/GlassCard';
import { GoogleMobileButton } from '../components/GoogleMobileButton';
import { ServerStatusBanner } from '../components/ServerStatusBanner';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { WEB_APP_URL } from '../config/env';
import type { AuthStackParamList } from '../navigation/types';
import { hapticError, hapticTap } from '../services/haptics';
import { Gradients, Radii, type ThemePalette } from '../theme/tokens';

type Props = NativeStackScreenProps<AuthStackParamList, 'Login'>;

export const LoginScreen: React.FC<Props> = ({ navigation }) => {
  const { colors, isDark, toggleTheme } = useTheme();
  const Colors = colors;
  const styles = useMemo(() => createStyles(Colors), [Colors]);
  const {
    signIn,
    serverWaking,
    serverStatus,
    wakeServerNow,
    moderationNotice,
    clearModerationNotice,
  } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async () => {
    setError(null);
    clearModerationNotice();
    if (!email.trim() || !password) {
      setError('Veuillez saisir votre adresse email et votre mot de passe.');
      await hapticError();
      return;
    }

    setSubmitting(true);
    try {
      await signIn(email.trim(), password);
    } catch (err) {
      setError(extractApiError(err, 'Identifiants invalides. Vérifiez votre email et mot de passe.'));
      await hapticError();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.surface0 }]}>
      <AmbientBackground variant="auth" />
      <SafeAreaView style={styles.flex}>
        <View style={{ alignItems: 'flex-end', paddingHorizontal: 16, paddingTop: 6 }}>
          <Pressable
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              paddingHorizontal: 11,
              paddingVertical: 6,
              borderRadius: 999,
              backgroundColor: colors.surface1,
              borderWidth: 1,
              borderColor: colors.borderSubtle,
            }}
            onPress={toggleTheme}
          >
            <Ionicons
              name={isDark ? 'sunny' : 'moon'}
              size={14}
              color={isDark ? colors.warn : colors.accent2}
            />
            <Text style={{ fontSize: 11, fontWeight: '800', color: colors.textSecondary }}>
              {isDark ? 'Mode Clair' : 'Mode Sombre'}
            </Text>
          </Pressable>
        </View>
        <ServerStatusBanner serverWaking={serverWaking} />
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            contentContainerStyle={styles.scroll}
            keyboardShouldPersistTaps="handled"
          >
            {/* Brand Hero */}
            <View style={styles.hero}>
              <LinearGradient colors={[...Gradients.energy]} style={styles.logoBadge}>
                <Ionicons name="trending-up" size={28} color={Colors.surface0} />
              </LinearGradient>
              <View style={styles.brandRow}>
                <Text style={[styles.brandTitle, { color: colors.textPrimary }]}>MarketSim</Text>
                <View style={styles.quantPill}>
                  <Text style={styles.quantText}>QUANT MOBILE</Text>
                </View>
              </View>
              <Text style={[styles.brandSub, { color: colors.textTertiary }]}>
                Actions US, Crypto 24/7, Signaux IA & Alertes Push temps réel
              </Text>
            </View>

            {/* Bannière modération Kick / Ban / Session expirée */}
            {moderationNotice ? (
              <View style={styles.moderationBox}>
                <View style={styles.moderationHeader}>
                  <Ionicons
                    name={moderationNotice.type === 'ACCOUNT_BANNED' ? 'ban' : 'warning'}
                    size={18}
                    color={Colors.bear}
                  />
                  <Text style={styles.moderationTitle}>
                    {moderationNotice.type === 'ACCOUNT_BANNED'
                      ? 'Compte suspendu'
                      : moderationNotice.type === 'SESSION_KICKED'
                        ? 'Session déconnectée par un administrateur'
                        : 'Session expirée'}
                  </Text>
                </View>
                <Text style={styles.moderationMsg}>{moderationNotice.message}</Text>
                {moderationNotice.reason ? (
                  <Text style={styles.moderationReason}>Motif : {moderationNotice.reason}</Text>
                ) : null}
              </View>
            ) : null}

            {/* Carte de connexion */}
            <GlassCard accentBar elevated padding={18}>
              <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>Connexion Trader</Text>

              {error ? (
                <View style={styles.errorBox}>
                  <Ionicons name="alert-circle" size={16} color={Colors.bear} />
                  <Text style={styles.errorText}>{error}</Text>
                </View>
              ) : null}

              <Text style={[styles.label, { color: colors.textSecondary }]}>Adresse email</Text>
              <View style={[styles.inputRow, { backgroundColor: colors.inputBg, borderColor: colors.borderStrong }]}>
                <Ionicons name="mail-outline" size={18} color={colors.textMuted} />
                <TextInput
                  style={[styles.input, { color: colors.textPrimary }]}
                  value={email}
                  onChangeText={setEmail}
                  placeholder="trader@gmail.com"
                  placeholderTextColor={colors.textMuted}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="email-address"
                  textContentType="emailAddress"
                  returnKeyType="next"
                />
              </View>

              <Text style={[styles.label, { marginTop: 12, color: colors.textSecondary }]}>Mot de passe</Text>
              <View style={[styles.inputRow, { backgroundColor: colors.inputBg, borderColor: colors.borderStrong }]}>
                <Ionicons name="lock-closed-outline" size={18} color={colors.textMuted} />
                <TextInput
                  style={[styles.input, { color: colors.textPrimary }]}
                  value={password}
                  onChangeText={setPassword}
                  placeholder="Votre mot de passe"
                  placeholderTextColor={colors.textMuted}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  textContentType="password"
                  returnKeyType="done"
                  onSubmitEditing={() => void handleSubmit()}
                />
                <Pressable
                  onPress={() => {
                    void hapticTap();
                    setShowPassword((v) => !v);
                  }}
                  hitSlop={10}
                >
                  <Ionicons
                    name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                    size={19}
                    color={Colors.textTertiary}
                  />
                </Pressable>
              </View>

              <Pressable
                style={styles.forgotLink}
                onPress={() => {
                  void hapticTap();
                  navigation.navigate('ForgotPassword');
                }}
              >
                <Text style={styles.forgotText}>Mot de passe oublié ?</Text>
              </Pressable>

              <Pressable
                style={[styles.primaryBtn, submitting && { opacity: 0.7 }]}
                disabled={submitting}
                onPress={() => void handleSubmit()}
              >
                <LinearGradient
                  colors={[...Gradients.cyanAction]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.primaryGrad}
                >
                  {submitting ? (
                    <ActivityIndicator color={Colors.surface0} />
                  ) : (
                    <>
                      <Text style={styles.primaryText}>Entrer dans la salle de marché</Text>
                      <Ionicons name="arrow-forward" size={18} color={Colors.surface0} />
                    </>
                  )}
                </LinearGradient>
              </Pressable>

              {/* Connexion réelle avec Google */}
              <GoogleMobileButton
                mode="login"
                onError={(msg) => setError(msg)}
              />

              <View style={styles.footerLinks}>
                <Text style={styles.footerHint}>Nouveau sur MarketSim ?</Text>
                <Pressable
                  onPress={() => {
                    void hapticTap();
                    navigation.navigate('Register');
                  }}
                >
                  <Text style={styles.linkText}>Créer un compte</Text>
                </Pressable>
              </View>
            </GlassCard>

            {/* Pastille d'état du serveur Render en direct */}
            <Pressable
              style={styles.metaFooter}
              onPress={() => {
                void hapticTap();
                void wakeServerNow();
              }}
            >
              <View style={styles.metaChip}>
                <View
                  style={[
                    styles.statusDot,
                    {
                      backgroundColor:
                        serverStatus === 'online'
                          ? Colors.bull
                          : serverStatus === 'offline'
                            ? Colors.bear
                            : Colors.warn,
                    },
                  ]}
                />
                <Text style={styles.metaText}>
                  {serverStatus === 'online'
                    ? 'Serveur MarketSim connecté · Keystore Android'
                    : serverStatus === 'offline'
                      ? 'Serveur hors ligne — Touchez pour réveiller'
                      : 'Réveil du serveur Render en cours...'}
                </Text>
              </View>
            </Pressable>

            {/* Mention pédagogique & liens légaux */}
            <View style={styles.legalBox}>
              <Text style={styles.legalText}>
                Simulateur financier pédagogique à capital virtuel (0 € réel) — aucun conseil en investissement.
              </Text>
              <View style={styles.legalLinks}>
                <Pressable onPress={() => void Linking.openURL(`${WEB_APP_URL}/privacy`)}>
                  <Text style={styles.legalLink}>Confidentialité</Text>
                </Pressable>
                <Text style={styles.legalSep}>·</Text>
                <Pressable onPress={() => void Linking.openURL(`${WEB_APP_URL}/support`)}>
                  <Text style={styles.legalLink}>Support</Text>
                </Pressable>
              </View>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
};

const createStyles = (Colors: ThemePalette) => StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.surface0 },
  flex: { flex: 1 },
  scroll: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 18,
    gap: 14,
  },
  hero: { alignItems: 'center', marginBottom: 2 },
  logoBadge: {
    width: 56,
    height: 56,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  brandTitle: {
    fontSize: 27,
    fontWeight: '900',
    color: Colors.textPrimary,
    letterSpacing: -0.6,
  },
  quantPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radii.xs,
    backgroundColor: Colors.accentSoft,
    borderWidth: 1,
    borderColor: Colors.accentBorder,
  },
  quantText: { fontSize: 10, fontWeight: '800', color: Colors.accent, letterSpacing: 0.7 },
  brandSub: {
    fontSize: 12,
    color: Colors.textTertiary,
    textAlign: 'center',
    marginTop: 5,
    maxWidth: 310,
  },
  moderationBox: {
    backgroundColor: Colors.bearSoft,
    borderWidth: 1,
    borderColor: Colors.bearBorder,
    borderRadius: Radii.md,
    padding: 12,
    gap: 4,
  },
  moderationHeader: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  moderationTitle: { fontSize: 13, fontWeight: '800', color: Colors.bear },
  moderationMsg: { fontSize: 12, color: Colors.textPrimary, lineHeight: 17 },
  moderationReason: { fontSize: 11.5, color: Colors.textSecondary, fontStyle: 'italic' },
  cardTitle: { fontSize: 18, fontWeight: '800', color: Colors.textPrimary, marginBottom: 12 },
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
  errorText: { flex: 1, color: Colors.bear, fontSize: 12, lineHeight: 16 },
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
  forgotLink: { alignSelf: 'flex-end', marginTop: 9, marginBottom: 14 },
  forgotText: { fontSize: 12.5, color: Colors.accent, fontWeight: '600' },
  primaryBtn: { borderRadius: Radii.md, overflow: 'hidden' },
  primaryGrad: {
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryText: { color: Colors.surface0, fontSize: 14.5, fontWeight: '800' },
  footerLinks: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    marginTop: 16,
  },
  footerHint: { fontSize: 13, color: Colors.textTertiary },
  linkText: { fontSize: 13, fontWeight: '700', color: Colors.accent },
  metaFooter: { alignItems: 'center', marginTop: 4 },
  metaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: Colors.surface1,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radii.pill,
  },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  metaText: { fontSize: 11, color: Colors.textSecondary, fontWeight: '600' },
  legalBox: {
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    marginTop: 2,
  },
  legalText: {
    fontSize: 10.5,
    color: Colors.textMuted,
    textAlign: 'center',
    lineHeight: 15,
  },
  legalLinks: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  legalLink: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.accent,
  },
  legalSep: {
    fontSize: 11,
    color: Colors.textMuted,
  },
});
