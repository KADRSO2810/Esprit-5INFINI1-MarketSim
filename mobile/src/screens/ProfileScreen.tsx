import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { extractApiError } from '../api/client';
import { changePassword, getMyEmails } from '../api/endpoints';
import { submitReclamation } from '../api/extendedEndpoints';
import { GlassCard } from '../components/GlassCard';
import { SubScreenHeader } from '../components/SubScreenHeader';
import { API_BASE_URL, GITHUB_REPO, WEB_APP_URL } from '../config/env';
import { useAuth } from '../context/AuthContext';
import { useMarket } from '../context/MarketContext';
import { useMobileFeatures } from '../context/MobileFeaturesContext';
import { useTheme } from '../context/ThemeContext';
import {
  type AppUpdateInfo,
  checkForAppUpdate,
  getDownloadPageUrl,
  getInstalledAppVersion,
} from '../services/appUpdateChecker';
import { hapticError, hapticSuccess, hapticTap } from '../services/haptics';
import { sendTradeNotification } from '../services/notifications';
import { Gradients, Radii, type ThemePalette } from '../theme/tokens';
import type { MailOutboxItem } from '../types/models';
import { formatDisplaySymbol, formatPrice, formatShortDateTime } from '../utils/format';

export const ProfileScreen: React.FC = () => {
  const navigation = useNavigation();
  const {
    user,
    biometricEnabled,
    biometricCapability,
    hapticsEnabled,
    toggleBiometrics,
    toggleHaptics,
    signOut,
  } = useAuth();
  const { priceAlerts, removePriceAlert } = useMarket();
  const { colors, isDark, toggleTheme } = useTheme();
  const Colors = colors;
  const styles = useMemo(() => createStyles(Colors), [Colors]);
  const {
    shakePrivacyEnabled,
    biometricTradeGuard,
    setShakePrivacyEnabled,
    setBiometricTradeGuard,
  } = useMobileFeatures();

  const [recentMails, setRecentMails] = useState<MailOutboxItem[]>([]);
  const [pwdModalOpen, setPwdModalOpen] = useState(false);
  const [curPwd, setCurPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confPwd, setConfPwd] = useState('');
  const [savingPwd, setSavingPwd] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [submittingDelete, setSubmittingDelete] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateStatus, setUpdateStatus] = useState<AppUpdateInfo | null>(null);
  const installedVersion = useMemo(() => getInstalledAppVersion(), []);

  useFocusEffect(
    useCallback(() => {
      void getMyEmails()
        .then((res) => setRecentMails(res.emails.slice(0, 4)))
        .catch(() => {});
    }, [])
  );

  const handleToggleBio = async (val: boolean) => {
    const ok = await toggleBiometrics(val);
    if (!ok && val) {
      Alert.alert(
        'Biométrie indisponible',
        'Vérifiez qu’une empreinte digitale ou reconnaissance faciale est configurée dans les réglages Android.'
      );
    }
  };

  const handleTestPush = async () => {
    await hapticSuccess();
    await sendTradeNotification(
      'MarketSim Quant · Notifications actives',
      'Vos alertes de prix et déclenchements SL/TP apparaîtront ici en temps réel.'
    );
  };

  const handleChangePassword = async () => {
    if (!curPwd || newPwd.length < 8 || newPwd !== confPwd) {
      await hapticError();
      Alert.alert('Validation', 'Vérifiez le mot de passe actuel et la confirmation (min. 8 car.).');
      return;
    }
    setSavingPwd(true);
    try {
      const res = await changePassword({
        currentPassword: curPwd,
        newPassword: newPwd,
        confirmPassword: confPwd,
      });
      await hapticSuccess();
      setPwdModalOpen(false);
      setCurPwd('');
      setNewPwd('');
      setConfPwd('');
      Alert.alert('Mot de passe mis à jour', res.message);
    } catch (err) {
      await hapticError();
      Alert.alert('Erreur', extractApiError(err));
    } finally {
      setSavingPwd(false);
    }
  };

  const handleCheckUpdate = async () => {
    await hapticTap();
    setCheckingUpdate(true);
    try {
      const res = await checkForAppUpdate({ force: true });
      setUpdateStatus(res);
      if (res.updateAvailable) {
        await hapticSuccess();
        Alert.alert(
          `Nouvelle version ${res.tagName}`,
          `Vous utilisez v${res.currentVersion}. Aucun téléchargement automatique n’est effectué : souhaitez-vous ouvrir la page officielle de téléchargement ?`,
          [
            { text: 'Plus tard', style: 'cancel' },
            {
              text: 'Ouvrir /telecharger',
              onPress: () => void Linking.openURL(res.downloadPageUrl),
            },
          ]
        );
      } else if (res.status === 'up_to_date' || res.status === 'no_release') {
        Alert.alert(
          'Application à jour',
          `MarketSim Quant v${res.currentVersion} est la dernière version disponible.`
        );
      } else {
        Alert.alert(
          'Vérification indisponible',
          'Impossible de joindre GitHub Releases pour le moment. Réessayez plus tard.'
        );
      }
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleRequestAccountDeletion = async () => {
    if (deleteConfirmText.trim().toUpperCase() !== 'SUPPRIMER') {
      await hapticError();
      Alert.alert('Confirmation requise', 'Tapez exactement SUPPRIMER pour confirmer votre demande.');
      return;
    }
    setSubmittingDelete(true);
    try {
      await submitReclamation({
        category: 'AUTRE',
        priority: 'HIGH',
        subject: 'Demande de suppression définitive de compte (Mobile)',
        description: `Demande initiée depuis l'application mobile MarketSim Quant v${installedVersion} par @${user?.pseudo || 'utilisateur'} (${user?.email || 'email non renseigné'}). Suppression demandée : compte, portefeuilles virtuels, positions, trades et messages associés.`,
      });
      await AsyncStorage.clear().catch(() => {});
      await hapticSuccess();
      setDeleteModalOpen(false);
      setDeleteConfirmText('');
      Alert.alert(
        'Demande enregistrée',
        'Votre demande de suppression définitive a été transmise (traitement ≤ 30 jours). Vos données locales et votre session vont maintenant être effacées de cet appareil.',
        [
          {
            text: 'OK',
            onPress: () => void signOut(null),
          },
        ]
      );
    } catch (err) {
      await hapticError();
      Alert.alert(
        'Envoi impossible',
        `${extractApiError(err)}\n\nVous pouvez aussi effectuer la demande depuis la page publique Support.`,
        [
          { text: 'Fermer', style: 'cancel' },
          {
            text: 'Ouvrir /support',
            onPress: () => void Linking.openURL(`${WEB_APP_URL}/support#suppression-compte`),
          },
        ]
      );
    } finally {
      setSubmittingDelete(false);
    }
  };

  const handleLogout = () => {
    Alert.alert('Déconnexion', 'Voulez-vous fermer votre session MarketSim sur cet appareil ?', [
      { text: 'Annuler', style: 'cancel' },
      {
        text: 'Se déconnecter',
        style: 'destructive',
        onPress: () => void signOut(null),
      },
    ]);
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.surface0 }]}>
      <SafeAreaView style={styles.flex} edges={['top']}>
        {navigation.canGoBack() ? (
          <SubScreenHeader
            title="Profil & Réglages Mobile"
            subtitle="Thème Clair/Sombre, Biométrie, Push & Mails"
            onBack={() => navigation.goBack()}
          />
        ) : null}
        <ScrollView contentContainerStyle={styles.scroll}>
          {!navigation.canGoBack() ? (
            <Text style={[styles.screenTitle, { color: colors.textPrimary }]}>Profil & Mobile</Text>
          ) : null}

          {/* Carte Identité Trader */}
          <GlassCard accentBar elevated padding={16}>
            <View style={styles.profileRow}>
              <LinearGradient colors={[...Gradients.energy]} style={styles.avatar}>
                <Text style={styles.avatarLetter}>
                  {(user?.pseudo || user?.email || 'T').charAt(0).toUpperCase()}
                </Text>
              </LinearGradient>
              <View style={{ flex: 1 }}>
                <View style={styles.nameRow}>
                  <Text style={[styles.pseudoText, { color: colors.textPrimary }]}>
                    @{user?.pseudo || 'trader'}
                  </Text>
                  <View style={[styles.rolePill, { backgroundColor: colors.accentSoft }]}>
                    <Text style={[styles.roleText, { color: colors.accent }]}>{user?.role || 'USER'}</Text>
                  </View>
                </View>
                <Text style={[styles.emailText, { color: colors.textSecondary }]}>{user?.email}</Text>
                <Text style={[styles.serverText, { color: colors.textMuted }]}>
                  Connecté à {API_BASE_URL.replace(/^https?:\/\//, '')}
                </Text>
              </View>
            </View>
          </GlassCard>

          {/* Fonctionnalités Mobiles Natives */}
          <GlassCard padding={15}>
            <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
              Apparence, Sécurité & Capteurs Mobiles
            </Text>

            <View style={styles.settingRow}>
              <View style={styles.settingLeft}>
                <Ionicons
                  name={isDark ? 'moon' : 'sunny'}
                  size={20}
                  color={isDark ? colors.accent2 : colors.warn}
                />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.settingTitle, { color: colors.textPrimary }]}>
                    Mode Clair (Alpine Daylight)
                  </Text>
                  <Text style={[styles.settingSub, { color: colors.textTertiary }]}>
                    {isDark ? 'Actuellement en Mode Sombre Quantum' : 'Actuellement en Mode Clair lumineux'}
                  </Text>
                </View>
              </View>
              <Switch
                value={!isDark}
                onValueChange={toggleTheme}
                trackColor={{ false: colors.surface3, true: colors.warn }}
                thumbColor={!isDark ? '#FFFFFF' : colors.textTertiary}
              />
            </View>

            <View style={[styles.divider, { backgroundColor: colors.borderSubtle }]} />

            <View style={styles.settingRow}>
              <View style={styles.settingLeft}>
                <Ionicons name="finger-print" size={20} color={Colors.accent} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.settingTitle}>Verrouillage Biométrique</Text>
                  <Text style={styles.settingSub}>{biometricCapability.label}</Text>
                </View>
              </View>
              <Switch
                value={biometricEnabled}
                onValueChange={(v) => void handleToggleBio(v)}
                disabled={!biometricCapability.available}
                trackColor={{ false: Colors.surface3, true: Colors.accentDark }}
                thumbColor={biometricEnabled ? '#FFFFFF' : Colors.textTertiary}
              />
            </View>

            <View style={styles.divider} />

            <View style={styles.settingRow}>
              <View style={styles.settingLeft}>
                <Ionicons name="pulse" size={20} color={Colors.accent2} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.settingTitle}>Retour Haptique (Vibrations)</Text>
                  <Text style={styles.settingSub}>
                    Feedback tactile aux ordres, alertes et scrub graphique
                  </Text>
                </View>
              </View>
              <Switch
                value={hapticsEnabled}
                onValueChange={(v) => void toggleHaptics(v)}
                trackColor={{ false: Colors.surface3, true: Colors.accent2 }}
                thumbColor={hapticsEnabled ? '#FFFFFF' : Colors.textTertiary}
              />
            </View>

            <View style={styles.divider} />

            <View style={styles.settingRow}>
              <View style={styles.settingLeft}>
                <Ionicons name="phone-portrait-outline" size={20} color={Colors.warn} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.settingTitle}>Secouer = Mode Discrétion</Text>
                  <Text style={styles.settingSub}>
                    Secouez le téléphone pour masquer/afficher vos soldes en public
                  </Text>
                </View>
              </View>
              <Switch
                value={shakePrivacyEnabled}
                onValueChange={(v) => void setShakePrivacyEnabled(v)}
                trackColor={{ false: Colors.surface3, true: Colors.warn }}
                thumbColor={shakePrivacyEnabled ? '#FFFFFF' : Colors.textTertiary}
              />
            </View>

            <View style={styles.divider} />

            <View style={styles.settingRow}>
              <View style={styles.settingLeft}>
                <Ionicons name="shield-checkmark-outline" size={20} color={Colors.bull} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.settingTitle}>Empreinte pour gros ordres (≥ $5k)</Text>
                  <Text style={styles.settingSub}>
                    Validation biométrique obligatoire avant exécution
                  </Text>
                </View>
              </View>
              <Switch
                value={biometricTradeGuard}
                disabled={!biometricCapability.available}
                onValueChange={(v) => void setBiometricTradeGuard(v)}
                trackColor={{ false: Colors.surface3, true: Colors.bull }}
                thumbColor={biometricTradeGuard ? '#FFFFFF' : Colors.textTertiary}
              />
            </View>

            <View style={styles.divider} />

            <Pressable
              style={styles.actionRow}
              onPress={() => {
                void hapticTap();
                setPwdModalOpen(true);
              }}
            >
              <Ionicons name="key-outline" size={19} color={Colors.textSecondary} />
              <Text style={styles.actionText}>Changer mon mot de passe</Text>
              <Ionicons name="chevron-forward" size={17} color={Colors.textMuted} />
            </Pressable>

            <View style={styles.divider} />

            <Pressable
              style={styles.actionRow}
              onPress={() => {
                void hapticTap();
                void Linking.openURL(WEB_APP_URL);
              }}
            >
              <Ionicons name="globe-outline" size={19} color={Colors.accent} />
              <Text style={styles.actionText}>Ouvrir le terminal Web complet</Text>
              <Ionicons name="open-outline" size={16} color={Colors.textMuted} />
            </Pressable>

            <View style={styles.divider} />

            <Pressable
              style={styles.actionRow}
              disabled={checkingUpdate}
              onPress={() => void handleCheckUpdate()}
            >
              <Ionicons name="cloud-download-outline" size={19} color={Colors.bull} />
              <View style={{ flex: 1 }}>
                <Text style={styles.actionText}>
                  Vérifier les mises à jour (v{installedVersion})
                </Text>
                {updateStatus ? (
                  <Text style={styles.settingSub}>
                    {updateStatus.updateAvailable
                      ? `Version ${updateStatus.tagName} disponible sur /telecharger`
                      : updateStatus.status === 'offline'
                        ? 'Vérification impossible (réseau/GitHub)'
                        : 'Vous utilisez la dernière version'}
                  </Text>
                ) : null}
              </View>
              {checkingUpdate ? (
                <ActivityIndicator size="small" color={Colors.accent} />
              ) : (
                <Ionicons name="refresh-outline" size={16} color={Colors.textMuted} />
              )}
            </Pressable>

            <View style={styles.divider} />

            <Pressable
              style={styles.actionRow}
              onPress={() => {
                void hapticTap();
                void Linking.openURL(getDownloadPageUrl());
              }}
            >
              <Ionicons name="download-outline" size={19} color={Colors.textSecondary} />
              <Text style={styles.actionText}>Page officielle APK &amp; notes de version</Text>
              <Ionicons name="open-outline" size={16} color={Colors.textMuted} />
            </Pressable>

            <View style={styles.divider} />

            <Pressable
              style={styles.actionRow}
              onPress={() => {
                void hapticTap();
                void Linking.openURL(`https://github.com/${GITHUB_REPO}/issues/new`);
              }}
            >
              <Ionicons name="bug-outline" size={19} color={Colors.warn} />
              <Text style={styles.actionText}>Signaler un bug (GitHub Issues)</Text>
              <Ionicons name="open-outline" size={16} color={Colors.textMuted} />
            </Pressable>
          </GlassCard>

          {/* Alertes de Prix Push Natives */}
          <GlassCard padding={15}>
            <View style={styles.sectionHead}>
              <Text style={styles.sectionTitle}>
                Mes Alertes Push ({priceAlerts.filter((a) => a.active).length} actives)
              </Text>
              <Pressable style={styles.testNotifBtn} onPress={() => void handleTestPush()}>
                <Ionicons name="notifications-outline" size={14} color={Colors.accent} />
                <Text style={styles.testNotifText}>Tester</Text>
              </Pressable>
            </View>

            {priceAlerts.length === 0 ? (
              <Text style={styles.emptyHint}>
                Aucune alerte créée. Touchez l’icône cloche dans l’onglet Trader pour surveiller un prix !
              </Text>
            ) : (
              priceAlerts.map((al) => (
                <View key={al.id} style={styles.alertRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.alertSym}>
                      {formatDisplaySymbol(al.symbol)} {al.direction === 'ABOVE' ? '≥' : '≤'}{' '}
                      {formatPrice(al.targetPrice)}
                    </Text>
                    <Text style={styles.alertStatus}>
                      {al.active
                        ? 'En veille temps réel'
                        : `Déclenchée le ${formatShortDateTime(al.triggeredAt)}`}
                    </Text>
                  </View>
                  <Pressable onPress={() => void removePriceAlert(al.id)} hitSlop={10}>
                    <Ionicons name="trash-outline" size={18} color={Colors.bear} />
                  </Pressable>
                </View>
              ))
            )}
          </GlassCard>

          {/* Derniers emails MarketSim */}
          {recentMails.length > 0 ? (
            <GlassCard padding={15}>
              <Text style={styles.sectionTitle}>Derniers Emails MarketSim</Text>
              {recentMails.map((m) => (
                <View key={m.id} style={styles.mailRow}>
                  <Text style={styles.mailSubject} numberOfLines={1}>
                    {m.subject}
                  </Text>
                  <Text style={styles.mailMeta}>
                    {m.deliveryStatus} · {formatShortDateTime(m.createdAt)}
                  </Text>
                </View>
              ))}
            </GlassCard>
          ) : null}

          {/* Confidentialité, Support & Suppression de compte */}
          <GlassCard padding={15}>
            <Text style={styles.sectionTitle}>Confidentialité, Support &amp; Mentions</Text>

            <Pressable
              style={styles.actionRow}
              onPress={() => {
                void hapticTap();
                void Linking.openURL(`${WEB_APP_URL}/privacy`);
              }}
            >
              <Ionicons name="shield-checkmark-outline" size={19} color={Colors.accent} />
              <Text style={styles.actionText}>Politique de confidentialité</Text>
              <Ionicons name="open-outline" size={16} color={Colors.textMuted} />
            </Pressable>

            <View style={styles.divider} />

            <Pressable
              style={styles.actionRow}
              onPress={() => {
                void hapticTap();
                void Linking.openURL(`${WEB_APP_URL}/support#suppression-compte`);
              }}
            >
              <Ionicons name="help-buoy-outline" size={19} color={Colors.textSecondary} />
              <Text style={styles.actionText}>Aide &amp; procédure de suppression en ligne</Text>
              <Ionicons name="open-outline" size={16} color={Colors.textMuted} />
            </Pressable>

            <View style={styles.divider} />

            <Pressable
              style={styles.actionRow}
              onPress={() => {
                void hapticTap();
                setDeleteConfirmText('');
                setDeleteModalOpen(true);
              }}
            >
              <Ionicons name="trash-outline" size={19} color={Colors.bear} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.actionText, { color: Colors.bear }]}>Supprimer mon compte</Text>
                <Text style={styles.settingSub}>
                  Effacement des données locales + demande de suppression définitive
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={17} color={Colors.bear} />
            </Pressable>

            <Text style={styles.disclaimerText}>
              Simulation financière pédagogique à capital virtuel (0 € réel). Les analyses, graphiques et signaux ne constituent pas un conseil en investissement.
            </Text>
          </GlassCard>

          {/* Déconnexion */}
          <Pressable style={styles.logoutBtn} onPress={handleLogout}>
            <Ionicons name="log-out-outline" size={19} color={Colors.bear} />
            <Text style={styles.logoutText}>Se déconnecter</Text>
          </Pressable>
        </ScrollView>

        {/* Modale Suppression de Compte */}
        <Modal
          visible={deleteModalOpen}
          animationType="fade"
          transparent
          onRequestClose={() => setDeleteModalOpen(false)}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.modalCard}>
              <Text style={[styles.modalTitle, { color: Colors.bear }]}>Supprimer mon compte</Text>
              <Text style={styles.deleteBody}>
                Cette action enregistre une demande prioritaire de suppression définitive de votre compte (@{user?.pseudo || 'utilisateur'}), portefeuille simulé, trades et messages (traitement ≤ 30 jours), puis efface immédiatement les données locales et ferme votre session.
              </Text>
              <Text style={styles.deleteHint}>
                Pour confirmer, tapez SUPPRIMER ci-dessous :
              </Text>
              <TextInput
                style={styles.modalInput}
                value={deleteConfirmText}
                onChangeText={setDeleteConfirmText}
                placeholder="SUPPRIMER"
                placeholderTextColor={Colors.textMuted}
                autoCapitalize="characters"
              />
              <View style={styles.modalBtns}>
                <Pressable
                  style={styles.modalCancel}
                  onPress={() => setDeleteModalOpen(false)}
                >
                  <Text style={styles.modalCancelText}>Annuler</Text>
                </Pressable>
                <Pressable
                  style={[styles.modalSave, { backgroundColor: Colors.bear }]}
                  disabled={submittingDelete}
                  onPress={() => void handleRequestAccountDeletion()}
                >
                  {submittingDelete ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={[styles.modalSaveText, { color: '#FFFFFF' }]}>Confirmer</Text>
                  )}
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>

        {/* Modale Changement Mot de Passe */}
        <Modal
          visible={pwdModalOpen}
          animationType="fade"
          transparent
          onRequestClose={() => setPwdModalOpen(false)}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>Modifier mon mot de passe</Text>
              <TextInput
                style={styles.modalInput}
                value={curPwd}
                onChangeText={setCurPwd}
                placeholder="Mot de passe actuel"
                placeholderTextColor={Colors.textMuted}
                secureTextEntry
              />
              <TextInput
                style={styles.modalInput}
                value={newPwd}
                onChangeText={setNewPwd}
                placeholder="Nouveau mot de passe (min. 8 car.)"
                placeholderTextColor={Colors.textMuted}
                secureTextEntry
              />
              <TextInput
                style={styles.modalInput}
                value={confPwd}
                onChangeText={setConfPwd}
                placeholder="Confirmer le nouveau mot de passe"
                placeholderTextColor={Colors.textMuted}
                secureTextEntry
              />
              <View style={styles.modalBtns}>
                <Pressable
                  style={styles.modalCancel}
                  onPress={() => setPwdModalOpen(false)}
                >
                  <Text style={styles.modalCancelText}>Annuler</Text>
                </Pressable>
                <Pressable
                  style={styles.modalSave}
                  disabled={savingPwd}
                  onPress={() => void handleChangePassword()}
                >
                  {savingPwd ? (
                    <ActivityIndicator color={Colors.surface0} />
                  ) : (
                    <Text style={styles.modalSaveText}>Valider</Text>
                  )}
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>
      </SafeAreaView>
    </View>
  );
};

const createStyles = (Colors: ThemePalette) => StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  scroll: { padding: 14, paddingBottom: 32, gap: 12 },
  screenTitle: { fontSize: 22, fontWeight: '900', color: Colors.textPrimary },
  profileRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatar: {
    width: 54,
    height: 54,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarLetter: { fontSize: 22, fontWeight: '900', color: Colors.surface0 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pseudoText: { fontSize: 17, fontWeight: '900', color: Colors.textPrimary },
  rolePill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 5,
    backgroundColor: Colors.accentSoft,
  },
  roleText: { fontSize: 9.5, fontWeight: '800', color: Colors.accent },
  emailText: { fontSize: 12.5, color: Colors.textSecondary, marginTop: 2 },
  serverText: { fontSize: 10.5, color: Colors.textMuted, marginTop: 3 },
  sectionHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: Colors.textPrimary,
    marginBottom: 10,
  },
  settingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 6,
  },
  settingLeft: { flexDirection: 'row', alignItems: 'center', gap: 11, flex: 1 },
  settingTitle: { fontSize: 13.5, fontWeight: '700', color: Colors.textPrimary },
  settingSub: { fontSize: 11.5, color: Colors.textTertiary, marginTop: 1 },
  divider: { height: 1, backgroundColor: Colors.borderSubtle, marginVertical: 10 },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingVertical: 6,
  },
  actionText: { flex: 1, fontSize: 13.5, fontWeight: '600', color: Colors.textPrimary },
  testNotifBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radii.pill,
    backgroundColor: Colors.accentSoft,
    borderWidth: 1,
    borderColor: Colors.accentBorder,
    marginBottom: 8,
  },
  testNotifText: { fontSize: 11, fontWeight: '800', color: Colors.accent },
  emptyHint: { fontSize: 12, color: Colors.textMuted, lineHeight: 17 },
  alertRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 9,
    borderTopWidth: 1,
    borderTopColor: Colors.borderSubtle,
  },
  alertSym: { fontSize: 13.5, fontWeight: '800', color: Colors.textPrimary },
  alertStatus: { fontSize: 11, color: Colors.textTertiary, marginTop: 2 },
  mailRow: {
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: Colors.borderSubtle,
  },
  mailSubject: { fontSize: 12.5, fontWeight: '700', color: Colors.textPrimary },
  mailMeta: { fontSize: 10.5, color: Colors.textMuted, marginTop: 2 },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.bearSoft,
    borderWidth: 1,
    borderColor: Colors.bearBorder,
    borderRadius: Radii.md,
    paddingVertical: 14,
    marginTop: 4,
  },
  logoutText: { fontSize: 14, fontWeight: '800', color: Colors.bear },
  disclaimerText: {
    fontSize: 10.5,
    color: Colors.textMuted,
    lineHeight: 15,
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: Colors.borderSubtle,
  },
  deleteBody: {
    fontSize: 12,
    color: Colors.textSecondary,
    lineHeight: 17,
  },
  deleteHint: {
    fontSize: 11.5,
    fontWeight: '700',
    color: Colors.textPrimary,
    marginTop: 4,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: Colors.surface1,
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: Colors.accentBorder,
    padding: 18,
    gap: 10,
  },
  modalTitle: { fontSize: 16, fontWeight: '800', color: Colors.textPrimary, marginBottom: 4 },
  modalInput: {
    backgroundColor: Colors.surface0,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    borderRadius: Radii.md,
    height: 46,
    paddingHorizontal: 12,
    color: Colors.textPrimary,
    fontSize: 14,
  },
  modalBtns: { flexDirection: 'row', gap: 10, marginTop: 8 },
  modalCancel: {
    flex: 1,
    height: 46,
    borderRadius: Radii.md,
    backgroundColor: Colors.surface3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelText: { fontSize: 13.5, fontWeight: '700', color: Colors.textSecondary },
  modalSave: {
    flex: 1,
    height: 46,
    borderRadius: Radii.md,
    backgroundColor: Colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSaveText: { fontSize: 13.5, fontWeight: '800', color: Colors.surface0 },
});
