import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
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
  getMyReclamations,
  ReclamationTicket,
  submitReclamation,
} from '../../api/extendedEndpoints';
import { GlassCard } from '../../components/GlassCard';
import { SubScreenHeader } from '../../components/SubScreenHeader';
import { useTheme } from '../../context/ThemeContext';
import type { HubStackParamList } from '../../navigation/types';
import { hapticError, hapticSuccess } from '../../services/haptics';
import { getCachedSync } from '../../services/apiCache';
import { Radii, type ThemePalette } from '../../theme/tokens';
import { formatShortDateTime } from '../../utils/format';

type Props = NativeStackScreenProps<HubStackParamList, 'Reclamations'>;

export const ReclamationsScreen: React.FC<Props> = ({ navigation }) => {
  const { colors: Colors } = useTheme();
  const styles = useMemo(() => createStyles(Colors), [Colors]);
  const [tickets, setTickets] = useState<ReclamationTicket[]>(
    () => getCachedSync<ReclamationTicket[]>('reclamations:mine') ?? []
  );
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [loading, setLoading] = useState(
    () => !getCachedSync<ReclamationTicket[]>('reclamations:mine')
  );
  const [sending, setSending] = useState(false);

  const loadMine = useCallback(async (forceRefresh = false) => {
    if (!getCachedSync<ReclamationTicket[]>('reclamations:mine') || forceRefresh) setLoading(true);
    try {
      const list = await getMyReclamations(forceRefresh);
      setTickets(list);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadMine();
    }, [loadMine])
  );

  const handleCreate = async () => {
    if (!subject.trim() || !description.trim()) {
      await hapticError();
      Alert.alert('Champs requis', 'Saisissez un objet et une description.');
      return;
    }
    setSending(true);
    try {
      await submitReclamation({
        category: 'PORTEFEUILLE_ORDRE',
        subject: subject.trim(),
        description: description.trim(),
        priority: 'MEDIUM',
      });
      await hapticSuccess();
      setSubject('');
      setDescription('');
      await loadMine();
    } catch (err) {
      await hapticError();
      Alert.alert('Erreur', extractApiError(err));
    } finally {
      setSending(false);
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <SubScreenHeader
        title="Support & Réclamations"
        subtitle="Assistance directe équipe Admin"
        onBack={() => navigation.goBack()}
        showPrivacyEye={false}
      />

      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <GlassCard accentBar padding={15}>
          <Text style={styles.title}>Nouveau ticket support</Text>
          <TextInput
            style={styles.input}
            value={subject}
            onChangeText={setSubject}
            placeholder="Objet de la demande"
            placeholderTextColor={Colors.textMuted}
          />
          <TextInput
            style={[styles.input, styles.area]}
            value={description}
            onChangeText={setDescription}
            placeholder="Décrivez votre problème ou suggestion..."
            placeholderTextColor={Colors.textMuted}
            multiline
          />
          <Pressable
            style={[styles.btn, sending && { opacity: 0.6 }]}
            disabled={sending}
            onPress={() => void handleCreate()}
          >
            {sending ? (
              <ActivityIndicator color={Colors.surface0} />
            ) : (
              <Text style={styles.btnTxt}>Envoyer au Support</Text>
            )}
          </Pressable>
        </GlassCard>

        {loading && !tickets.length ? (
          <ActivityIndicator color={Colors.accent} style={{ marginTop: 24 }} />
        ) : (
          tickets.map((t) => (
            <GlassCard key={t.id} padding={14}>
              <View style={styles.row}>
                <Text style={styles.tSubj}>{t.subject}</Text>
                <Text
                  style={[
                    styles.status,
                    { color: t.status === 'RESOLVED' ? Colors.bull : Colors.warn },
                  ]}
                >
                  {t.status}
                </Text>
              </View>
              <Text style={styles.tDesc}>{t.description}</Text>
              {t.adminResponse ? (
                <View style={styles.replyBox}>
                  <Text style={styles.replyLbl}>Réponse Admin :</Text>
                  <Text style={styles.replyTxt}>{t.adminResponse}</Text>
                </View>
              ) : null}
              <Text style={styles.date}>{formatShortDateTime(t.createdAt)}</Text>
            </GlassCard>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const createStyles = (Colors: ThemePalette) => StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.surface0 },
  scroll: { padding: 14, paddingBottom: 28, gap: 12 },
  title: { fontSize: 15, fontWeight: '800', color: Colors.textPrimary, marginBottom: 10 },
  input: {
    backgroundColor: Colors.surface0,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    borderRadius: Radii.md,
    paddingHorizontal: 12,
    height: 44,
    color: Colors.textPrimary,
    fontSize: 13.5,
    marginBottom: 10,
  },
  area: { height: 90, paddingTop: 10, textAlignVertical: 'top' },
  btn: {
    height: 45,
    borderRadius: Radii.md,
    backgroundColor: Colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnTxt: { fontSize: 13.5, fontWeight: '800', color: Colors.surface0 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  tSubj: { flex: 1, fontSize: 14, fontWeight: '800', color: Colors.textPrimary },
  status: { fontSize: 10.5, fontWeight: '900' },
  tDesc: { fontSize: 12.5, color: Colors.textSecondary, marginTop: 6 },
  replyBox: {
    marginTop: 9,
    padding: 9,
    borderRadius: Radii.sm,
    backgroundColor: Colors.bullSoft,
    borderWidth: 1,
    borderColor: Colors.bullBorder,
  },
  replyLbl: { fontSize: 10.5, fontWeight: '800', color: Colors.bull },
  replyTxt: { fontSize: 12, color: Colors.textPrimary, marginTop: 2 },
  date: { fontSize: 10, color: Colors.textMuted, marginTop: 8 },
});
