import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { AppShell } from '../components/layout/AppShell';
import { useToast, PageTransition, QuantOrbitalLoader } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { generateCertificatePdf } from '../utils/certificatePdf';
import { generateModuleCoursePdf } from '../utils/coursePdf';
import { LessonReaderModal } from '../components/academy/LessonReaderModal';
import {
  learningApi,
  LearningModule,
  LearningLesson,
  Quiz,
  QuizResult,
  MarketScenario,
  UserLearningProfile,
} from '../api/learning';
import {
  GraduationCap,
  BookOpen,
  Award,
  CheckCircle2,
  HelpCircle,
  TrendingUp,
  Clock,
  Sparkles,
  ShieldCheck,
  Globe,
  BarChart3,
  FileSpreadsheet,
  ShieldAlert,
  Flame,
  X,
  RefreshCw,
  ExternalLink,
  Download,
  AlertTriangle,
  Crown,
  Video,
  Gift,
  FileText,
  DollarSign,
} from 'lucide-react';

export const AcademyPage: React.FC = () => {
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState<'COURS' | 'QUIZ' | 'SCENARIOS' | 'BADGES'>('COURS');

  const [modules, setModules] = useState<LearningModule[]>([]);
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [scenarios, setScenarios] = useState<MarketScenario[]>([]);
  const [profile, setProfile] = useState<UserLearningProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  // Active lesson reading modal
  const [activeLesson, setActiveLesson] = useState<LearningLesson | null>(null);
  const [completingLesson, setCompletingLesson] = useState<boolean>(false);

  // Active quiz playing state
  const [activeQuiz, setActiveQuiz] = useState<Quiz | null>(null);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, number>>({});
  const [quizSubmitting, setQuizSubmitting] = useState<boolean>(false);
  const [quizResult, setQuizResult] = useState<QuizResult | null>(null);
  const [tabSwitchCount, setTabSwitchCount] = useState<number>(0);

  // Load initial data
  const fetchData = async () => {
    try {
      setLoading(true);
      const [mods, qzs, scens, prof] = await Promise.all([
        learningApi.getModules(),
        learningApi.getQuizzes(),
        learningApi.getMarketScenarios(),
        learningApi.getUserProfile(),
      ]);
      setModules(mods);
      setQuizzes(qzs);
      setScenarios(scens);
      setProfile(prof);
    } catch (err: any) {
      toast.error('Erreur de chargement', err?.message || 'Impossible de joindre le serveur pédagogique');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  // Mark lesson completed
  const handleCompleteLesson = async (lessonId: string) => {
    try {
      setCompletingLesson(true);
      await learningApi.markLessonCompleted(lessonId);
      toast.success('Leçon validée !', 'Votre progression a été mise à jour.');
      const updatedProfile = await learningApi.getUserProfile();
      setProfile(updatedProfile);
    } catch (err: any) {
      toast.error('Erreur', err?.message || 'Impossible de valider la leçon');
    } finally {
      setCompletingLesson(false);
    }
  };

  // Start taking a quiz
  const handleStartQuiz = async (quizId: string) => {
    try {
      const q = await learningApi.getQuizById(quizId);
      setActiveQuiz(q);
      setSelectedAnswers({});
      setQuizResult(null);
      setTabSwitchCount(0);
      setActiveTab('QUIZ');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err: any) {
      toast.error('Erreur', err?.message || 'Impossible de charger le quiz');
    }
  };

  // Anti-Cheat protection: Block copy/paste, DevTools, print shortcuts & detect tab switching
  useEffect(() => {
    if (!activeQuiz || quizResult) return;

    let lastWarningTime = 0;
    const notifyAntiCheat = (msg: string) => {
      const now = Date.now();
      if (now - lastWarningTime > 2500) {
        lastWarningTime = now;
        toast.warning('Protocole Anti-Fraude Actif', msg);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      // Block Ctrl/Cmd + C (copy), Ctrl/Cmd + V (paste), Ctrl/Cmd + X (cut), Ctrl/Cmd + A (select all), Ctrl/Cmd + P (print), Ctrl/Cmd + U (view source), Ctrl/Cmd + S (save)
      if (e.ctrlKey || e.metaKey) {
        const key = e.key.toLowerCase();
        if (['c', 'v', 'x', 'a', 'p', 'u', 's'].includes(key)) {
          e.preventDefault();
          e.stopPropagation();
          notifyAntiCheat("Raccourci bloqué : L'utilisation du presse-papier et des raccourcis est interdite pendant l'évaluation académique.");
          return;
        }
      }

      // Block F12 and Ctrl+Shift+I / Cmd+Option+I (DevTools)
      if (e.key === 'F12' || ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'i')) {
        e.preventDefault();
        e.stopPropagation();
        notifyAntiCheat("Inspection bloquée : Les outils de développement sont verrouillés en mode examen.");
        return;
      }
    };

    const handleCopy = (e: ClipboardEvent) => {
      e.preventDefault();
      notifyAntiCheat("Copie bloquée : La copie de texte est strictement interdite pour prévenir l'usage de LLM externes.");
    };

    const handleCut = (e: ClipboardEvent) => {
      e.preventDefault();
      notifyAntiCheat("Coupe bloquée : Action non autorisée pendant le quiz.");
    };

    const handlePaste = (e: ClipboardEvent) => {
      e.preventDefault();
      notifyAntiCheat("Collage bloqué : L'insertion de texte externe est interdite.");
    };

    const handleContextMenu = (e: MouseEvent) => {
      e.preventDefault();
      notifyAntiCheat("Clic droit désactivé : Le menu contextuel est verrouillé pour garantir l'intégrité de l'examen.");
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        setTabSwitchCount(prev => prev + 1);
        notifyAntiCheat("Avertissement Anti-Triche : Changement d'onglet détecté ! Tous les écarts de fenêtre sont tracés.");
      }
    };

    const handleWindowBlur = () => {
      setTabSwitchCount(prev => prev + 1);
      notifyAntiCheat("Avertissement Anti-Triche : Perte de focus de la fenêtre d'examen.");
    };

    window.addEventListener('keydown', handleKeyDown, true);
    document.addEventListener('copy', handleCopy, true);
    document.addEventListener('cut', handleCut, true);
    document.addEventListener('paste', handlePaste, true);
    document.addEventListener('contextmenu', handleContextMenu, true);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleWindowBlur);

    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      document.removeEventListener('copy', handleCopy, true);
      document.removeEventListener('cut', handleCut, true);
      document.removeEventListener('paste', handlePaste, true);
      document.removeEventListener('contextmenu', handleContextMenu, true);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleWindowBlur);
    };
  }, [activeQuiz, quizResult]);

  // Submit quiz answers
  const handleSubmitQuiz = async () => {
    if (!activeQuiz) return;
    const answeredCount = Object.keys(selectedAnswers).length;
    if (answeredCount < activeQuiz.questions.length) {
      toast.warning('Réponses incomplètes', `Veuillez répondre aux ${activeQuiz.questions.length} questions avant de soumettre.`);
      return;
    }

    try {
      setQuizSubmitting(true);
      const res = await learningApi.submitQuiz(activeQuiz.id, selectedAnswers);
      setQuizResult(res);

      if (res.passed) {
        toast.success('Félicitations !', `Quiz réussi avec ${res.percentage}% de bonnes réponses.`);
      } else {
        toast.warning('Échec au quiz', `Score : ${res.percentage}%. Le seuil requis est de ${activeQuiz.passingScorePct}%.`);
      }

      const updatedProfile = await learningApi.getUserProfile();
      setProfile(updatedProfile);
    } catch (err: any) {
      toast.error('Erreur de soumission', err?.message || 'Échec lors de la vérification du quiz');
    } finally {
      setQuizSubmitting(false);
    }
  };

  const getModuleIcon = (iconName: string) => {
    switch (iconName) {
      case 'Activity': return <TrendingUp className="h-5 w-5 text-sky-400" />;
      case 'BarChart3': return <BarChart3 className="h-5 w-5 text-blue-400" />;
      case 'Globe': return <Globe className="h-5 w-5 text-amber-400" />;
      case 'FileSpreadsheet': return <FileSpreadsheet className="h-5 w-5 text-emerald-400" />;
      case 'ShieldAlert': return <ShieldAlert className="h-5 w-5 text-red-400" />;
      case 'ShieldCheck': return <ShieldCheck className="h-5 w-5 text-violet-400" />;
      default: return <BookOpen className="h-5 w-5 text-cyan-400" />;
    }
  };

  const isLessonCompleted = (lessonId: string) => {
    return profile?.completedLessonIds?.includes(lessonId) ?? false;
  };

  const isQuizPassed = (quizId: string) => {
    return profile?.passedQuizIds?.includes(quizId) ?? false;
  };

  return (
    <AppShell title="Académie Financière & Quiz" section="Formation & Apprentissage">
      <PageTransition>
        {loading ? (
          <div className="py-24 flex justify-center">
            <QuantOrbitalLoader
              tone="cyan"
              title="Académie Financière & Salle de Marché"
              subtitle="Chargement du programme pédagogique, fiches de cours et quiz d'évaluation..."
            />
          </div>
        ) : (
          <div className="space-y-6">

          {/* ========================================================================= */}
          {/* HEADER PÉDAGOGIQUE & PROFIL D'APPRENTISSAGE */}
          {/* ========================================================================= */}
          <div className="relative overflow-hidden rounded-3xl border border-sky-500/20 bg-gradient-to-br from-[#0B1220] via-[#070B14] to-[#0B1528] p-6 shadow-2xl backdrop-blur-xl">
            <div className="absolute -right-16 -top-16 h-64 w-64 rounded-full bg-sky-500/10 blur-3xl" />
            <div className="absolute -left-16 -bottom-16 h-64 w-64 rounded-full bg-violet-500/10 blur-3xl" />

            <div className="relative z-10 flex flex-col justify-between gap-6 md:flex-row md:items-center">
              <div>
                <div className="flex items-center gap-3">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-sky-400/30 bg-sky-500/10 text-sky-400 shadow-inner">
                    <GraduationCap className="h-7 w-7" />
                  </div>
                  <div>
                    <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2">
                      Académie des Marchés & Certifications
                      <span className="inline-flex items-center gap-1 rounded-full border border-sky-500/30 bg-sky-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-sky-300">
                        <Sparkles className="h-3 w-3" /> Section 3.3 ESPRIT
                      </span>
                    </h1>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Programme interactif de formation financière institutionnelle, validation d'acquis par QCM et scénarios de crise.
                    </p>
                  </div>
                </div>

                {/* Grade honorifique & Récompenses Admin */}
                {profile && (
                  <div className="mt-4 flex flex-wrap items-center gap-2.5">
                    <div className="inline-flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-300">
                      <Flame className="h-4 w-4 text-amber-400" />
                      <span>Rang Académique : <strong>{profile.userTitle}</strong></span>
                    </div>

                    {(profile.totalCashRewardsUsd ?? 0) > 0 && (
                      <div className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-3 py-1.5 text-xs font-bold text-emerald-300 font-mono">
                        <DollarSign className="h-3.5 w-3.5 text-emerald-400" />
                        +${Number(profile.totalCashRewardsUsd).toLocaleString('en-US')} Bonus Reçus
                      </div>
                    )}

                    {(profile.totalXpRewards ?? 0) > 0 && (
                      <div className="inline-flex items-center gap-1.5 rounded-xl border border-violet-500/35 bg-violet-500/15 px-3 py-1.5 text-xs font-bold text-violet-200 font-mono">
                        <Gift className="h-3.5 w-3.5 text-violet-400" />
                        +{profile.totalXpRewards} XP Admin
                      </div>
                    )}

                    <div className="text-xs text-slate-400">
                      Progression globale : <span className="font-mono font-bold text-white">{profile.overallProgressPct}%</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Statistiques clés en tuiles */}
              {profile && (
                <div className="grid grid-cols-3 gap-3">
                  <div className="rounded-2xl border border-slate-800 bg-[#070B14]/70 p-3 text-center">
                    <span className="text-[10px] uppercase text-slate-400 block font-medium">Leçons</span>
                    <span className="text-lg font-bold font-mono text-sky-400">
                      {profile.completedLessonsCount} / {profile.totalLessonsCount}
                    </span>
                  </div>
                  <div className="rounded-2xl border border-slate-800 bg-[#070B14]/70 p-3 text-center">
                    <span className="text-[10px] uppercase text-slate-400 block font-medium">Quiz Validés</span>
                    <span className="text-lg font-bold font-mono text-emerald-400">
                      {profile.passedQuizzesCount} / {profile.totalQuizzesCount}
                    </span>
                  </div>
                  <div className="rounded-2xl border border-slate-800 bg-[#070B14]/70 p-3 text-center">
                    <span className="text-[10px] uppercase text-slate-400 block font-medium">Badges</span>
                    <span className="text-lg font-bold font-mono text-amber-400">
                      {profile.badges.length}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Global progress bar */}
            {profile && (
              <div className="relative mt-6">
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                  <motion.div
                    className="h-full bg-gradient-to-r from-sky-500 via-indigo-500 to-emerald-400"
                    initial={{ width: 0 }}
                    animate={{ width: `${profile.overallProgressPct}%` }}
                    transition={{ duration: 1, ease: 'easeOut' }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* ========================================================================= */}
          {/* TABS DE NAVIGATION */}
          {/* ========================================================================= */}
          <div className="flex border-b border-slate-800 gap-2 pb-1">
            <button
              onClick={() => setActiveTab('COURS')}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition ${
                activeTab === 'COURS'
                  ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40 shadow-sm'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/40'
              }`}
            >
              <BookOpen className="h-4 w-4" />
              Modules de Formation ({modules.length})
            </button>

            <button
              onClick={() => setActiveTab('QUIZ')}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition ${
                activeTab === 'QUIZ'
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/40'
              }`}
            >
              <HelpCircle className="h-4 w-4" />
              Évaluations & Quiz QCM ({quizzes.length})
            </button>

            <button
              onClick={() => setActiveTab('SCENARIOS')}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition ${
                activeTab === 'SCENARIOS'
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 shadow-sm'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/40'
              }`}
            >
              <TrendingUp className="h-4 w-4" />
              Scénarios de Marché & Défis ({scenarios.length})
            </button>

            <button
              onClick={() => setActiveTab('BADGES')}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition ${
                activeTab === 'BADGES'
                  ? 'bg-violet-500/20 text-violet-300 border border-violet-500/40 shadow-sm'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/40'
              }`}
            >
              <Award className="h-4 w-4" />
              Badges & Certifications ({profile?.badges?.length ?? 0})
            </button>
          </div>

          {/* ========================================================================= */}
          {/* CONTENU ONGLET 1: MODULES & LEÇONS */}
          {/* ========================================================================= */}
          {activeTab === 'COURS' && (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {modules.map((mod) => {
                const completedInMod = mod.lessons.filter(l => isLessonCompleted(l.id)).length;
                const modProgressPct = mod.lessonsCount > 0 ? (completedInMod / mod.lessonsCount) * 100 : 0;
                const quizPassed = isQuizPassed(mod.quizId);

                return (
                  <motion.div
                    key={mod.id}
                    layout
                    className="flex flex-col justify-between rounded-3xl border border-slate-800 bg-[#0B1220] p-5 shadow-lg transition hover:border-slate-700"
                  >
                    <div>
                      {/* Top badges */}
                      <div className="flex items-center justify-between gap-2 mb-3">
                        <div className="flex items-center gap-2">
                          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-700 bg-[#070B14]">
                            {getModuleIcon(mod.icon)}
                          </div>
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                            mod.level === 'BEGINNER'
                              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                              : mod.level === 'INTERMEDIATE'
                              ? 'border-amber-500/30 bg-amber-500/10 text-amber-400'
                              : 'border-violet-500/30 bg-violet-500/10 text-violet-400'
                          }`}>
                            {mod.level}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 text-[11px] text-slate-400 font-mono">
                          <span className="inline-flex items-center gap-1 rounded-full border border-violet-500/30 bg-violet-500/10 px-2 py-0.5 text-[10px] font-bold text-violet-300">
                            <Video className="h-3 w-3" />
                            {mod.lessons.filter(l => !!l.videoEmbedUrl).length} vidéos
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            {mod.durationMinutes}m
                          </span>
                        </div>
                      </div>

                      {/* Title & Desc */}
                      <h3 className="text-base font-bold text-white mb-1.5">{mod.title}</h3>
                      <p className="text-xs text-slate-400 leading-relaxed mb-3">{mod.description}</p>

                      {mod.rewardPreviewSummary && (
                        <div className="mb-4 rounded-xl border border-amber-500/25 bg-amber-500/5 px-3 py-2 text-[11px] text-amber-200 flex items-start gap-2">
                          <Gift className="h-3.5 w-3.5 text-amber-400 shrink-0 mt-0.5" />
                          <span className="leading-snug">{mod.rewardPreviewSummary}</span>
                        </div>
                      )}

                      {/* Lessons list */}
                      <div className="space-y-2 mb-4">
                        <span className="text-[11px] font-semibold text-slate-300 uppercase tracking-wider block">
                          Leçons, Vidéos & Fiches ({completedInMod}/{mod.lessonsCount}) :
                        </span>
                        {mod.lessons.map((les) => {
                          const done = isLessonCompleted(les.id);
                          return (
                            <button
                              key={les.id}
                              onClick={() => setActiveLesson(les)}
                              className={`w-full flex items-center justify-between text-left p-2.5 rounded-xl border text-xs transition ${
                                done
                                  ? 'border-emerald-500/30 bg-emerald-500/5 text-emerald-200 hover:bg-emerald-500/10'
                                  : 'border-slate-800 bg-[#070B14] text-slate-300 hover:border-slate-700 hover:text-white'
                              }`}
                            >
                              <div className="flex items-center gap-2 truncate">
                                {done ? (
                                  <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                                ) : (
                                  <BookOpen className="h-4 w-4 text-sky-400 shrink-0" />
                                )}
                                <span className="truncate">{les.title}</span>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0 ml-2">
                                {les.videoEmbedUrl && (
                                  <span
                                    title="Cours vidéo inclus"
                                    className="rounded bg-violet-500/15 border border-violet-500/30 px-1.5 py-0.5 text-[9px] font-bold text-violet-300"
                                  >
                                    {les.videoLanguage || 'FR'}
                                  </span>
                                )}
                                <span className="text-[10px] text-slate-500 font-mono">{les.durationMinutes}m</span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Progress, PDF Course Download & Quiz trigger */}
                    <div className="border-t border-slate-800/80 pt-4 mt-2 space-y-2.5">
                      <div>
                        <div className="flex items-center justify-between text-xs mb-1.5">
                          <span className="text-slate-400">Progression module</span>
                          <span className="font-mono font-bold text-white">{modProgressPct.toFixed(0)}%</span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                          <div
                            className="h-full bg-sky-400 transition-all duration-500"
                            style={{ width: `${modProgressPct}%` }}
                          />
                        </div>
                      </div>

                      <button
                        onClick={() => {
                          generateModuleCoursePdf(mod);
                          toast.success(
                            'Cours Complet PDF Généré !',
                            `Le manuel complet "${mod.title}" (${mod.lessons.length} chapitres + formules + études de cas) a été téléchargé.`
                          );
                        }}
                        className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-xl text-xs font-semibold border border-amber-500/35 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20 transition"
                      >
                        <FileText className="h-4 w-4 text-amber-400" />
                        Télécharger le Cours Complet (PDF)
                      </button>

                      <button
                        onClick={() => handleStartQuiz(mod.quizId)}
                        className={`w-full flex items-center justify-center gap-2 py-2 px-3 rounded-xl text-xs font-semibold border transition ${
                          quizPassed
                            ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                            : 'border-sky-500/40 bg-sky-500/15 text-sky-300 hover:bg-sky-500/25'
                        }`}
                      >
                        {quizPassed ? (
                          <>
                            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                            Quiz Validé (Refaire l'évaluation)
                          </>
                        ) : (
                          <>
                            <HelpCircle className="h-4 w-4" />
                            Passer le Quiz de Validation
                          </>
                        )}
                      </button>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          )}

          {/* ========================================================================= */}
          {/* CONTENU ONGLET 2: QUIZ & ÉVALUATIONS */}
          {/* ========================================================================= */}
          {activeTab === 'QUIZ' && (
            <div className="space-y-6">
              {/* Si aucun quiz actif sélectionné, afficher la liste des quiz */}
              {!activeQuiz && (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {quizzes.map((q) => {
                    const passed = isQuizPassed(q.id);
                    const bestScore = profile?.quizBestScores?.[q.id];

                    return (
                      <div
                        key={q.id}
                        className={`rounded-3xl border p-5 shadow-lg flex flex-col justify-between ${
                          passed
                            ? 'border-emerald-500/30 bg-[#0B1220]'
                            : 'border-slate-800 bg-[#0B1220]'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between mb-3">
                            <span className="text-xs font-mono text-slate-400">
                              {q.questions.length} Questions
                            </span>
                            {passed ? (
                              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-bold text-emerald-400">
                                <CheckCircle2 className="h-3 w-3" /> Validé ({bestScore != null ? Number(bestScore).toFixed(0) : '100'}%)
                              </span>
                            ) : (
                              <span className="text-[10px] text-amber-400 font-semibold border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 rounded-full">
                                Seuil : {q.passingScorePct}%
                              </span>
                            )}
                          </div>

                          <h3 className="text-base font-bold text-white mb-1.5">{q.title}</h3>
                          <p className="text-xs text-slate-400 mb-4">{q.description}</p>
                        </div>

                        <button
                          onClick={() => handleStartQuiz(q.id)}
                          className={`w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-xs font-semibold border transition ${
                            passed
                              ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                              : 'border-sky-500/40 bg-sky-500/20 text-sky-300 hover:bg-sky-500/30'
                          }`}
                        >
                          <HelpCircle className="h-4 w-4" />
                          {passed ? 'Repasser l\'évaluation' : 'Démarrer le Quiz'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Quiz en cours de passage */}
              {activeQuiz && (
                <div
                  className="max-w-3xl mx-auto rounded-3xl border border-sky-500/30 bg-[#0B1220] p-6 shadow-2xl space-y-6 select-none"
                  style={{ userSelect: 'none', WebkitUserSelect: 'none' }}
                  onCopy={(e) => e.preventDefault()}
                  onCut={(e) => e.preventDefault()}
                  onPaste={(e) => e.preventDefault()}
                  onContextMenu={(e) => e.preventDefault()}
                  onDragStart={(e) => e.preventDefault()}
                >
                  {/* Top Bar du quiz */}
                  <div className="flex items-center justify-between border-b border-slate-800 pb-4">
                    <div>
                      <span className="text-[11px] font-mono uppercase text-sky-400 font-semibold block">Évaluation QCM — 20 Questions</span>
                      <h2 className="text-xl font-bold text-white">{activeQuiz.title}</h2>
                    </div>
                    <button
                      onClick={() => {
                        setActiveQuiz(null);
                        setQuizResult(null);
                      }}
                      className="rounded-xl border border-slate-800 p-2 text-slate-400 hover:text-white hover:bg-slate-800"
                    >
                      <X className="h-5 w-5" />
                    </button>
                  </div>

                  {/* Bandeau de sécurité institutionnel anti-triche & anti-LLM */}
                  <div className="rounded-2xl border border-amber-500/30 bg-gradient-to-r from-amber-500/10 via-sky-500/10 to-indigo-500/10 p-4 shadow-inner">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/20 text-amber-400 ring-1 ring-amber-400/30 shrink-0">
                          <ShieldAlert className="h-5 w-5" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-amber-300">PROTOCOLE ANTI-FRAUDE & ANTI-LLM ACTIF</span>
                            <span className="flex h-2 w-2 rounded-full bg-emerald-400 animate-pulse" title="Surveillance active" />
                          </div>
                          <p className="text-[11px] text-slate-300 mt-0.5">
                            Sélection et copier-coller désactivés • Raccourcis LLM verrouillés • Détection de changement de fenêtre
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
                        {tabSwitchCount > 0 ? (
                          <span className="flex items-center gap-1 rounded-lg border border-red-500/50 bg-red-500/20 px-2.5 py-1 text-[11px] font-bold text-red-300 animate-pulse">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            {tabSwitchCount} sortie{tabSwitchCount > 1 ? 's' : ''} d'écran
                          </span>
                        ) : (
                          <span className="flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-300">
                            <ShieldCheck className="h-3.5 w-3.5" />
                            Session Conforme
                          </span>
                        )}
                        <span className="rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-[11px] font-mono text-slate-300">
                          Seuil : 75% ({Math.ceil(activeQuiz.questions.length * 0.75)}/{activeQuiz.questions.length})
                        </span>
                      </div>
                    </div>

                    {/* Barre de progression des réponses */}
                    {!quizResult && (
                      <div className="mt-3.5 pt-3 border-t border-slate-800/70">
                        <div className="flex items-center justify-between text-[11px] mb-1.5 font-mono">
                          <span className="text-slate-400">Progression des réponses :</span>
                          <span className="text-sky-300 font-bold">
                            {Object.keys(selectedAnswers).length} / {activeQuiz.questions.length} renseignées
                          </span>
                        </div>
                        <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-gradient-to-r from-sky-500 to-indigo-500 transition-all duration-300 rounded-full"
                            style={{
                              width: `${(Object.keys(selectedAnswers).length / Math.max(1, activeQuiz.questions.length)) * 100}%`,
                            }}
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Résultat après soumission */}
                  {quizResult && (
                    <motion.div
                      initial={{ opacity: 0, scale: 0.95 }}
                      animate={{ opacity: 1, scale: 1 }}
                      className={`rounded-2xl border p-5 ${
                        quizResult.passed
                          ? 'border-emerald-500/40 bg-emerald-500/10'
                          : 'border-red-500/40 bg-red-500/10'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-sm font-bold flex items-center gap-2 text-white">
                          {quizResult.passed ? (
                            <>
                              <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                              Module Validé avec Succès !
                            </>
                          ) : (
                            <>
                              <X className="h-5 w-5 text-red-400" />
                              Module Non Validé
                            </>
                          )}
                        </span>
                        <span className="font-mono text-xl font-extrabold text-white">
                          {quizResult.score} / {quizResult.totalQuestions} ({Number(quizResult.percentage).toFixed(0)}%)
                        </span>
                      </div>
                      <p className="text-xs text-slate-300">{quizResult.feedback}</p>

                      {/* Nouveau badge débloqué */}
                      {quizResult.newlyUnlockedBadges && quizResult.newlyUnlockedBadges.length > 0 && (
                        <div className="mt-4 rounded-xl border border-amber-500/40 bg-amber-500/15 p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                          <div className="flex items-center gap-3">
                            <Award className="h-7 w-7 text-amber-400 shrink-0" />
                            <div>
                              <span className="text-xs font-bold text-amber-300 block">Accréditation Officielle Débloquée !</span>
                              <span className="text-xs text-white font-medium">{quizResult.newlyUnlockedBadges[0].title}</span>
                              <p className="text-[11px] text-slate-300">{quizResult.newlyUnlockedBadges[0].description}</p>
                            </div>
                          </div>
                          <button
                            onClick={() => {
                              generateCertificatePdf({
                                badge: quizResult.newlyUnlockedBadges[0],
                                userEmail: user?.email || 'etudiant@esprit.tn',
                              });
                              toast.success('Certificat téléchargé !', 'Votre certificat officiel en haute définition PDF a été généré.');
                            }}
                            className="shrink-0 flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 px-3.5 py-2 text-xs font-bold text-black shadow-lg hover:brightness-110 transition"
                          >
                            <Download className="h-4 w-4" />
                            Télécharger le Certificat (PDF)
                          </button>
                        </div>
                      )}
                    </motion.div>
                  )}

                  {/* Liste des questions */}
                  <div className="space-y-6">
                    {activeQuiz.questions.map((q, qIndex) => {
                      const userChoice = selectedAnswers[q.id];
                      const isCorrect = quizResult?.correctAnswers?.[q.id] === userChoice;
                      const correctIdx = quizResult?.correctAnswers?.[q.id];
                      const explanation = quizResult?.explanations?.[q.id];

                      return (
                        <div
                          key={q.id}
                          className="rounded-2xl border border-slate-800 bg-[#070B14] p-5 space-y-3 select-none"
                          style={{ userSelect: 'none', WebkitUserSelect: 'none' }}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <span className="text-xs font-bold text-sky-400 font-mono">
                              Question {qIndex + 1} / {activeQuiz.questions.length}
                            </span>
                            {quizResult && (
                              <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                                isCorrect ? 'bg-emerald-500/20 text-emerald-400' : 'bg-red-500/20 text-red-400'
                              }`}>
                                {isCorrect ? 'Correct' : 'Incorrect'}
                              </span>
                            )}
                          </div>

                          <h4 className="text-sm font-semibold text-white leading-relaxed select-none">{q.question}</h4>

                          {/* Options */}
                          <div className="space-y-2 pt-1">
                            {q.options.map((opt, optIndex) => {
                              const isSelected = userChoice === optIndex;
                              let btnClass = 'border-slate-800 bg-[#0B1220] text-slate-300 hover:border-slate-700';

                              if (quizResult) {
                                if (optIndex === correctIdx) {
                                  btnClass = 'border-emerald-500 bg-emerald-500/20 text-emerald-200 font-medium';
                                } else if (isSelected && !isCorrect) {
                                  btnClass = 'border-red-500 bg-red-500/20 text-red-200';
                                }
                              } else if (isSelected) {
                                btnClass = 'border-sky-500 bg-sky-500/20 text-sky-200 font-medium';
                              }

                              return (
                                <button
                                  key={optIndex}
                                  disabled={!!quizResult}
                                  onClick={() => setSelectedAnswers(prev => ({ ...prev, [q.id]: optIndex }))}
                                  className={`w-full text-left p-3 rounded-xl border text-xs transition flex items-center gap-3 ${btnClass}`}
                                >
                                  <span className="flex h-5 w-5 items-center justify-center rounded-full border border-slate-700 text-[10px] font-mono font-bold shrink-0">
                                    {String.fromCharCode(65 + optIndex)}
                                  </span>
                                  <span>{opt}</span>
                                </button>
                              );
                            })}
                          </div>

                          {/* Explication pédagogique */}
                          {quizResult && explanation && (
                            <div className="mt-3 rounded-xl border border-slate-800 bg-[#0B1220] p-3 text-xs text-slate-300 flex items-start gap-2.5">
                              <BookOpen className="h-4 w-4 text-sky-400 shrink-0 mt-0.5" />
                              <p className="leading-relaxed"><strong className="text-sky-300">Explication : </strong>{explanation}</p>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Boutons d'action */}
                  <div className="flex items-center justify-between border-t border-slate-800 pt-4">
                    <button
                      onClick={() => {
                        setActiveQuiz(null);
                        setQuizResult(null);
                      }}
                      className="text-xs text-slate-400 hover:text-white"
                    >
                      Retour aux modules
                    </button>

                    {!quizResult ? (
                      <button
                        onClick={handleSubmitQuiz}
                        disabled={quizSubmitting}
                        className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 px-6 py-2.5 text-xs font-bold text-white shadow-lg transition hover:brightness-110 disabled:opacity-50"
                      >
                        {quizSubmitting ? (
                          <>
                            <RefreshCw className="h-4 w-4 animate-spin" />
                            Validation en cours...
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="h-4 w-4" />
                            Soumettre mes Réponses ({Object.keys(selectedAnswers).length}/{activeQuiz.questions.length})
                          </>
                        )}
                      </button>
                    ) : (
                      <button
                        onClick={() => {
                          setSelectedAnswers({});
                          setQuizResult(null);
                        }}
                        className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-5 py-2.5 text-xs font-semibold text-white hover:bg-slate-700 transition"
                      >
                        <RefreshCw className="h-4 w-4" />
                        Recommencer le Quiz
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ========================================================================= */}
          {/* CONTENU ONGLET 3: SCÉNARIOS DE MARCHÉ & DÉFIS PRATIQUES */}
          {/* ========================================================================= */}
          {activeTab === 'SCENARIOS' && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              {scenarios.map((scen) => (
                <div
                  key={scen.id}
                  className="rounded-3xl border border-slate-800 bg-[#0B1220] p-6 shadow-xl flex flex-col justify-between"
                >
                  <div className="space-y-4">
                    {/* Header */}
                    <div className="flex items-center justify-between">
                      <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${
                        scen.difficulty === 'NOVICE'
                          ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                          : scen.difficulty === 'INTERMEDIATE'
                          ? 'border-amber-500/30 bg-amber-500/10 text-amber-400'
                          : 'border-red-500/30 bg-red-500/10 text-red-400'
                      }`}>
                        Défi {scen.difficulty}
                      </span>
                      <span className="text-xs text-slate-400 font-mono">{scen.category}</span>
                    </div>

                    <h3 className="text-lg font-bold text-white">{scen.title}</h3>
                    <p className="text-xs text-slate-300 leading-relaxed">{scen.context}</p>

                    {/* Déclencheur */}
                    <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-3 text-xs text-amber-200">
                      <strong>Événement Déclencheur : </strong>{scen.eventTrigger}
                    </div>

                    {/* Table des impacts d'actifs */}
                    <div className="space-y-1.5">
                      <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block">
                        Impacts de Marché Observés :
                      </span>
                      <div className="rounded-xl border border-slate-800 overflow-hidden divide-y divide-slate-800">
                        {Object.entries(scen.assetImpacts).map(([asset, impact]) => (
                          <div key={asset} className="flex items-center justify-between p-2.5 text-xs bg-[#070B14]">
                            <span className="font-mono font-bold text-sky-400">{asset}</span>
                            <span className="text-slate-300 text-right">{impact}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Objectif & Action recommandée */}
                    <div className="rounded-xl border border-sky-500/20 bg-sky-500/5 p-3 space-y-1.5">
                      <span className="text-xs font-bold text-sky-300 block">Objectif du Trader : {scen.targetObjective}</span>
                      <p className="text-xs text-slate-300 leading-relaxed">
                        <strong className="text-white">Action Recommandée : </strong>{scen.recommendedAction}
                      </p>
                    </div>

                    {/* Takeaways */}
                    <div className="space-y-1">
                      <span className="text-[10px] text-slate-500 uppercase tracking-wider font-semibold">Enseignements clés :</span>
                      <ul className="list-disc pl-4 text-xs text-slate-400 space-y-0.5">
                        {scen.educationalTakeaways.map((takeaway, i) => (
                          <li key={i}>{takeaway}</li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  {/* Action vers le bon terminal */}
                  <div className="border-t border-slate-800 pt-4 mt-6">
                    <button
                      onClick={() => {
                        if (scen.id === 'SCENARIO_RATE_HIKE' || scen.id === 'SCENARIO_OIL_STAGFLATION') {
                          navigate('/app/markets');
                        } else if (scen.id === 'SCENARIO_ACTUARY_STORM') {
                          navigate('/app/actuary');
                        } else {
                          navigate('/app');
                        }
                      }}
                      className="w-full flex items-center justify-center gap-2 rounded-xl border border-sky-500/40 bg-sky-500/15 py-2.5 px-4 text-xs font-semibold text-sky-300 hover:bg-sky-500/25 transition"
                    >
                      <span>Simuler sur la Salle de Marché</span>
                      <ExternalLink className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* ========================================================================= */}
          {/* CONTENU ONGLET 4: BADGES & CERTIFICATIONS */}
          {/* ========================================================================= */}
          {activeTab === 'BADGES' && (
            <div className="space-y-6">
              {/* Showcase des Récompenses Officiellement Attribuées par l'Admin */}
              {profile && ((profile.rewards && profile.rewards.length > 0) || (profile.activeVipPrivileges && profile.activeVipPrivileges.length > 0)) && (
                <div className="rounded-3xl border border-emerald-500/35 bg-gradient-to-r from-emerald-500/10 via-[#0B1220] to-amber-500/10 p-6 shadow-xl space-y-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-3">
                      <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300">
                        <Gift className="h-6 w-6" />
                      </div>
                      <div>
                        <h3 className="text-base font-bold text-white">
                          Mes Récompenses Officiellement Attribuées par l'Admin ({profile.rewards?.length ?? 0})
                        </h3>
                        <p className="text-xs text-slate-300">
                          Bonus crédités sur votre portefeuille Paper Trading, points XP Académie et mentions gravées sur vos certificats PDF.
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2 font-mono">
                      <div className="rounded-xl border border-emerald-500/40 bg-[#070B14] px-3.5 py-2 text-center">
                        <span className="text-[10px] uppercase text-slate-400 block">Cash Bonus Reçu</span>
                        <span className="text-sm font-black text-emerald-400">
                          +${Number(profile.totalCashRewardsUsd ?? 0).toLocaleString('en-US')}
                        </span>
                      </div>
                      <div className="rounded-xl border border-violet-500/40 bg-[#070B14] px-3.5 py-2 text-center">
                        <span className="text-[10px] uppercase text-slate-400 block">Points XP Académie</span>
                        <span className="text-sm font-black text-violet-300">
                          +{Number(profile.totalXpRewards ?? 0).toLocaleString('en-US')} pts
                        </span>
                      </div>
                    </div>
                  </div>

                  {profile.activeVipPrivileges && profile.activeVipPrivileges.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800/80">
                      <span className="text-[11px] font-bold uppercase text-amber-300 flex items-center gap-1">
                        <Crown className="h-3.5 w-3.5" /> Privilèges VIP Actifs :
                      </span>
                      {profile.activeVipPrivileges.map((priv, i) => (
                        <span
                          key={i}
                          className="rounded-full border border-sky-500/35 bg-sky-500/15 px-3 py-1 text-[11px] font-semibold text-sky-200"
                        >
                          {priv}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="rounded-3xl border border-slate-800 bg-[#0B1220] p-6">
                <h3 className="text-lg font-bold text-white mb-1 flex items-center gap-2">
                  <Award className="h-5 w-5 text-amber-400" />
                  Tableau d'Honneur & Certifications Professionnelles
                </h3>
                <p className="text-xs text-slate-400 mb-6">
                  Validez les leçons et réussissez les évaluations QCM avec un score supérieur à 75% pour débloquer ces accréditations officielles.
                </p>

                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {[
                    { code: 'BADGE_BASICS', moduleId: 'MOD_MARKET_BASICS', quizId: 'QUIZ_MARKET_BASICS', title: 'Opérateur de Bourse Qualifié', desc: 'Microstructure, carnet d\'ordres et exécution limite/marché.', cat: 'TRADING' },
                    { code: 'BADGE_CHARTIST', moduleId: 'MOD_TECHNICAL_ANALYSIS', quizId: 'QUIZ_TECHNICAL', title: 'Analyste Technique & Quant', desc: 'Oscillateurs RSI, moyennes mobiles et backtesting quantitatif.', cat: 'QUANTITATIVE' },
                    { code: 'BADGE_MULTI_ASSET', moduleId: 'MOD_MULTI_ASSET', quizId: 'QUIZ_MULTI_ASSET', title: 'Stratège Multi-Actifs', desc: 'Marché Forex (pips/BCE), obligations et matières premières.', cat: 'MULTI_ASSET' },
                    { code: 'BADGE_CFA_ANALYST', moduleId: 'MOD_FUNDAMENTAL', quizId: 'QUIZ_FUNDAMENTAL', title: 'Analyste Financier Certifié', desc: 'Dépôts SEC Form 10-K, ratios de valorisation et Free Cash Flow.', cat: 'FUNDAMENTALS' },
                    { code: 'BADGE_RISK_MANAGER', moduleId: 'MOD_RISK_STRESS', quizId: 'QUIZ_RISK_STRESS', title: 'Risk Manager Bâle III & XAI', desc: 'Contrôle de la VaR 99%, stress tests bancaires et valeurs SHAP.', cat: 'RISK' },
                    { code: 'BADGE_ACTUARY', moduleId: 'MOD_ACTUARIAL', quizId: 'QUIZ_ACTUARIAL', title: 'Actuaire & Modélisateur Agréé', desc: 'Tarification GLM, simulations Monte Carlo et provisions Chain-Ladder.', cat: 'ACTUARY' },
                    { code: 'BADGE_MASTER_MARKETS', moduleId: null, quizId: null, title: 'Master de Salle de Marché', desc: 'Accréditation Suprême : validation intégrale des 6 spécialisations.', cat: 'EXCELLENCE' },
                  ].map((badgeDef) => {
                    const userBadge = profile?.badges?.find(b => b.badgeCode === badgeDef.code);
                    const isUnlocked = !!userBadge;

                    const targetMod = badgeDef.moduleId ? modules.find(m => m.id === badgeDef.moduleId) : null;
                    const completedInMod = targetMod ? targetMod.lessons.filter(l => isLessonCompleted(l.id)).length : 0;
                    const totalInMod = targetMod ? targetMod.lessons.length : 0;
                    const allModLessonsDone = totalInMod > 0 && completedInMod >= totalInMod;
                    const quizBestScore = badgeDef.quizId ? profile?.quizBestScores?.[badgeDef.quizId] : null;
                    const isQuizDone = badgeDef.quizId ? isQuizPassed(badgeDef.quizId) : false;

                    return (
                      <div
                        key={badgeDef.code}
                        className={`rounded-2xl border p-5 flex flex-col justify-between transition ${
                          isUnlocked
                            ? 'border-amber-500/40 bg-gradient-to-b from-amber-500/10 via-[#0B1220] to-[#070B14] shadow-xl shadow-amber-500/5'
                            : 'border-slate-800 bg-[#0B1220]/70'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between mb-3">
                            <div className={`flex h-11 w-11 items-center justify-center rounded-2xl border ${
                              isUnlocked
                                ? 'border-amber-500/40 bg-amber-500/20 text-amber-400 shadow-inner'
                                : 'border-slate-800 bg-slate-900 text-slate-600'
                            }`}>
                              <Award className="h-6 w-6" />
                            </div>
                            <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${
                              isUnlocked
                                ? 'border-amber-500/40 bg-amber-500/20 text-amber-300'
                                : 'border-slate-700 bg-slate-800/80 text-slate-400'
                            }`}>
                              {isUnlocked ? 'CERTIFIÉ' : 'VERROUILLÉ'}
                            </span>
                          </div>

                          <h4 className={`text-base font-bold mb-1 ${isUnlocked ? 'text-white' : 'text-slate-300'}`}>
                            {badgeDef.title}
                          </h4>
                          <p className="text-xs text-slate-400 leading-relaxed mb-4">
                            {badgeDef.desc}
                          </p>

                          {/* Statut d'avancement pour le déblocage */}
                          {!isUnlocked && badgeDef.moduleId && (
                            <div className="rounded-xl border border-slate-800 bg-[#070B14] p-3 space-y-2 mb-4 text-xs">
                              <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider block">
                                Conditions d'obtention du Certificat :
                              </span>
                              <div className="flex items-center justify-between">
                                <span className="text-slate-300 flex items-center gap-1.5">
                                  {allModLessonsDone ? (
                                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                                  ) : (
                                    <Clock className="h-3.5 w-3.5 text-amber-400" />
                                  )}
                                  Fiches de cours ({completedInMod}/{totalInMod})
                                </span>
                                <span className={`font-mono text-[11px] font-bold ${allModLessonsDone ? 'text-emerald-400' : 'text-amber-400'}`}>
                                  {allModLessonsDone ? 'Validé' : 'Incomplet'}
                                </span>
                              </div>

                              <div className="flex items-center justify-between">
                                <span className="text-slate-300 flex items-center gap-1.5">
                                  {isQuizDone ? (
                                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                                  ) : (
                                    <Clock className="h-3.5 w-3.5 text-amber-400" />
                                  )}
                                  Quiz QCM (Seuil ≥ 75%)
                                </span>
                                <span className={`font-mono text-[11px] font-bold ${isQuizDone ? 'text-emerald-400' : 'text-slate-400'}`}>
                                  {quizBestScore != null ? `${Number(quizBestScore).toFixed(0)}%` : 'À passer'}
                                </span>
                              </div>
                            </div>
                          )}

                          {!isUnlocked && !badgeDef.moduleId && (
                            <div className="rounded-xl border border-slate-800 bg-[#070B14] p-3 text-xs text-slate-400 mb-4">
                              Exige l'obtention des 6 certificats de spécialisation.
                            </div>
                          )}
                        </div>

                        {/* Actions, Récompense Admin & Téléchargement du Certificat PDF */}
                        {isUnlocked ? (
                          <div className="border-t border-slate-800/80 pt-3 mt-2 space-y-2.5">
                            <div className="flex items-center justify-between text-[11px] text-amber-400 font-mono">
                              <span>Certif #{userBadge.certificateId ? userBadge.certificateId.slice(-9) : 'ESPRIT'}</span>
                              <span className="font-bold text-emerald-400">Score: {Number(userBadge.scorePercentage || 100).toFixed(0)}%</span>
                            </div>

                            {userBadge.reward ? (
                              <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3 space-y-1.5 text-[11px]">
                                <div className="flex items-center justify-between">
                                  <span className="font-bold text-emerald-300 flex items-center gap-1">
                                    <Gift className="h-3.5 w-3.5" />
                                    Récompense Admin Reçue
                                  </span>
                                  <span className="font-mono text-[10px] text-emerald-200">
                                    {userBadge.reward.cashBonusAmount > 0 ? `+$${Number(userBadge.reward.cashBonusAmount).toLocaleString()}` : ''}
                                    {userBadge.reward.cashBonusAmount > 0 && userBadge.reward.xpBonusPoints > 0 ? ' · ' : ''}
                                    {userBadge.reward.xpBonusPoints > 0 ? `+${userBadge.reward.xpBonusPoints} XP` : ''}
                                  </span>
                                </div>
                                {userBadge.reward.honorsTitle && (
                                  <div className="text-amber-200 font-medium">🏅 {userBadge.reward.honorsTitle}</div>
                                )}
                                {userBadge.reward.vipPrivilegeLabel && (
                                  <div className="text-sky-200">👑 {userBadge.reward.vipPrivilegeLabel}</div>
                                )}
                                {userBadge.reward.adminNote && (
                                  <p className="text-[10px] text-slate-300 italic border-t border-emerald-500/20 pt-1.5">
                                    « {userBadge.reward.adminNote} »
                                  </p>
                                )}
                              </div>
                            ) : (
                              <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 px-3 py-2 text-[11px] text-amber-200/90 flex items-center gap-2">
                                <Clock className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                                <span>Certification transmise à l'Admin — En attente d'attribution de récompense</span>
                              </div>
                            )}

                            <button
                              onClick={() => {
                                generateCertificatePdf({
                                  badge: userBadge,
                                  userEmail: user?.email || 'etudiant@esprit.tn',
                                });
                                toast.success(
                                  'Certificat PDF Généré !',
                                  `Le certificat officiel pour ${userBadge.title} a été téléchargé avec succès.`
                                );
                              }}
                              className="w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 via-amber-500 to-amber-600 px-4 py-2.5 text-xs font-bold text-black shadow-lg shadow-amber-500/20 hover:brightness-110 transition active:scale-[0.98]"
                            >
                              <Download className="h-4 w-4" />
                              Télécharger mon Certificat (PDF)
                            </button>
                          </div>
                        ) : (
                          <div className="border-t border-slate-800 pt-3 mt-2 text-[11px] text-slate-500 italic text-center">
                            Certificat officiel verrouillé jusqu'à validation complète
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* MODAL DE LECTURE D'UNE LEÇON (COURS COMPLET + VIDÉO + KATEX + PDF) */}
          {/* ========================================================================= */}
          <AnimatePresence>
            {activeLesson && (
              <LessonReaderModal
                lesson={activeLesson}
                parentModule={modules.find((m) => m.id === activeLesson.moduleId) ?? null}
                completed={isLessonCompleted(activeLesson.id)}
                completing={completingLesson}
                onComplete={handleCompleteLesson}
                onClose={() => setActiveLesson(null)}
                onDownloadNotify={(title, message) => toast.success(title, message)}
              />
            )}
          </AnimatePresence>

          </div>
        )}
      </PageTransition>
    </AppShell>
  );
};
