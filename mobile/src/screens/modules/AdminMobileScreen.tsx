import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { extractApiError } from '../../api/client';
import {
  adminBanUser,
  AdminCertDashboard,
  adminKickUser,
  AdminOverviewData,
  AdminReclamationItem,
  adminUnbanUser,
  AdminUserItem,
  getAdminCertifications,
  getAdminDashboard,
  getAdminReclamations,
  grantAdminCertReward,
  respondAdminReclamation,
} from '../../api/extendedEndpoints';
import { GlassCard } from '../../components/GlassCard';
import { SubScreenHeader } from '../../components/SubScreenHeader';
import { useTheme } from '../../context/ThemeContext';
import type { HubStackParamList } from '../../navigation/types';
import { hapticError, hapticImpact, hapticSuccess, hapticTap } from '../../services/haptics';
import { Radii } from '../../theme/tokens';

type Props = NativeStackScreenProps<HubStackParamList, 'AdminMobile'>;

const BAN_DURATIONS = [
  { label: 'Permanent', hours: null as number | null },
  { label: '24 h', hours: 24 },
  { label: '7 j', hours: 168 },
  { label: '30 j', hours: 720 },
];

export const AdminMobileScreen: React.FC<Props> = ({ navigation }) => {
  const { colors } = useTheme();
  const [tab, setTab] = useState<'users' | 'certs' | 'tickets'>('users');
  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [certs, setCerts] = useState<AdminCertDashboard | null>(null);
  const [tickets, setTickets] = useState<AdminReclamationItem[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [modTarget, setModTarget] = useState<{
    user: AdminUserItem;
    action: 'KICK' | 'BAN';
  } | null>(null);
  const [reason, setReason] = useState('');
  const [durationHours, setDurationHours] = useState<number | null>(null);

  const [replyTicket, setReplyTicket] = useState<AdminReclamationItem | null>(null);
  const [replyText, setReplyText] = useState('');

  const loadAdmin = useCallback(async () => {
    setLoading(true);
    try {
      const [dash, certData, recData] = await Promise.all([
        getAdminDashboard(),
        getAdminCertifications().catch(() => null),
        getAdminReclamations().catch(() => []),
      ]);
      setOverview(dash.overview);
      setUsers(dash.users);
      setCerts(certData);
      setTickets(recData);
    } catch (err) {
      Alert.alert('Admin', extractApiError(err, 'Accès administrateur requis.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadAdmin();
    }, [loadAdmin])
  );

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.email.toLowerCase().includes(q) ||
        (u.pseudo || '').toLowerCase().includes(q)
    );
  }, [users, search]);

  const executeModeration = async () => {
    if (!modTarget) return;
    await hapticImpact('heavy');
    setBusy(true);
    try {
      if (modTarget.action === 'KICK') {
        await adminKickUser(modTarget.user.id, reason);
      } else {
        await adminBanUser(modTarget.user.id, reason, durationHours);
      }
      await hapticSuccess();
      setModTarget(null);
      setReason('');
      await loadAdmin();
    } catch (err) {
      await hapticError();
      Alert.alert('Action refusée', extractApiError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleUnban = async (u: AdminUserItem) => {
    try {
      await adminUnbanUser(u.id);
      await hapticSuccess();
      await loadAdmin();
    } catch (err) {
      await hapticError();
      Alert.alert('Erreur', extractApiError(err));
    }
  };

  const handleGrantReward = async (userId: number, badgeCode: string) => {
    try {
      await grantAdminCertReward(userId, badgeCode);
      await hapticSuccess();
      await loadAdmin();
      Alert.alert('Récompense accordée ✓', 'Bonus Cash/XP attribué au trader.');
    } catch (err) {
      Alert.alert('Erreur', extractApiError(err));
    }
  };

  const handleSendTicketReply = async () => {
    if (!replyTicket || !replyText.trim()) return;
    setBusy(true);
    try {
      await respondAdminReclamation(replyTicket.id, 'RESOLVED', replyText.trim());
      await hapticSuccess();
      setReplyTicket(null);
      setReplyText('');
      await loadAdmin();
    } catch (err) {
      Alert.alert('Erreur', extractApiError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.surface0 }]} edges={['top']}>
      <SubScreenHeader
        title="Console Admin Mobile"
        subtitle="Utilisateurs, Certifs & Support"
        onBack={() => navigation.goBack()}
        showPrivacyEye={false}
      />

      <View
        style={[
          styles.tabs,
          { backgroundColor: colors.surface1, borderColor: colors.borderSubtle },
        ]}
      >
        {(
          [
            { k: 'users', l: `Traders (${users.length})` },
            { k: 'certs', l: `Certifs (${certs?.pendingRewardsCount ?? 0})` },
            { k: 'tickets', l: `Tickets (${tickets.length})` },
          ] as const
        ).map((t) => (
          <Pressable
            key={t.k}
            style={[styles.tabBtn, tab === t.k && { backgroundColor: colors.accentSoft }]}
            onPress={() => {
              void hapticTap();
              setTab(t.k);
            }}
          >
            <Text style={[styles.tabTxt, { color: tab === t.k ? colors.accent : colors.textTertiary }]}>
              {t.l}
            </Text>
          </Pressable>
        ))}
      </View>

      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl refreshing={loading} onRefresh={() => void loadAdmin()} tintColor={colors.accent} />
        }
      >
        {overview ? (
          <GlassCard accentBar padding={14}>
            <View style={styles.kpiRow}>
              <View style={styles.kpiCell}>
                <Text style={[styles.kpiLbl, { color: colors.textTertiary }]}>Traders</Text>
                <Text style={[styles.kpiVal, { color: colors.textPrimary }]}>{overview.totalUsers}</Text>
              </View>
              <View style={styles.kpiCell}>
                <Text style={[styles.kpiLbl, { color: colors.textTertiary }]}>Bannis</Text>
                <Text style={[styles.kpiVal, { color: colors.bear }]}>{overview.bannedUsers ?? 0}</Text>
              </View>
              <View style={styles.kpiCell}>
                <Text style={[styles.kpiLbl, { color: colors.textTertiary }]}>Trades</Text>
                <Text style={[styles.kpiVal, { color: colors.accent }]}>{overview.totalTrades}</Text>
              </View>
            </View>
          </GlassCard>
        ) : null}

        {loading && !users.length ? (
          <ActivityIndicator color={colors.accent} style={{ marginTop: 28 }} />
        ) : tab === 'users' ? (
          <>
            <TextInput
              style={[
                styles.searchInput,
                {
                  backgroundColor: colors.surface1,
                  borderColor: colors.borderStrong,
                  color: colors.textPrimary,
                },
              ]}
              value={search}
              onChangeText={setSearch}
              placeholder="Rechercher un trader (@pseudo ou email)..."
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
            />
            {filteredUsers.map((u) => (
              <GlassCard key={u.id} padding={14}>
                <View style={styles.uHead}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.uPseudo, { color: colors.textPrimary }]}>
                      @{u.pseudo || 'trader'} · {u.role}
                    </Text>
                    <Text style={[styles.uEmail, { color: colors.textTertiary }]}>{u.email}</Text>
                  </View>
                  <View
                    style={[
                      styles.stPill,
                      { backgroundColor: u.banned ? colors.bearSoft : colors.bullSoft },
                    ]}
                  >
                    <Text style={[styles.stTxt, { color: u.banned ? colors.bear : colors.bull }]}>
                      {u.banned ? 'BANNI' : 'ACTIF'}
                    </Text>
                  </View>
                </View>

                {u.role !== 'ADMIN' ? (
                  <View style={styles.modRow}>
                    <Pressable
                      style={[
                        styles.kickBtn,
                        { backgroundColor: colors.warnSoft, borderColor: colors.warnBorder },
                      ]}
                      onPress={() => {
                        void hapticTap();
                        setReason('');
                        setModTarget({ user: u, action: 'KICK' });
                      }}
                    >
                      <Text style={{ fontSize: 12.5, fontWeight: '800', color: colors.warn }}>Kick</Text>
                    </Pressable>
                    {u.banned ? (
                      <Pressable
                        style={[
                          styles.kickBtn,
                          { backgroundColor: colors.bullSoft, borderColor: colors.bullBorder },
                        ]}
                        onPress={() => void handleUnban(u)}
                      >
                        <Text style={{ fontSize: 12.5, fontWeight: '800', color: colors.bull }}>Débannir</Text>
                      </Pressable>
                    ) : (
                      <Pressable
                        style={[
                          styles.kickBtn,
                          { backgroundColor: colors.bearSoft, borderColor: colors.bearBorder },
                        ]}
                        onPress={() => {
                          void hapticTap();
                          setReason('');
                          setDurationHours(null);
                          setModTarget({ user: u, action: 'BAN' });
                        }}
                      >
                        <Text style={{ fontSize: 12.5, fontWeight: '800', color: colors.bear }}>Bannir</Text>
                      </Pressable>
                    )}
                  </View>
                ) : null}
              </GlassCard>
            ))}
          </>
        ) : tab === 'certs' ? (
          !certs?.certifications?.length ? (
            <GlassCard padding={20}>
              <Text style={{ color: colors.textMuted, textAlign: 'center' }}>
                Aucune certification enregistrée pour le moment.
              </Text>
            </GlassCard>
          ) : (
            certs.certifications.map((c) => (
              <GlassCard key={c.badgeId} padding={14}>
                <Text style={[styles.uPseudo, { color: colors.textPrimary }]}>
                  {c.certificateTitle} ({Math.round(c.quizScorePct)}%)
                </Text>
                <Text style={[styles.uEmail, { color: colors.textTertiary }]}>
                  {c.userName} · {c.userEmail}
                </Text>
                {c.rewarded ? (
                  <Text style={{ color: colors.bull, fontSize: 12, fontWeight: '800', marginTop: 8 }}>
                    ✓ Récompense déjà accordée
                  </Text>
                ) : (
                  <Pressable
                    style={[styles.grantBtn, { backgroundColor: colors.accent }]}
                    onPress={() => void handleGrantReward(c.userId, c.badgeCode)}
                  >
                    <Text style={{ color: '#060A13', fontWeight: '800', fontSize: 12.5 }}>
                      Accorder la récompense Cash/XP
                    </Text>
                  </Pressable>
                )}
              </GlassCard>
            ))
          )
        ) : !tickets.length ? (
          <GlassCard padding={20}>
            <Text style={{ color: colors.textMuted, textAlign: 'center' }}>
              Aucun ticket de réclamation.
            </Text>
          </GlassCard>
        ) : (
          tickets.map((t) => (
            <GlassCard key={t.id} padding={14}>
              <View style={styles.uHead}>
                <Text style={[styles.uPseudo, { flex: 1, color: colors.textPrimary }]}>
                  {t.subject}
                </Text>
                <Text style={{ fontSize: 10.5, fontWeight: '900', color: colors.accent }}>
                  {t.status}
                </Text>
              </View>
              <Text style={[styles.uEmail, { color: colors.textTertiary }]}>
                @{t.userPseudo} · {t.category}
              </Text>
              <Text style={{ fontSize: 12.5, color: colors.textSecondary, marginTop: 6 }}>
                {t.description}
              </Text>
              <Pressable
                style={[styles.grantBtn, { backgroundColor: colors.accentSoft, borderColor: colors.accentBorder, borderWidth: 1 }]}
                onPress={() => {
                  setReplyTicket(t);
                  setReplyText(t.adminResponse || '');
                }}
              >
                <Text style={{ color: colors.accent, fontWeight: '800', fontSize: 12.5 }}>
                  Répondre & Résoudre
                </Text>
              </Pressable>
            </GlassCard>
          ))
        )}
      </ScrollView>

      {/* Modale Kick / Ban */}
      <Modal visible={!!modTarget} transparent animationType="fade" onRequestClose={() => setModTarget(null)}>
        <View style={styles.overlay}>
          <View style={[styles.modalCard, { backgroundColor: colors.surface1, borderColor: colors.bearBorder }]}>
            <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>
              {modTarget?.action === 'BAN' ? 'Bannir' : 'Expulser (Kick)'} @
              {modTarget?.user.pseudo || modTarget?.user.email}
            </Text>
            {modTarget?.action === 'BAN' ? (
              <View style={styles.durRow}>
                {BAN_DURATIONS.map((d) => (
                  <Pressable
                    key={d.label}
                    style={[
                      styles.durChip,
                      {
                        backgroundColor: durationHours === d.hours ? colors.bearSoft : colors.inputBg,
                        borderColor: durationHours === d.hours ? colors.bearBorder : colors.borderSubtle,
                      },
                    ]}
                    onPress={() => setDurationHours(d.hours)}
                  >
                    <Text style={{ fontSize: 11.5, fontWeight: '800', color: durationHours === d.hours ? colors.bear : colors.textTertiary }}>
                      {d.label}
                    </Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
            <TextInput
              style={[
                styles.searchInput,
                { backgroundColor: colors.inputBg, borderColor: colors.borderStrong, color: colors.textPrimary },
              ]}
              value={reason}
              onChangeText={setReason}
              placeholder="Motif (envoyé dans l’alerte & email)"
              placeholderTextColor={colors.textMuted}
            />
            <View style={styles.modRow}>
              <Pressable style={[styles.cancelBtn, { backgroundColor: colors.surface3 }]} onPress={() => setModTarget(null)}>
                <Text style={{ color: colors.textSecondary, fontWeight: '700' }}>Annuler</Text>
              </Pressable>
              <Pressable style={[styles.confirmBanBtn, { backgroundColor: colors.bear }]} disabled={busy} onPress={() => void executeModeration()}>
                <Text style={{ color: '#FFFFFF', fontWeight: '800' }}>{busy ? '...' : 'Confirmer'}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Modale Réponse Ticket Admin */}
      <Modal visible={!!replyTicket} transparent animationType="fade" onRequestClose={() => setReplyTicket(null)}>
        <View style={styles.overlay}>
          <View style={[styles.modalCard, { backgroundColor: colors.surface1, borderColor: colors.accentBorder }]}>
            <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>
              Répondre à @{replyTicket?.userPseudo}
            </Text>
            <TextInput
              style={[
                styles.searchInput,
                { height: 90, paddingTop: 10, textAlignVertical: 'top', backgroundColor: colors.inputBg, borderColor: colors.borderStrong, color: colors.textPrimary },
              ]}
              value={replyText}
              onChangeText={setReplyText}
              placeholder="Votre réponse officielle..."
              placeholderTextColor={colors.textMuted}
              multiline
            />
            <View style={styles.modRow}>
              <Pressable style={[styles.cancelBtn, { backgroundColor: colors.surface3 }]} onPress={() => setReplyTicket(null)}>
                <Text style={{ color: colors.textSecondary, fontWeight: '700' }}>Annuler</Text>
              </Pressable>
              <Pressable style={[styles.confirmBanBtn, { backgroundColor: colors.accent }]} disabled={busy} onPress={() => void handleSendTicketReply()}>
                <Text style={{ color: '#060A13', fontWeight: '800' }}>{busy ? '...' : 'Résoudre'}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  tabs: {
    flexDirection: 'row',
    margin: 14,
    marginBottom: 4,
    borderRadius: Radii.md,
    padding: 4,
    borderWidth: 1,
  },
  tabBtn: { flex: 1, paddingVertical: 8, borderRadius: Radii.sm, alignItems: 'center' },
  tabTxt: { fontSize: 11.5, fontWeight: '800' },
  scroll: { padding: 14, paddingBottom: 28, gap: 12 },
  kpiRow: { flexDirection: 'row', justifyContent: 'space-between' },
  kpiCell: { alignItems: 'center', flex: 1 },
  kpiLbl: { fontSize: 11 },
  kpiVal: { fontSize: 20, fontWeight: '900', marginTop: 2 },
  searchInput: { height: 44, borderWidth: 1, borderRadius: Radii.md, paddingHorizontal: 12, fontSize: 13.5 },
  uHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  uPseudo: { fontSize: 14, fontWeight: '800' },
  uEmail: { fontSize: 11.5, marginTop: 2 },
  stPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  stTxt: { fontSize: 10, fontWeight: '900' },
  modRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  kickBtn: {
    flex: 1,
    height: 38,
    borderRadius: Radii.sm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grantBtn: {
    marginTop: 10,
    height: 40,
    borderRadius: Radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.78)', justifyContent: 'center', padding: 20 },
  modalCard: { borderRadius: Radii.xl, borderWidth: 1, padding: 18, gap: 12 },
  modalTitle: { fontSize: 16, fontWeight: '800' },
  durRow: { flexDirection: 'row', gap: 6 },
  durChip: { flex: 1, paddingVertical: 7, borderRadius: 8, alignItems: 'center', borderWidth: 1 },
  cancelBtn: { flex: 1, height: 44, borderRadius: Radii.md, alignItems: 'center', justifyContent: 'center' },
  confirmBanBtn: { flex: 1, height: 44, borderRadius: Radii.md, alignItems: 'center', justifyContent: 'center' },
});
