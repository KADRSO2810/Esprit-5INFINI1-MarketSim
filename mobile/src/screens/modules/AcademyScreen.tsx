import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  completeLesson,
  getLearningModules,
  getLearningProfile,
  getQuizById,
  LearningModuleItem,
  LearningProfile,
  LearningQuiz,
  submitQuizAnswers,
} from '../../api/extendedEndpoints';
import { GlassCard } from '../../components/GlassCard';
import { SubScreenHeader } from '../../components/SubScreenHeader';
import { useTheme } from '../../context/ThemeContext';
import type { HubStackParamList } from '../../navigation/types';
import { hapticError, hapticSuccess, hapticTap } from '../../services/haptics';
import { getCachedSync } from '../../services/apiCache';
import { Radii, type ThemePalette } from '../../theme/tokens';

type Props = NativeStackScreenProps<HubStackParamList, 'Academy'>;

export const AcademyScreen: React.FC<Props> = ({ navigation }) => {
  const { colors: Colors } = useTheme();
  const styles = useMemo(() => createStyles(Colors), [Colors]);
  const [modules, setModules] = useState<LearningModuleItem[]>(
    () => getCachedSync<LearningModuleItem[]>('learning:modules') ?? []
  );
  const [profile, setProfile] = useState<LearningProfile | null>(
    () => getCachedSync<LearningProfile>('learning:profile')
  );
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(
    () => !getCachedSync<LearningModuleItem[]>('learning:modules')
  );

  const [activeQuiz, setActiveQuiz] = useState<LearningQuiz | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    if (!getCachedSync<LearningModuleItem[]>('learning:modules')) setLoading(true);
    try {
      const [mods, prof] = await Promise.all([
        getLearningModules().catch(() => []),
        getLearningProfile().catch(() => null),
      ]);
      setModules(mods);
      setProfile(prof);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadData();
    }, [loadData])
  );

  const handleMarkLesson = async (lessonId: string) => {
    try {
      await completeLesson(lessonId);
      await hapticSuccess();
      await loadData();
    } catch {
      await hapticError();
    }
  };

  const openQuiz = async (quizId: string) => {
    void hapticTap();
    try {
      const q = await getQuizById(quizId);
      setAnswers({});
      setActiveQuiz(q);
    } catch {
      Alert.alert('Quiz', 'Impossible de charger ce quiz.');
    }
  };

  const handleSubmitQuiz = async () => {
    if (!activeQuiz) return;
    setSubmitting(true);
    try {
      const res = await submitQuizAnswers(activeQuiz.id, answers);
      setActiveQuiz(null);
      if (res.passed) await hapticSuccess();
      else await hapticError();
      Alert.alert(
        res.passed ? 'Quiz réussi ! 🎉' : 'Score insuffisant',
        `${res.score}/${res.totalQuestions} (${Math.round(res.percentage)}%)\n${res.feedback}`
      );
      await loadData();
    } catch {
      await hapticError();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <SubScreenHeader
        title="Académie & Quiz"
        subtitle="6 modules certifiants & badges"
        onBack={() => navigation.goBack()}
        showPrivacyEye={false}
      />

      <ScrollView contentContainerStyle={styles.scroll}>
        {profile ? (
          <GlassCard accentBar padding={15}>
            <View style={styles.progTop}>
              <View>
                <Text style={styles.rankLabel}>NIVEAU ACTUEL</Text>
                <Text style={styles.rankTitle}>{profile.userTitle}</Text>
              </View>
              <Text style={styles.pctBig}>{Math.round(profile.overallProgressPct)}%</Text>
            </View>
            <View style={styles.barBg}>
              <View
                style={[
                  styles.barFill,
                  { width: `${Math.min(100, Math.round(profile.overallProgressPct))}%` },
                ]}
              />
            </View>
            <Text style={styles.progMeta}>
              {profile.completedLessonIds.length} leçons terminées · {profile.passedQuizIds.length} quiz validés · {profile.badges.length} badges
            </Text>
          </GlassCard>
        ) : null}

        {loading && !modules.length ? (
          <ActivityIndicator color={Colors.accent} style={{ marginTop: 32 }} />
        ) : (
          modules.map((mod) => {
            const expanded = expandedId === mod.id;
            const quizPassed = profile?.passedQuizIds.includes(mod.quizId);

            return (
              <GlassCard key={mod.id} padding={14}>
                <Pressable
                  style={styles.modHead}
                  onPress={() => {
                    void hapticTap();
                    setExpandedId(expanded ? null : mod.id);
                  }}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.modCat}>
                      {mod.category} · {mod.level} · {mod.durationMinutes} min
                    </Text>
                    <Text style={styles.modTitle}>{mod.title}</Text>
                    <Text style={styles.modDesc} numberOfLines={expanded ? undefined : 2}>
                      {mod.description}
                    </Text>
                  </View>
                  <Ionicons
                    name={expanded ? 'chevron-up' : 'chevron-down'}
                    size={18}
                    color={Colors.accent}
                  />
                </Pressable>

                {expanded ? (
                  <View style={styles.lessonsWrap}>
                    {mod.lessons.map((les) => {
                      const done = profile?.completedLessonIds.includes(les.id);
                      return (
                        <View key={les.id} style={styles.lessonRow}>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.lessonTitle}>{les.title}</Text>
                            <Text style={styles.lessonSum}>{les.summary}</Text>
                          </View>
                          <Pressable
                            style={[styles.doneBtn, done && styles.doneBtnOk]}
                            onPress={() => void handleMarkLesson(les.id)}
                          >
                            <Ionicons
                              name={done ? 'checkmark-circle' : 'ellipse-outline'}
                              size={18}
                              color={done ? Colors.bull : Colors.textMuted}
                            />
                          </Pressable>
                        </View>
                      );
                    })}

                    <Pressable
                      style={styles.quizBtn}
                      onPress={() => void openQuiz(mod.quizId)}
                    >
                      <Ionicons name="school-outline" size={16} color={Colors.surface0} />
                      <Text style={styles.quizBtnTxt}>
                        {quizPassed ? 'Refaire le Quiz (déjà validé ✓)' : 'Passer le Quiz certifiant'}
                      </Text>
                    </Pressable>
                  </View>
                ) : null}
              </GlassCard>
            );
          })
        )}
      </ScrollView>

      {/* Modale Quiz Interactif */}
      <Modal
        visible={!!activeQuiz}
        animationType="slide"
        onRequestClose={() => setActiveQuiz(null)}
      >
        <SafeAreaView style={styles.root}>
          <SubScreenHeader
            title={activeQuiz?.title || 'Quiz'}
            subtitle={`Score requis : ${activeQuiz?.passingScorePct ?? 70}%`}
            onBack={() => setActiveQuiz(null)}
            showPrivacyEye={false}
          />
          <ScrollView contentContainerStyle={styles.scroll}>
            {activeQuiz?.questions.map((q, idx) => (
              <GlassCard key={q.id} padding={14}>
                <Text style={styles.qTitle}>
                  {idx + 1}. {q.question}
                </Text>
                {q.options.map((opt, oi) => {
                  const chosen = answers[q.id] === oi;
                  return (
                    <Pressable
                      key={oi}
                      style={[styles.optBtn, chosen && styles.optActive]}
                      onPress={() => {
                        void hapticTap();
                        setAnswers((prev) => ({ ...prev, [q.id]: oi }));
                      }}
                    >
                      <Text style={[styles.optTxt, chosen && { color: Colors.accent }]}>
                        {opt}
                      </Text>
                    </Pressable>
                  );
                })}
              </GlassCard>
            ))}

            <Pressable
              style={[styles.quizBtn, submitting && { opacity: 0.6 }]}
              disabled={submitting}
              onPress={() => void handleSubmitQuiz()}
            >
              {submitting ? (
                <ActivityIndicator color={Colors.surface0} />
              ) : (
                <Text style={styles.quizBtnTxt}>Soumettre mes réponses</Text>
              )}
            </Pressable>
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
};

const createStyles = (Colors: ThemePalette) => StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.surface0 },
  scroll: { padding: 14, paddingBottom: 28, gap: 12 },
  progTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rankLabel: { fontSize: 10, fontWeight: '800', color: Colors.accent },
  rankTitle: { fontSize: 17, fontWeight: '900', color: Colors.textPrimary, marginTop: 2 },
  pctBig: { fontSize: 24, fontWeight: '900', color: Colors.bull },
  barBg: {
    height: 7,
    backgroundColor: Colors.surface0,
    borderRadius: 4,
    marginTop: 10,
    overflow: 'hidden',
  },
  barFill: { height: '100%', backgroundColor: Colors.accent },
  progMeta: { fontSize: 11.5, color: Colors.textTertiary, marginTop: 8 },
  modHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  modCat: { fontSize: 10, fontWeight: '800', color: Colors.accent2 },
  modTitle: { fontSize: 15, fontWeight: '800', color: Colors.textPrimary, marginTop: 2 },
  modDesc: { fontSize: 12, color: Colors.textTertiary, marginTop: 4, lineHeight: 17 },
  lessonsWrap: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: Colors.borderSubtle,
    gap: 10,
  },
  lessonRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  lessonTitle: { fontSize: 13, fontWeight: '700', color: Colors.textPrimary },
  lessonSum: { fontSize: 11.5, color: Colors.textTertiary, marginTop: 2 },
  doneBtn: { padding: 6 },
  doneBtnOk: {},
  quizBtn: {
    marginTop: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: Colors.accent,
    height: 46,
    borderRadius: Radii.md,
  },
  quizBtnTxt: { fontSize: 13.5, fontWeight: '800', color: Colors.surface0 },
  qTitle: { fontSize: 14, fontWeight: '800', color: Colors.textPrimary, marginBottom: 10 },
  optBtn: {
    padding: 11,
    borderRadius: Radii.sm,
    backgroundColor: Colors.surface0,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    marginTop: 7,
  },
  optActive: { backgroundColor: Colors.accentSoft, borderColor: Colors.accentBorder },
  optTxt: { fontSize: 13, color: Colors.textSecondary, fontWeight: '600' },
});
