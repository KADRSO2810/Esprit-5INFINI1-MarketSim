import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Swords,
  Bot,
  Trophy,
  History,
  Volume2,
  VolumeX,
  Play,
  Pause,
  Square,
  Share2,
  Copy,
  Check,
  TrendingUp,
  TrendingDown,
  AlertTriangle,
  RotateCcw,
  Sparkles,
  Shield,
  Target,
  Zap,
  X,
  Link,
  Users,
  Trash2,
  AtSign,
} from 'lucide-react';
import { AppShell } from '../components/layout/AppShell';
import { useToast } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import {
  DuelBotProfile,
  DuelMatch,
  DuelPricePoint,
  DuelScenario,
} from '../types/duel';
import { CustomChallenge } from '../types/challenge';
import {
  getDuelScenarios,
  getDuelScenario,
  createAiDuel,
  createFriendDuel,
  submitDuelRun,
  getMyDuels,
  getDuelInvite,
  deleteDuelMatch,
} from '../api/duel';
import { getActiveCustomChallenges } from '../api/challenge';
import { FriendItem, socialApi } from '../api/social';
import { playDuelSfx } from '../utils/duelAudio';

type LobbyTab = 'admin_challenges' | 'history';
type OpponentMode = 'AI' | 'FRIEND';

const AI_LEVEL_OPTIONS: Array<{
  id: DuelBotProfile;
  label: string;
  badge: string;
  desc: string;
  accent: string;
}> = [
  {
    id: 'AI_DEBUTANT',
    label: 'IA Débutant',
    badge: '🟢 Facile',
    desc: 'Réagit avec retard sur croisements simples, sizing prudent.',
    accent: 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300',
  },
  {
    id: 'AI_MOYEN',
    label: 'IA Moyen',
    badge: '🟡 Équilibré',
    desc: 'EMA + filtre RSI, Stop-Loss 4% & Take-Profit disciplinés.',
    accent: 'border-amber-500/50 bg-amber-500/15 text-amber-300',
  },
  {
    id: 'AI_INTERMEDIAIRE',
    label: 'IA Expert Intermédiaire',
    badge: '🔥 Intermédiaire',
    desc: 'Multi-signaux + Trailing Stop à l’aveugle (ne connaît pas le défi et peut perdre).',
    accent: 'border-cyan-400/60 bg-cyan-500/15 text-cyan-200',
  },
];

const formatBotLabel = (profile?: DuelBotProfile | null): string => {
  switch (profile) {
    case 'AI_DEBUTANT':
      return 'IA Débutant';
    case 'AI_MOYEN':
      return 'IA Moyen';
    case 'AI_INTERMEDIAIRE':
      return 'IA Expert Intermédiaire';
    case 'HFT_MOMENTUM':
      return 'Bot Scalper HFT';
    case 'ALPHA_MEAN_REVERSION':
      return 'Bot Alpha Quant';
    case 'CTA_TREND_BREAKOUT':
      return 'Bot CTA Trend';
    default:
      return 'IA Expert Intermédiaire';
  }
};

export const DuelArenaPage: React.FC = () => {
  const { user } = useAuth();
  const toast = useToast();
  const [searchParams] = useSearchParams();
  const inviteTokenParam = searchParams.get('token');

  // Navigation & Tabs (Uniquement Défis de l'Admin & Mes Duels)
  const [activeTab, setActiveTab] = useState<LobbyTab>('admin_challenges');
  const [opponentMode, setOpponentMode] = useState<OpponentMode>('AI');
  const [audioEnabled, setAudioEnabled] = useState<boolean>(true);

  // Scenarios & Difficulty Configuration
  const [scenarios, setScenarios] = useState<DuelScenario[]>([]);
  const [selectedScenario, setSelectedScenario] = useState<DuelScenario | null>(null);
  const [selectedBotProfile, setSelectedBotProfile] = useState<DuelBotProfile>('AI_INTERMEDIAIRE');

  // My Duels, Admin Challenges & Accepted Friends
  const [myDuels, setMyDuels] = useState<DuelMatch[]>([]);
  const [deletingDuelId, setDeletingDuelId] = useState<number | null>(null);
  const [customChallenges, setCustomChallenges] = useState<CustomChallenge[]>([]);
  const [friendsList, setFriendsList] = useState<FriendItem[]>([]);

  // ── IN-GAME COMBAT ENGINE STATE ─────────────────────────────────────────────
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [currentMatch, setCurrentMatch] = useState<DuelMatch | null>(null);
  const [currentStepIndex, setCurrentStepIndex] = useState<number>(0);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(120);

  // Player Trading State (Portefeuille Réel comme dans le Live Trading)
  const [cash, setCash] = useState<number>(50000);
  const [ownedShares, setOwnedShares] = useState<number>(0);
  const [avgBuyPrice, setAvgBuyPrice] = useState<number>(0);
  const [realizedPnl, setRealizedPnl] = useState<number>(0);
  const [orderQuantity, setOrderQuantity] = useState<number>(10);
  const [playerTradesCount, setPlayerTradesCount] = useState<number>(0);
  const [playerEquityCurve, setPlayerEquityCurve] = useState<number[]>([50000]);
  const [playerPeakEquity, setPlayerPeakEquity] = useState<number>(50000);
  const [playerMaxDrawdown, setPlayerMaxDrawdown] = useState<number>(0);

  // Replay Control State (Vitesse & Pause)
  const [replaySpeed, setReplaySpeed] = useState<number>(1);
  const [isPaused, setIsPaused] = useState<boolean>(false);

  // Stop-Loss & Take-Profit State
  const [stopLossPrice, setStopLossPrice] = useState<number | null>(null);
  const [takeProfitPrice, setTakeProfitPrice] = useState<number | null>(null);
  const [lastAutoExitMessage, setLastAutoExitMessage] = useState<string | null>(null);

  // Chart Rendering Mode ('CANDLESTICKS' | 'LINE')
  const [gameplayChartView, setGameplayChartView] = useState<'CANDLESTICKS' | 'LINE'>('CANDLESTICKS');

  // 1v1 Launch Modal State for Challenges
  const [selected1v1Challenge, setSelected1v1Challenge] = useState<CustomChallenge | null>(null);
  const [custom1v1FriendPseudo, setCustom1v1FriendPseudo] = useState<string>('');
  const [custom1v1InviteUrl, setCustom1v1InviteUrl] = useState<string | null>(null);
  const [copiedCustom1v1, setCopiedCustom1v1] = useState<boolean>(false);
  const [copiedWifi1v1, setCopiedWifi1v1] = useState<boolean>(false);
  const [isCreating1v1, setIsCreating1v1] = useState<boolean>(false);

  // Opponent Live Simulation State
  const [botEquityCurve, setBotEquityCurve] = useState<number[]>([50000]);
  const [botMessage, setBotMessage] = useState<string>("🤖 En attente de l'ouverture du marché...");

  // Post-Game Big Reveal Modal
  const [showRevealModal, setShowRevealModal] = useState<boolean>(false);
  const [completedMatchResult, setCompletedMatchResult] = useState<DuelMatch | null>(null);
  const [copiedShareText, setCopiedShareText] = useState<boolean>(false);

  const gameLoopRef = useRef<number | null>(null);

  // ── LOAD INITIAL DATA ───────────────────────────────────────────────────────
  useEffect(() => {
    let isMounted = true;
    const init = async () => {
      try {
        const scList = await getDuelScenarios();
        if (isMounted) {
          setScenarios(scList);
          if (scList.length > 0) {
            setSelectedScenario(scList[0]);
          }
        }

        // Si l'utilisateur est arrivé via un lien d'invitation
        if (inviteTokenParam && isMounted) {
          try {
            const inviteMatch = await getDuelInvite(inviteTokenParam);
            setCurrentMatch(inviteMatch);
            let foundScenario = scList.find((s) => s.id === inviteMatch.scenarioId);
            if (!foundScenario) {
              try {
                foundScenario = await getDuelScenario(inviteMatch.scenarioId);
              } catch (scErr) {
                console.warn('[DUELS] Scénario spécifique non trouvé:', scErr);
              }
            }
            if (foundScenario) {
              setSelectedScenario(foundScenario);
            }
          } catch (e) {
            console.warn('[DUELS] Défi introuvable avec ce token:', e);
          }
        }

        const [my, cChs, friendsOv] = await Promise.all([
          getMyDuels(),
          getActiveCustomChallenges(),
          socialApi.getFriendsOverview().catch(() => null),
        ]);
        if (isMounted) {
          setMyDuels(my);
          setCustomChallenges(cChs);
          if (friendsOv?.friends) {
            setFriendsList(friendsOv.friends);
          }
        }
      } catch (err) {
        console.error('[DUELS] Erreur chargement initial:', err);
      }
    };
    init();
    return () => {
      isMounted = false;
    };
  }, [inviteTokenParam]);

  // Current Price and Trajectory
  const priceTrajectory: DuelPricePoint[] = useMemo(() => {
    return selectedScenario?.priceTrajectory || [];
  }, [selectedScenario]);

  const currentPricePoint: DuelPricePoint | null = useMemo(() => {
    if (!priceTrajectory.length) return null;
    return priceTrajectory[Math.min(currentStepIndex, priceTrajectory.length - 1)];
  }, [priceTrajectory, currentStepIndex]);

  const currentPrice = currentPricePoint ? currentPricePoint.close : 100;

  const initialCapital = useMemo(() => {
    return selectedScenario?.initialCapital || 50000;
  }, [selectedScenario?.initialCapital]);

  // Real-time calculation of player portfolio equity & PnL (Comme en Live Trading)
  const playerUnrealizedPnl = useMemo(() => {
    if (ownedShares <= 0 || avgBuyPrice <= 0) return 0;
    return (currentPrice - avgBuyPrice) * ownedShares;
  }, [ownedShares, avgBuyPrice, currentPrice]);

  const playerUnrealizedPnlPct = useMemo(() => {
    if (ownedShares <= 0 || avgBuyPrice <= 0) return 0;
    return ((currentPrice - avgBuyPrice) / avgBuyPrice) * 100;
  }, [ownedShares, avgBuyPrice, currentPrice]);

  const playerTotalEquity = useMemo(() => {
    return Math.max(0, cash + (ownedShares * currentPrice));
  }, [cash, ownedShares, currentPrice]);

  const playerNetPnl = useMemo(() => {
    return playerTotalEquity - initialCapital;
  }, [playerTotalEquity, initialCapital]);

  const playerRoi = useMemo(() => {
    return initialCapital > 0 ? (playerNetPnl / initialCapital) * 100 : 0;
  }, [playerNetPnl, initialCapital]);

  // Current Opponent Equity
  const opponentCurrentEquity = useMemo(() => {
    const isUserChallenger = currentMatch && user && currentMatch.challengerId === user.id;
    if (currentMatch && !isUserChallenger && currentMatch.challengerEquityCurve && currentMatch.challengerEquityCurve.length > 0) {
      const idx = Math.min(currentStepIndex, currentMatch.challengerEquityCurve.length - 1);
      return currentMatch.challengerEquityCurve[idx];
    }
    if (currentMatch?.opponentEquityCurve && currentMatch.opponentEquityCurve.length > 0) {
      const idx = Math.min(currentStepIndex, currentMatch.opponentEquityCurve.length - 1);
      return currentMatch.opponentEquityCurve[idx];
    }
    if (botEquityCurve.length > 0) {
      const idx = Math.min(currentStepIndex, botEquityCurve.length - 1);
      return botEquityCurve[idx];
    }
    return initialCapital;
  }, [currentMatch, botEquityCurve, currentStepIndex, initialCapital, user]);

  const opponentNetPnl = opponentCurrentEquity - initialCapital;
  const opponentRoi = initialCapital > 0 ? (opponentNetPnl / initialCapital) * 100 : 0;

  // Lead computation
  const leadDiff = playerTotalEquity - opponentCurrentEquity;

  // ── SOUND SFX HELPER ────────────────────────────────────────────────────────
  const playSfx = useCallback(
    (type: Parameters<typeof playDuelSfx>[0]) => {
      playDuelSfx(type, audioEnabled);
    },
    [audioEnabled]
  );

  // ── GAME TICK ENGINE AVEC VITESSE ET MINUTEUR SYNCHRONISÉ ───────────────────
  useEffect(() => {
    if (!isPlaying) return;

    const intervalMs = Math.max(100, Math.floor(1000 / replaySpeed));

    gameLoopRef.current = window.setInterval(() => {
      if (isPaused) return;

      setRemainingSeconds((prevSec) => {
        if (prevSec <= 1) {
          // FIN DU DÉFI AU GONG DU CHRONO
          clearInterval(gameLoopRef.current!);
          endGame();
          return 0;
        }

        const nextSec = prevSec - 1;
        const totalDuration = Math.max(1, selectedScenario?.durationSeconds || 600);
        const elapsedSec = totalDuration - nextSec;

        // Progression fluide et proportionnelle le long de la trajectoire
        const progress = Math.min(1, Math.max(0, elapsedSec / totalDuration));
        const totalSteps = priceTrajectory.length || 80;
        const targetStep = Math.min(totalSteps - 1, Math.floor(progress * totalSteps));

        setCurrentStepIndex((prevStep) => {
          if (targetStep !== prevStep) {
            if (targetStep % 10 === 0) {
              playSfx('tick');
            }
          }
          return targetStep;
        });

        // Mise à jour de la courbe de capital
        setPlayerEquityCurve((curve) => [...curve, Math.round(playerTotalEquity * 100) / 100]);

        // Max drawdown tracking
        if (playerTotalEquity > playerPeakEquity) {
          setPlayerPeakEquity(playerTotalEquity);
        } else if (playerPeakEquity > 0) {
          const dd = (playerPeakEquity - playerTotalEquity) / playerPeakEquity;
          if (dd > playerMaxDrawdown) {
            setPlayerMaxDrawdown(dd);
          }
        }

        // Télémétrie dynamique de l'adversaire
        const botPct = Math.round(progress * 100);
        if (botPct === 15) {
          setBotMessage('🤖 Bot Quant : Momentum détecté, accumulation en cours.');
        } else if (botPct === 45) {
          setBotMessage('🤖 Bot Quant : Hausse de volatilité, resserrement du Stop-Loss.');
        } else if (botPct === 75) {
          setBotMessage('🤖 Bot Quant : Divergence RSI identifiée, prise de bénéfices partielle.');
        } else if (botPct === 90) {
          setBotMessage('🤖 Bot Quant : Clôture défensive avant le gong final.');
        }

        return nextSec;
      });
    }, intervalMs);

    return () => {
      if (gameLoopRef.current) clearInterval(gameLoopRef.current);
    };
  }, [
    isPlaying,
    isPaused,
    replaySpeed,
    selectedScenario?.durationSeconds,
    priceTrajectory.length,
    playerTotalEquity,
    playerPeakEquity,
    playerMaxDrawdown,
    playSfx,
  ]);

  // ── AUTOMATED STOP-LOSS & TAKE-PROFIT TRIGGER ENGINE ────────────────────────
  useEffect(() => {
    if (!isPlaying || ownedShares <= 0 || !currentPricePoint) return;

    const candle = currentPricePoint;

    // 1. Déclenchement du STOP LOSS (en cas de baisse du cours sous le niveau de SL)
    if (stopLossPrice !== null && (candle.low <= stopLossPrice || candle.close <= stopLossPrice)) {
      playSfx('defeat');
      const exitPrice = stopLossPrice;
      const proceeds = ownedShares * exitPrice;
      const tradePnl = (exitPrice - avgBuyPrice) * ownedShares;
      const qtySold = ownedShares;
      setCash((c) => c + proceeds);
      setRealizedPnl((r) => r + tradePnl);
      setOwnedShares(0);
      setAvgBuyPrice(0);
      setStopLossPrice(null);
      setTakeProfitPrice(null);
      setPlayerTradesCount((t) => t + 1);
      setLastAutoExitMessage(
        `🛡️ Stop-Loss Exécuté à $${exitPrice.toFixed(2)} : ${qtySold} actions vendues (${tradePnl >= 0 ? '+' : ''}$${tradePnl.toFixed(2)})`
      );
      return;
    }

    // 2. Déclenchement du TAKE PROFIT (en cas de hausse du cours au-dessus du TP)
    if (takeProfitPrice !== null && (candle.high >= takeProfitPrice || candle.close >= takeProfitPrice)) {
      playSfx('victory');
      const exitPrice = takeProfitPrice;
      const proceeds = ownedShares * exitPrice;
      const tradePnl = (exitPrice - avgBuyPrice) * ownedShares;
      const qtySold = ownedShares;
      setCash((c) => c + proceeds);
      setRealizedPnl((r) => r + tradePnl);
      setOwnedShares(0);
      setAvgBuyPrice(0);
      setStopLossPrice(null);
      setTakeProfitPrice(null);
      setPlayerTradesCount((t) => t + 1);
      setLastAutoExitMessage(
        `🎯 Take-Profit Exécuté à $${exitPrice.toFixed(2)} : ${qtySold} actions vendues (+${tradePnl.toFixed(2)}$) !`
      );
      return;
    }
  }, [
    currentStepIndex,
    isPlaying,
    ownedShares,
    avgBuyPrice,
    stopLossPrice,
    takeProfitPrice,
    currentPricePoint,
    playSfx,
  ]);

  // Quick SL / TP preset percentages calculés sur le PRU (Prix Moyen d'achat)
  const setSlPresetPct = (pct: number) => {
    const base = avgBuyPrice > 0 ? avgBuyPrice : currentPrice;
    const target = Math.round(base * (1 - pct / 100) * 100) / 100;
    setStopLossPrice(target);
  };

  const setTpPresetPct = (pct: number) => {
    const base = avgBuyPrice > 0 ? avgBuyPrice : currentPrice;
    const target = Math.round(base * (1 + pct / 100) * 100) / 100;
    setTakeProfitPrice(target);
  };

  // ── PLAYER REAL TRADING ACTIONS (PAS DE PRÉDICTION CFD, ACHAT/VENTE RÉEL D'ACTIONS) ──
  const handleBuyShares = (qty: number) => {
    if (!isPlaying || !currentPricePoint || qty <= 0) return;
    const cost = qty * currentPrice;
    if (cost > cash) {
      alert(`Fonds insuffisants : l'achat de ${qty} actions requiert $${cost.toFixed(2)}, or votre solde est de $${cash.toFixed(2)}.`);
      return;
    }
    playSfx('order_buy');
    const newShares = ownedShares + qty;
    const newAvgPrice = ((ownedShares * avgBuyPrice) + cost) / newShares;
    setCash((c) => Math.max(0, c - cost));
    setOwnedShares(newShares);
    setAvgBuyPrice(newAvgPrice);
    setPlayerTradesCount((t) => t + 1);
  };

  const handleSellShares = (qty: number) => {
    if (!isPlaying || !currentPricePoint || qty <= 0 || ownedShares <= 0) return;
    const qtyToSell = Math.min(ownedShares, qty);
    playSfx('order_sell');
    const revenue = qtyToSell * currentPrice;
    const tradePnl = (currentPrice - avgBuyPrice) * qtyToSell;
    setCash((c) => c + revenue);
    setRealizedPnl((r) => r + tradePnl);
    const remaining = ownedShares - qtyToSell;
    setOwnedShares(remaining);
    if (remaining === 0) {
      setAvgBuyPrice(0);
      setStopLossPrice(null);
      setTakeProfitPrice(null);
    }
    setPlayerTradesCount((t) => t + 1);
  };

  const handleCloseAllShares = () => {
    if (!isPlaying || ownedShares <= 0) return;
    handleSellShares(ownedShares);
  };

  const buildScenarioFromCustomChallenge = (challenge: CustomChallenge): DuelScenario => {
    const durSec = challenge.durationMinutes * 60;
    // Normalisation OHLC garantie : open[i] = close[i-1] pour afficher les bougies ROUGES aux chutes et VERTES aux hausses
    let prevClose = challenge.initialPrice || challenge.trajectory?.[0]?.open || 100;
    const normalizedTrajectory: DuelPricePoint[] = (challenge.trajectory || []).map((pt, idx) => {
      const close = Number(pt.close ?? prevClose);
      const open = idx === 0 && pt.open != null ? Number(pt.open) : prevClose;
      const high = Math.max(Number(pt.high ?? close), open, close);
      const low = Math.min(Number(pt.low ?? close), open, close);
      prevClose = close;
      return {
        ...pt,
        step: pt.step ?? idx + 1,
        open: Math.round(open * 100) / 100,
        high: Math.round(high * 100) / 100,
        low: Math.round(low * 100) / 100,
        close: Math.round(close * 100) / 100,
      };
    });

    return {
      id: `CUSTOM_${challenge.id}`,
      codeName: `DÉFI MYSTÈRE : ${challenge.assetName}`,
      category: challenge.category,
      difficulty: challenge.durationMinutes >= 20 ? 'HARD' : 'NORMAL',
      description: "🔒 Données réelles masquées. Tradez selon vos réflexes et l'analyse technique des chandeliers.",
      durationSeconds: durSec,
      initialCapital: challenge.initialCapital || 50000,
      priceTrajectory: normalizedTrajectory,
      realAssetSymbol: challenge.assetSymbol,
      realAssetName: challenge.assetName,
      realPeriod: `Challenge de ${challenge.durationMinutes} Minutes`,
      historicalContext: challenge.description || `Défi officiel créé sur-mesure par l'administrateur (${challenge.creatorName || 'Admin'}).`,
    };
  };

  // LANCEMENT IMMÉDIAT CONTRE L'IA (Débutant / Moyen / Expert Intermédiaire)
  const handleLaunchSoloChallenge = async (challenge: CustomChallenge, levelOverride?: DuelBotProfile) => {
    const sc = buildScenarioFromCustomChallenge(challenge);
    const chosenLevel = levelOverride || selectedBotProfile || 'AI_INTERMEDIAIRE';
    setSelectedBotProfile(chosenLevel);
    setSelectedScenario(sc);
    setOpponentMode('AI');
    setSelected1v1Challenge(null);

    const startingCapital = challenge.initialCapital || 50000;
    setCash(startingCapital);
    setOwnedShares(0);
    setAvgBuyPrice(0);
    setRealizedPnl(0);
    setOrderQuantity(10);
    setStopLossPrice(null);
    setTakeProfitPrice(null);
    setLastAutoExitMessage(null);
    setPlayerTradesCount(0);
    setPlayerEquityCurve([startingCapital]);
    setPlayerPeakEquity(startingCapital);
    setPlayerMaxDrawdown(0);
    setBotEquityCurve([startingCapital]);
    setCurrentStepIndex(0);
    setRemainingSeconds(sc.durationSeconds || 600);
    setReplaySpeed(1);
    setIsPaused(false);
    setShowRevealModal(false);

    // Démarre la partie immédiatement !
    setIsPlaying(true);
    playSfx('countdown');

    try {
      const match = await createAiDuel({
        scenarioId: sc.id,
        botProfile: chosenLevel,
      });
      setCurrentMatch(match);
      if (match.opponentEquityCurve && match.opponentEquityCurve.length > 0) {
        setBotEquityCurve(match.opponentEquityCurve);
      }
      getMyDuels().then(setMyDuels).catch(() => {});
    } catch (err) {
      console.warn('[DUELS] Match IA local créé:', err);
    }
  };

  // OUVERTURE DU MODAL DUEL 1V1 (Défier l'IA à 3 niveaux ou Inviter un Ami par @pseudo)
  const handleOpen1v1Modal = (challenge: CustomChallenge) => {
    setSelected1v1Challenge(challenge);
    setCustom1v1FriendPseudo('');
    setCustom1v1InviteUrl(null);
    setCopiedCustom1v1(false);
  };

  // SUPPRESSION D'UN DUEL DANS "MES DUELS"
  const handleDeleteDuel = async (matchId: number) => {
    try {
      setDeletingDuelId(matchId);
      await deleteDuelMatch(matchId);
      setMyDuels((prev) => prev.filter((d) => d.id !== matchId));
      toast.success('Duel supprimé', 'Le match a été retiré définitivement de votre historique.');
    } catch (err: any) {
      toast.error('Suppression impossible', err?.response?.data?.message || err?.message || 'Erreur réseau');
    } finally {
      setDeletingDuelId(null);
    }
  };

  // GÉNÉRATION DU LIEN DE DUEL 1V1 AVEC UN AMI (PAR @PSEUDO OU LIEN LIBRE)
  const handleCreate1v1FriendInvite = async (pseudoOverride?: string) => {
    if (!selected1v1Challenge) return;
    try {
      setIsCreating1v1(true);
      const sc = buildScenarioFromCustomChallenge(selected1v1Challenge);
      setSelectedScenario(sc);

      const rawInput = (pseudoOverride ?? custom1v1FriendPseudo).trim();
      const payload = rawInput
        ? rawInput.includes('@') && rawInput.includes('.') && !rawInput.startsWith('@')
          ? { friendEmail: rawInput, scenarioId: sc.id }
          : { friendPseudo: rawInput.replace(/^@/, ''), scenarioId: sc.id }
        : { friendEmail: `ami_${Date.now()}@marketsim.local`, scenarioId: sc.id };

      const match = await createFriendDuel(payload);

      setCurrentMatch(match);
      const inviteUrl = `${window.location.origin}/app/duels?token=${match.inviteToken}`;
      setCustom1v1InviteUrl(inviteUrl);
      if (rawInput) {
        toast.success(
          'Invitation 1v1 envoyée !',
          `Votre défi contre ${match.opponentName || rawInput} est prêt (notifié dans la messagerie si vous êtes amis).`
        );
      }

      try {
        const updated = await getMyDuels();
        setMyDuels(updated);
      } catch (e) {}
    } catch (err: any) {
      toast.error(
        'Invitation impossible',
        err?.response?.data?.message || err?.message || 'Vérifiez le pseudo saisi.'
      );
    } finally {
      setIsCreating1v1(false);
    }
  };

  // REJOINDRE IMMÉDIATEMENT LE ROUND 1V1 EN ATTENDANT L'AMI
  const handleStart1v1ChallengerRound = () => {
    if (!selected1v1Challenge) return;
    const startingCapital = selected1v1Challenge.initialCapital || 50000;
    const durSec = selected1v1Challenge.durationMinutes * 60;

    setCash(startingCapital);
    setOwnedShares(0);
    setAvgBuyPrice(0);
    setRealizedPnl(0);
    setOrderQuantity(10);
    setStopLossPrice(null);
    setTakeProfitPrice(null);
    setLastAutoExitMessage(null);
    setPlayerTradesCount(0);
    setPlayerEquityCurve([startingCapital]);
    setPlayerPeakEquity(startingCapital);
    setPlayerMaxDrawdown(0);
    setCurrentStepIndex(0);
    setRemainingSeconds(durSec);
    setReplaySpeed(1);
    setIsPaused(false);
    setShowRevealModal(false);
    setSelected1v1Challenge(null);

    setIsPlaying(true);
    playSfx('countdown');
  };

  // ── REJOINDRE LE MATCH EN TANT QU'INVITÉ (1-CLIC) ───────────────────────────
  const handleStartInvitedDuel = () => {
    if (!selectedScenario && !currentMatch) return;
    const startingCapital = selectedScenario?.initialCapital || currentMatch?.initialCapital || 50000;
    const durSec = selectedScenario?.durationSeconds || 600;

    setCash(startingCapital);
    setOwnedShares(0);
    setAvgBuyPrice(0);
    setRealizedPnl(0);
    setOrderQuantity(10);
    setStopLossPrice(null);
    setTakeProfitPrice(null);
    setLastAutoExitMessage(null);
    setPlayerTradesCount(0);
    setPlayerEquityCurve([startingCapital]);
    setPlayerPeakEquity(startingCapital);
    setPlayerMaxDrawdown(0);
    setCurrentStepIndex(0);
    setRemainingSeconds(durSec);
    setReplaySpeed(1);
    setIsPaused(false);
    setShowRevealModal(false);

    // Si le challenger a déjà joué son round, injecter sa courbe pour le combat en direct
    if (currentMatch?.challengerEquityCurve && currentMatch.challengerEquityCurve.length > 0) {
      setBotEquityCurve(currentMatch.challengerEquityCurve);
    } else {
      setBotEquityCurve([startingCapital]);
    }

    setIsPlaying(true);
    playSfx('countdown');
  };

  // ── END GAME & THE BIG REVEAL ───────────────────────────────────────────────
  const endGame = async () => {
    setIsPlaying(false);
    if (gameLoopRef.current) clearInterval(gameLoopRef.current);

    // Clôture finale automatique des actions restantes au prix de la dernière bougie
    let finalCash = cash;
    let finalRealized = realizedPnl;
    if (ownedShares > 0 && currentPricePoint) {
      const exitP = currentPricePoint.close;
      const proceeds = ownedShares * exitP;
      const tradePnl = (exitP - avgBuyPrice) * ownedShares;
      finalCash += proceeds;
      finalRealized += tradePnl;
      setCash(finalCash);
      setRealizedPnl(finalRealized);
      setOwnedShares(0);
      setAvgBuyPrice(0);
    }

    const initCap = selectedScenario?.initialCapital || 50000;
    const finalTotalEquity = finalCash;
    const finalPnl = finalTotalEquity - initCap;
    const finalRoi = (finalPnl / initCap) * 100;
    const finalCurve = [...playerEquityCurve, finalTotalEquity];

    const isWin = finalTotalEquity >= opponentCurrentEquity;
    if (isWin) {
      playSfx('victory');
    } else {
      playSfx('defeat');
    }

    const scenarioSymbol = selectedScenario?.realAssetSymbol || 'ACTIF X';
    const scenarioName = selectedScenario?.realAssetName || selectedScenario?.codeName || 'Scénario Officiel';
    const scenarioPeriod = selectedScenario?.realPeriod || 'Challenge Officiel';
    const scenarioContext =
      selectedScenario?.historicalContext ||
      selectedScenario?.description ||
      "Défi officiel créé sur-mesure par l'administrateur.";

    try {
      const matchResult = await submitDuelRun({
        matchId: currentMatch?.id,
        inviteToken: currentMatch?.inviteToken || inviteTokenParam || undefined,
        netPnl: Math.round(finalPnl * 100) / 100,
        returnPct: Math.round(finalRoi * 100) / 100,
        maxDrawdownPct: Math.round(playerMaxDrawdown * 10000) / 10000,
        tradesCount: playerTradesCount,
        equityCurve: finalCurve,
      });

      // Enrichissement garanti avec les métadonnées du scénario de l'admin
      matchResult.realAssetSymbol = matchResult.realAssetSymbol || scenarioSymbol;
      matchResult.realAssetName = matchResult.realAssetName || scenarioName;
      matchResult.realPeriod = matchResult.realPeriod || scenarioPeriod;
      matchResult.historicalContext = matchResult.historicalContext || scenarioContext;

      setCompletedMatchResult(matchResult);
      getMyDuels().then(setMyDuels).catch(() => {});
    } catch (e) {
      console.warn('[DUELS] Soumission backend échouée, fallback calcul local:', e);
      // Fallback local visual match result
      const mockResult: DuelMatch = {
        id: currentMatch?.id || 999,
        challengerId: user?.id || 1,
        challengerName: user?.pseudo ? `@${user.pseudo}` : user?.email?.split('@')[0] || 'Vous',
        opponentType: opponentMode === 'AI' ? 'AI_QUANT' : 'HUMAN',
        opponentName: opponentMode === 'AI' ? formatBotLabel(selectedBotProfile) : currentMatch?.opponentName || 'Ami Invité',
        scenarioId: selectedScenario?.id || 'CUSTOM_1',
        scenarioTitle: selectedScenario?.codeName || 'ACTIF MYSTÈRE',
        status: 'COMPLETED',
        inviteToken: 'mock_token',
        inviteUrl: '',
        initialCapital: initCap,
        challengerPnl: finalPnl,
        challengerRoi: finalRoi,
        challengerScore: Math.round(finalPnl * 1.5 + 1000),
        challengerTrades: playerTradesCount,
        opponentPnl: opponentNetPnl,
        opponentRoi: opponentRoi,
        opponentScore: Math.round(opponentNetPnl * 1.5 + 950),
        opponentTrades: 6,
        winnerRole: isWin ? 'CHALLENGER' : 'OPPONENT',
        winnerName: isWin ? 'Vous' : formatBotLabel(selectedBotProfile),
        createdAt: new Date().toISOString(),
        completedAt: new Date().toISOString(),
        realAssetSymbol: scenarioSymbol,
        realAssetName: scenarioName,
        realPeriod: scenarioPeriod,
        historicalContext: scenarioContext,
      };
      setCompletedMatchResult(mockResult);
    }

    setShowRevealModal(true);
  };

  const copyShareDuelResult = () => {
    if (!completedMatchResult) return;
    const isWin = completedMatchResult.winnerRole === 'CHALLENGER';
    const text = `🏆 ESPRIT Market Simulator - DUEL 1v1 BLIND REPLAY\n${isWin ? 'Victoire Écrasante' : 'Duel Épique'} sur l'actif ${completedMatchResult.realAssetName || 'Mystère'} !\nMon PnL : $${completedMatchResult.challengerPnl?.toLocaleString()} (${completedMatchResult.challengerRoi?.toFixed(2)}%)\nScore : ${completedMatchResult.challengerScore} pts.\nPrêt à me défier ? Rejoins l'arène !`;
    navigator.clipboard.writeText(text);
    setCopiedShareText(true);
    setTimeout(() => setCopiedShareText(false), 2500);
  };

  // ── SVG CHART SCALING HELPERS (AXE DES PRIX & AXE DU TEMPS RÉEL) ────────────
  const chartSlices = useMemo(() => {
    const visiblePoints = priceTrajectory.slice(0, Math.max(1, currentStepIndex + 1));
    if (visiblePoints.length === 0) return { minP: 0, maxP: 100, range: 100, points: [] };

    let min = Infinity;
    let max = -Infinity;
    const dataset = priceTrajectory.length > 0 ? priceTrajectory : visiblePoints;
    for (const p of dataset) {
      if (p.low < min) min = p.low;
      if (p.high > max) max = p.high;
    }
    const padding = (max - min) * 0.08 || 2;
    const minP = Math.max(0.1, min - padding);
    const maxP = max + padding;
    const range = maxP - minP || 1;
    return {
      minP,
      maxP,
      range,
      points: visiblePoints,
    };
  }, [priceTrajectory, currentStepIndex]);

  // 5 Paliers de Prix Réguliers pour l'Axe Y (Vertical Droite)
  const priceScaleTicks = useMemo(() => {
    const min = chartSlices.minP;
    const range = chartSlices.range;
    return [0, 0.25, 0.5, 0.75, 1.0].map((ratio) => {
      const price = min + range * ratio;
      const y = 195 - ratio * 180;
      return { ratio, price, y };
    });
  }, [chartSlices.minP, chartSlices.range]);

  // 5 Jalons Temporels pour l'Axe X (Horizontal Bas)
  const timeScaleTicks = useMemo(() => {
    const durSec = selectedScenario?.durationSeconds || 600;
    return [0, 0.25, 0.5, 0.75, 1.0].map((ratio) => {
      const x = 15 + ratio * 610;
      const sec = Math.round(ratio * durSec);
      const m = Math.floor(sec / 60);
      const s = sec % 60;
      const label = `${m}:${s < 10 ? '0' : ''}${s}`;
      return { ratio, x, label };
    });
  }, [selectedScenario?.durationSeconds]);

  return (
    <AppShell
      title="Duels 1v1 Blind Replay"
      section="E-Sport & Défis"
      badge="LIVE 1v1"
    >
      <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans select-none pb-12">
        {/* TOP BAR / HEADER */}
        <header className="border-b border-slate-800/80 bg-slate-900/60 backdrop-blur-md px-6 py-4 flex flex-wrap items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-cyan-500 to-blue-600 flex items-center justify-center shadow-lg shadow-cyan-500/20">
              <Swords className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
                  Duels 1v1 <span className="text-cyan-400">Blind Market Replay</span>
                </h1>
                <span className="text-xs px-2.5 py-0.5 rounded-full bg-cyan-500/10 border border-cyan-500/30 text-cyan-300 font-mono">
                  LIVE E-SPORT 2026
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Défis Officiels de l'Admin contre IA (Débutant / Moyen / Intermédiaire) ou Amis par @pseudo
              </p>
            </div>
          </div>

          {/* Navigation Tabs (Uniquement Défis de l'Admin & Mes Duels) */}
          {!isPlaying && (
            <div className="flex items-center bg-slate-900 border border-slate-800 rounded-xl p-1 gap-1">
              <button
                onClick={() => setActiveTab('admin_challenges')}
                className={`flex items-center gap-2 px-4 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  activeTab === 'admin_challenges'
                    ? 'bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5 text-purple-300" />
                Défis de l'Admin ({customChallenges.length})
              </button>
              <button
                onClick={() => setActiveTab('history')}
                className={`flex items-center gap-2 px-4 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  activeTab === 'history'
                    ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <History className="w-3.5 h-3.5" />
                Mes Duels ({myDuels.length})
              </button>
            </div>
          )}

          {/* Right quick tools */}
          <div className="flex items-center gap-3">
            <button
              onClick={() => setAudioEnabled(!audioEnabled)}
              title={audioEnabled ? 'Désactiver effets sonores' : 'Activer effets sonores'}
              className="p-2 rounded-xl bg-slate-800/80 hover:bg-slate-700/80 text-slate-300 border border-slate-700/60 transition-colors"
            >
              {audioEnabled ? <Volume2 className="w-4 h-4 text-cyan-400" /> : <VolumeX className="w-4 h-4 text-slate-500" />}
            </button>
          </div>
        </header>

        {/* ── MAIN CONTENT SWITCH ──────────────────────────────────────────────── */}
        <main className="flex-1 p-6 max-w-7xl w-full mx-auto">
          {/* BANNIÈRE D'INVITATION DUEL 1V1 (QUAND ON ARRIVE AVEC UN TOKEN) */}
          {!isPlaying && inviteTokenParam && currentMatch && (
            <div className="mb-6 relative overflow-hidden rounded-3xl border-2 border-cyan-500/80 bg-gradient-to-r from-cyan-950/90 via-slate-900 to-indigo-950/90 p-6 shadow-2xl shadow-cyan-500/20 animate-fadeIn">
              <div className="flex flex-col md:flex-row items-center justify-between gap-5">
                <div className="flex items-center gap-4">
                  <div className="w-14 h-14 rounded-2xl bg-cyan-500/20 border border-cyan-400 flex items-center justify-center text-cyan-300 shadow-inner">
                    <Swords className="w-8 h-8" />
                  </div>
                  <div>
                    <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 font-mono text-xs font-bold mb-1 border border-cyan-500/40">
                      ⚔️ INVITATION AU DUEL 1V1 REÇUE
                    </div>
                    <h2 className="text-xl font-black text-white tracking-tight">
                      {currentMatch.challengerName || 'Votre ami'} vous défie en direct !
                    </h2>
                    <p className="text-xs text-slate-300 mt-1">
                      Scénario : <strong className="text-cyan-300 font-mono">{selectedScenario?.codeName || currentMatch.scenarioTitle}</strong> • 
                      Capital Initial : <strong className="text-white">${(selectedScenario?.initialCapital || currentMatch.initialCapital || 50000).toLocaleString()}</strong> • 
                      Durée : <strong className="text-amber-400 font-mono">{selectedScenario?.durationSeconds ? Math.round(selectedScenario.durationSeconds / 60) : 10} min</strong>
                    </p>
                  </div>
                </div>

                <button
                  onClick={handleStartInvitedDuel}
                  className="w-full md:w-auto px-8 py-4 bg-gradient-to-r from-cyan-500 via-blue-600 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 text-white font-extrabold text-sm rounded-2xl shadow-xl shadow-cyan-500/30 flex items-center justify-center gap-2.5 active:scale-95 transition-all shrink-0"
                >
                  <Play className="w-5 h-5 fill-current" />
                  ACCEPTER LE DÉFI & COMMENCER LE MATCH
                </button>
              </div>
            </div>
          )}

          {isPlaying ? (
            /* ─────────────────────────────────────────────────────────────────── */
            /* 1. DUEL IN-COMBAT LIVE ARENA (SCREEN ACTIVE)                        */
            /* ─────────────────────────────────────────────────────────────────── */
            <div className="space-y-6 animate-fadeIn">
              {/* HUD SPLIT BAR : PLAYER VS OPPONENT */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center bg-slate-900/90 border border-slate-800 rounded-2xl p-4 shadow-xl">
                {/* PLAYER 1 (YOU) */}
                <div className="md:col-span-5 flex items-center gap-4 bg-slate-950/60 border border-cyan-500/30 rounded-xl p-3.5">
                  <div className="w-12 h-12 rounded-xl bg-cyan-500/20 border border-cyan-400/40 flex items-center justify-center font-bold text-cyan-300">
                    VOUS
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center justify-between">
                      <span className="text-xs uppercase font-semibold text-cyan-400 tracking-wider">Trader Humain</span>
                      <span className={`text-xs font-mono font-bold ${playerNetPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {playerRoi >= 0 ? '+' : ''}{playerRoi.toFixed(2)}%
                      </span>
                    </div>
                    <div className="text-xl font-bold font-mono text-white tracking-tight">
                      ${playerTotalEquity.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </div>
                    <div className="text-xs text-slate-400 flex items-center gap-2 mt-0.5">
                      <span>PnL: <b className={playerNetPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}>${playerNetPnl >= 0 ? '+' : ''}{playerNetPnl.toFixed(2)}</b></span>
                      <span>•</span>
                      <span>Trades: <b>{playerTradesCount}</b></span>
                    </div>
                  </div>
                </div>

                {/* CENTER TIME, CONTROLS & LEAD GAUGE */}
                <div className="md:col-span-2 flex flex-col items-center justify-center text-center space-y-2">
                  <div className="flex items-center gap-2">
                    <span className="text-3xl font-black font-mono tracking-tight text-white">
                      {Math.floor(remainingSeconds / 60)}:{(remainingSeconds % 60).toString().padStart(2, '0')}
                    </span>
                    <button
                      type="button"
                      onClick={() => setIsPaused(!isPaused)}
                      title={isPaused ? "Reprendre le marché" : "Mettre en pause"}
                      className={`p-1.5 rounded-lg border text-xs font-bold transition-all ${
                        isPaused
                          ? "bg-amber-500 text-slate-950 border-amber-400 animate-pulse"
                          : "bg-slate-800 text-slate-300 border-slate-700 hover:text-white"
                      }`}
                    >
                      {isPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                    </button>
                  </div>

                  {/* REPLAY SPEED SELECTOR */}
                  <div className="flex items-center gap-1 bg-slate-950/80 p-1 rounded-lg border border-slate-800">
                    {[1, 2, 5, 10].map((spd) => (
                      <button
                        key={spd}
                        type="button"
                        onClick={() => setReplaySpeed(spd)}
                        className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold transition-all ${
                          replaySpeed === spd
                            ? "bg-cyan-500 text-slate-950 font-black shadow-sm"
                            : "text-slate-400 hover:text-white"
                        }`}
                        title={`Accélérer la simulation à ${spd}x`}
                      >
                        {spd}x
                      </button>
                    ))}
                  </div>

                  <div className="w-full bg-slate-800 rounded-full h-1.5 overflow-hidden">
                    <div
                      className="bg-gradient-to-r from-cyan-400 to-blue-500 h-full transition-all duration-300"
                      style={{
                        width: `${Math.min(
                          100,
                          Math.max(
                            0,
                            (remainingSeconds / Math.max(1, selectedScenario?.durationSeconds || 600)) * 100
                          )
                        )}%`,
                      }}
                    />
                  </div>

                  <div className="flex items-center justify-between w-full text-[10px] text-slate-400 font-mono">
                    <span>
                      {leadDiff > 0 ? (
                        <span className="text-emerald-400 font-bold flex items-center gap-0.5">
                          <TrendingUp className="w-3 h-3" /> +${leadDiff.toFixed(0)}
                        </span>
                      ) : leadDiff < 0 ? (
                        <span className="text-rose-400 font-bold flex items-center gap-0.5">
                          <TrendingDown className="w-3 h-3" /> -${Math.abs(leadDiff).toFixed(0)}
                        </span>
                      ) : (
                        <span className="text-amber-400 font-bold">Égalité</span>
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={endGame}
                      className="text-slate-400 hover:text-rose-300 flex items-center gap-0.5 px-1 rounded bg-slate-800/80 border border-slate-700/80 text-[10px] transition-all"
                      title="Clôturer le défi immédiatement et valider le score final"
                    >
                      <Square className="w-2.5 h-2.5 fill-current" /> Finir
                    </button>
                  </div>
                </div>

                {/* OPPONENT (BOT OU AMI) */}
                <div className="md:col-span-5 flex items-center gap-4 bg-slate-950/60 border border-purple-500/30 rounded-xl p-3.5">
                  <div className="w-12 h-12 rounded-xl bg-purple-500/20 border border-purple-400/40 flex items-center justify-center font-bold text-purple-300">
                    {currentMatch?.opponentType === 'AI_QUANT' ? <Bot className="w-6 h-6" /> : 'AMI'}
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center justify-between">
                      <span className="text-xs uppercase font-semibold text-purple-400 tracking-wider">
                        {currentMatch?.opponentType === 'AI_QUANT'
                          ? formatBotLabel(currentMatch?.botProfile || selectedBotProfile)
                          : currentMatch?.opponentName || currentMatch?.opponentEmail || 'Adversaire'}
                      </span>
                      <span className={`text-xs font-mono font-bold ${opponentNetPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {opponentRoi >= 0 ? '+' : ''}{opponentRoi.toFixed(2)}%
                      </span>
                    </div>
                    <div className="text-xl font-bold font-mono text-white tracking-tight">
                      ${opponentCurrentEquity.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </div>
                    <div className="text-xs text-slate-400 flex items-center gap-2 mt-0.5">
                      <span>PnL: <b className={opponentNetPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}>${opponentNetPnl >= 0 ? '+' : ''}{opponentNetPnl.toFixed(2)}</b></span>
                      <span>•</span>
                      <span>Algorithme: <b>Actif</b></span>
                    </div>
                  </div>
                </div>
              </div>

              {/* BOT LIVE TELEMETRY TICKER */}
              <div className="bg-slate-900/60 border border-slate-800 rounded-xl px-4 py-2.5 flex items-center justify-between text-xs text-slate-300">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-cyan-400 animate-ping" />
                  <span className="text-slate-400">Flux Quantique :</span>
                  <span className="font-mono text-cyan-300">{botMessage}</span>
                </div>
                {currentPricePoint?.hint && (
                  <div className="text-amber-400 flex items-center gap-1 font-semibold animate-pulse">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    {currentPricePoint.hint}
                  </div>
                )}
              </div>

              {/* AUTO-TRIGGER NOTIFICATION BANNER (STOP-LOSS / TAKE-PROFIT) */}
              {lastAutoExitMessage && (
                <div className="bg-gradient-to-r from-amber-950/80 via-slate-900 to-amber-950/80 border border-amber-500/40 rounded-xl px-4 py-3 flex items-center justify-between text-xs text-amber-200 animate-fadeIn shadow-lg">
                  <div className="flex items-center gap-2 font-mono font-bold">
                    <span>⚡ EXÉCUTION AUTOMATIQUE :</span>
                    <span className="text-white">{lastAutoExitMessage}</span>
                  </div>
                  <button
                    onClick={() => setLastAutoExitMessage(null)}
                    className="text-slate-400 hover:text-white p-1"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* MAIN TRADING ENGINE & CHARTS */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* LEFT & CENTER : BLIND CANDLESTICK / PRICE SVG CHART (8 COLS) */}
                <div className="lg:col-span-8 bg-slate-900/90 border border-slate-800 rounded-2xl p-5 shadow-xl flex flex-col justify-between">
                  <div className="flex items-center justify-between pb-3 border-b border-slate-800">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-white font-mono tracking-wider">
                        {selectedScenario?.codeName || 'ACTIF MYSTÈRE : DELTA-9'}
                      </span>
                      <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-400 font-mono">
                        ÉCHELLE TEMPORELLE BLIND
                      </span>
                    </div>

                    <div className="flex items-center gap-4">
                      {/* VIEW TOGGLE */}
                      <div className="flex items-center bg-slate-950 p-1 rounded-xl border border-slate-800 gap-1">
                        <button
                          type="button"
                          onClick={() => setGameplayChartView('CANDLESTICKS')}
                          className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all ${
                            gameplayChartView === 'CANDLESTICKS'
                              ? 'bg-cyan-600 text-white shadow-sm'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          🕯️ Chandeliers (OHLC)
                        </button>
                        <button
                          type="button"
                          onClick={() => setGameplayChartView('LINE')}
                          className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all ${
                            gameplayChartView === 'LINE'
                              ? 'bg-cyan-600 text-white shadow-sm'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          📈 Ligne
                        </button>
                      </div>

                      <div className="text-right">
                        <div className="text-xl font-black font-mono text-white">
                          ${currentPrice.toFixed(2)}
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono">
                          Vol: {currentPricePoint?.volume.toLocaleString() || '---'}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* SVG PRICE ACTION GRAPH AVEC AXE DES PRIX & AXE DU TEMPS */}
                  <div className="h-72 w-full my-4 relative bg-slate-950/80 rounded-xl p-3 border border-slate-800/80 overflow-hidden flex flex-col justify-between">
                    <svg className="w-full h-52" viewBox="0 0 720 230" preserveAspectRatio="none">
                      <defs>
                        <linearGradient id="blindAreaGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#06b6d4" stopOpacity="0.35" />
                          <stop offset="100%" stopColor="#06b6d4" stopOpacity="0.0" />
                        </linearGradient>
                      </defs>

                      {/* 1. HORIZONTAL PRICE GRID LINES & Y-AXIS TICKS */}
                      {priceScaleTicks.map((t) => (
                        <g key={t.ratio}>
                          <line x1="15" y1={t.y} x2="625" y2={t.y} stroke="#1e293b" strokeWidth="0.8" strokeDasharray="3 3" />
                          <text x="632" y={t.y + 3.5} fill="#94a3b8" fontSize="10" fontFamily="monospace" fontWeight="600">
                            ${t.price.toFixed(2)}
                          </text>
                        </g>
                      ))}

                      {/* 2. VERTICAL TIME GRID LINES & X-AXIS TICKS */}
                      {timeScaleTicks.map((t) => (
                        <g key={t.ratio}>
                          <line x1={t.x} y1="15" x2={t.x} y2="195" stroke="#1e293b" strokeWidth="0.8" strokeDasharray="2 4" />
                          <line x1={t.x} y1="195" x2={t.x} y2="201" stroke="#475569" strokeWidth="1" />
                          <text x={t.x} y="214" textAnchor="middle" fill="#64748b" fontSize="10" fontFamily="monospace">
                            {t.label}
                          </text>
                        </g>
                      ))}

                      {/* Separation line between chart & right ruler */}
                      <line x1="625" y1="15" x2="625" y2="195" stroke="#334155" strokeWidth="1" />
                      {/* Separation line between chart & bottom ruler */}
                      <line x1="15" y1="195" x2="625" y2="195" stroke="#334155" strokeWidth="1" />

                      {gameplayChartView === 'CANDLESTICKS' ? (
                        /* JAPANESE CANDLESTICKS RENDERING */
                        <g>
                          {chartSlices.points.map((p, idx) => {
                            const total = Math.max(1, priceTrajectory.length);
                            const candleWidth = Math.max(3, (610 / total) * 0.75);
                            const x = 15 + (idx / Math.max(1, total - 1)) * (610 - candleWidth) + candleWidth / 2;

                            const isBullish = p.close >= p.open;
                            const candleColor = isBullish ? '#10b981' : '#f43f5e';

                            const range = chartSlices.range || 1;
                            const yHigh = 195 - ((p.high - chartSlices.minP) / range) * 180;
                            const yLow = 195 - ((p.low - chartSlices.minP) / range) * 180;
                            const yOpen = 195 - ((p.open - chartSlices.minP) / range) * 180;
                            const yClose = 195 - ((p.close - chartSlices.minP) / range) * 180;

                            const bodyTop = Math.min(yOpen, yClose);
                            const bodyHeight = Math.max(2, Math.abs(yClose - yOpen));

                            return (
                              <g key={p.step}>
                                <line x1={x} y1={yHigh} x2={x} y2={yLow} stroke={candleColor} strokeWidth="1.2" />
                                <rect
                                  x={x - candleWidth / 2}
                                  y={bodyTop}
                                  width={candleWidth}
                                  height={bodyHeight}
                                  fill={candleColor}
                                  rx="1"
                                />
                              </g>
                            );
                          })}
                        </g>
                      ) : (
                        /* CONTINUOUS LINE PLOT */
                        <g>
                          {chartSlices.points.length > 1 && (
                            <path
                              d={`M 15 195 ${chartSlices.points
                                .map((p, i) => {
                                  const x = 15 + (i / Math.max(1, priceTrajectory.length - 1)) * 610;
                                  const y = 195 - ((p.close - chartSlices.minP) / (chartSlices.range || 1)) * 180;
                                  return `L ${x} ${y}`;
                                })
                                .join(' ')} L ${15 + (chartSlices.points.length / Math.max(1, priceTrajectory.length - 1)) * 610} 195 Z`}
                              fill="url(#blindAreaGrad)"
                            />
                          )}
                          {chartSlices.points.length > 1 && (
                            <path
                              d={`M 15 ${195 - ((chartSlices.points[0].close - chartSlices.minP) / (chartSlices.range || 1)) * 180} ${chartSlices.points
                                .map((p, i) => {
                                  const x = 15 + (i / Math.max(1, priceTrajectory.length - 1)) * 610;
                                  const y = 195 - ((p.close - chartSlices.minP) / (chartSlices.range || 1)) * 180;
                                  return `L ${x} ${y}`;
                                })
                                .join(' ')}`}
                              fill="none"
                              stroke="#22d3ee"
                              strokeWidth="2.5"
                            />
                          )}
                        </g>
                      )}

                      {/* ACTIVE POSITION PRU LEVEL LINE */}
                      {ownedShares > 0 && avgBuyPrice > 0 && (() => {
                        const range = chartSlices.range || 1;
                        const yPru = 195 - ((avgBuyPrice - chartSlices.minP) / range) * 180;
                        if (yPru < 10 || yPru > 200) return null;
                        return (
                          <g>
                            <line x1="15" y1={yPru} x2="625" y2={yPru} stroke="#06b6d4" strokeWidth="1.2" strokeDasharray="4 4" />
                            <rect x="20" y={yPru - 8} width="140" height="16" fill="#0e7490" rx="3" />
                            <text x="25" y={yPru + 3.5} fill="#ffffff" fontSize="9" fontWeight="bold" fontFamily="monospace">
                              {`📍 PRU: $${avgBuyPrice.toFixed(2)} (${ownedShares} act.)`}
                            </text>
                          </g>
                        );
                      })()}

                      {/* STOP-LOSS LEVEL LINE */}
                      {stopLossPrice !== null && (() => {
                        const range = chartSlices.range || 1;
                        const ySL = 195 - ((stopLossPrice - chartSlices.minP) / range) * 180;
                        if (ySL < 10 || ySL > 200) return null;
                        return (
                          <g>
                            <line x1="15" y1={ySL} x2="625" y2={ySL} stroke="#f43f5e" strokeWidth="1.5" strokeDasharray="3 3" />
                            <rect x="20" y={ySL - 8} width="115" height="16" fill="#be123c" rx="3" />
                            <text x="25" y={ySL + 3.5} fill="#ffffff" fontSize="9" fontWeight="bold" fontFamily="monospace">
                              {`🛡️ SL: $${stopLossPrice.toFixed(2)}`}
                            </text>
                          </g>
                        );
                      })()}

                      {/* TAKE-PROFIT LEVEL LINE */}
                      {takeProfitPrice !== null && (() => {
                        const range = chartSlices.range || 1;
                        const yTP = 195 - ((takeProfitPrice - chartSlices.minP) / range) * 180;
                        if (yTP < 10 || yTP > 200) return null;
                        return (
                          <g>
                            <line x1="15" y1={yTP} x2="625" y2={yTP} stroke="#10b981" strokeWidth="1.5" strokeDasharray="3 3" />
                            <rect x="20" y={yTP - 8} width="115" height="16" fill="#047857" rx="3" />
                            <text x="25" y={yTP + 3.5} fill="#ffffff" fontSize="9" fontWeight="bold" fontFamily="monospace">
                              {`🎯 TP: $${takeProfitPrice.toFixed(2)}`}
                            </text>
                          </g>
                        );
                      })()}

                      {/* DYNAMIC LIVE PRICE POINTER & BADGE ON RIGHT AXIS */}
                      {chartSlices.points.length > 0 && (() => {
                        const total = Math.max(1, priceTrajectory.length);
                        const lastX = 15 + ((chartSlices.points.length - 1) / Math.max(1, total - 1)) * 610;
                        const lastY = 195 - ((currentPrice - chartSlices.minP) / (chartSlices.range || 1)) * 180;
                        return (
                          <g>
                            <line x1={lastX} y1={lastY} x2="626" y2={lastY} stroke="#06b6d4" strokeWidth="1" strokeDasharray="2 2" />
                            <circle cx={lastX} cy={lastY} r="5" fill="#22d3ee" opacity="0.4" className="animate-ping" />
                            <circle cx={lastX} cy={lastY} r="3.5" fill="#ffffff" stroke="#0891b2" strokeWidth="2" />
                            <rect x="626" y={lastY - 8} width="90" height="17" fill="#0891b2" rx="3" />
                            <text x="632" y={lastY + 4} fill="#ffffff" fontSize="10" fontWeight="bold" fontFamily="monospace">
                              ${currentPrice.toFixed(2)}
                            </text>
                          </g>
                        );
                      })()}
                    </svg>

                    {/* LIVE VOLUME SUB-BAR AT BOTTOM */}
                    <div className="h-8 w-full pt-1 border-t border-slate-900">
                      <svg className="w-full h-full" viewBox="0 0 720 30" preserveAspectRatio="none">
                        {chartSlices.points.map((p, idx) => {
                          const total = Math.max(1, priceTrajectory.length);
                          const w = Math.max(2, (610 / total) * 0.7);
                          const x = 15 + (idx / Math.max(1, total - 1)) * (610 - w) + w / 2;
                          const isBullish = p.close >= p.open;
                          const barHeight = Math.min(26, Math.max(3, (p.volume / 80000) * 26));

                          return (
                            <rect
                              key={p.step}
                              x={x - w / 2}
                              y={30 - barHeight}
                              width={w}
                              height={barHeight}
                              fill={isBullish ? '#10b981' : '#f43f5e'}
                              opacity="0.45"
                            />
                          );
                        })}
                      </svg>
                    </div>
                  </div>

                  {/* DUAL EQUITY CURVE COMPARISON MINI-CHART */}
                  <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3 flex flex-col gap-1.5">
                    <div className="flex items-center justify-between text-xs text-slate-400">
                      <span className="font-semibold text-slate-300">Duel en Direct : Courbes de Capital</span>
                      <div className="flex items-center gap-3">
                        <span className="flex items-center gap-1.5 text-cyan-400 font-mono text-[11px]">
                          <span className="w-2.5 h-0.5 bg-cyan-400 rounded-full inline-block" /> Vous
                        </span>
                        <span className="flex items-center gap-1.5 text-purple-400 font-mono text-[11px]">
                          <span className="w-2.5 h-0.5 bg-purple-400 rounded-full inline-block" /> Adversaire
                        </span>
                      </div>
                    </div>

                    <div className="h-16 w-full relative">
                      <svg className="w-full h-full" viewBox="0 0 600 60" preserveAspectRatio="none">
                        {/* Player curve */}
                        {playerEquityCurve.length > 1 && (
                          <path
                            d={`M 0 ${60 - ((playerEquityCurve[0] - 40000) / 30000) * 50 - 5} ${playerEquityCurve
                              .map((v, i) => {
                                const x = (i / Math.max(1, priceTrajectory.length - 1)) * 600;
                                const y = 60 - ((v - 40000) / 30000) * 50 - 5;
                                return `L ${x} ${Math.max(2, Math.min(58, y))}`;
                              })
                              .join(' ')}`}
                            fill="none"
                            stroke="#06b6d4"
                            strokeWidth="2"
                          />
                        )}

                        {/* Bot curve */}
                        {botEquityCurve.length > 1 && (
                          <path
                            d={`M 0 ${60 - ((botEquityCurve[0] - 40000) / 30000) * 50 - 5} ${botEquityCurve
                              .slice(0, currentStepIndex + 1)
                              .map((v, i) => {
                                const x = (i / Math.max(1, priceTrajectory.length - 1)) * 600;
                                const y = 60 - ((v - 40000) / 30000) * 50 - 5;
                                return `L ${x} ${Math.max(2, Math.min(58, y))}`;
                              })
                              .join(' ')}`}
                            fill="none"
                            stroke="#c084fc"
                            strokeWidth="2"
                            strokeDasharray="4 2"
                          />
                        )}
                      </svg>
                    </div>
                  </div>
                </div>

                {/* RIGHT : TRADING COCKPIT (4 COLS) - REAL STOCK TRADING */}
                <div className="lg:col-span-4 bg-slate-900/90 border border-slate-800 rounded-2xl p-5 shadow-xl flex flex-col justify-between space-y-4">
                  <div className="space-y-4">
                    <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                      <h3 className="text-sm font-bold uppercase tracking-wider text-slate-300 flex items-center gap-2">
                        <Zap className="w-4 h-4 text-cyan-400" /> Ordres & Portefeuille
                      </h3>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-cyan-950/70 border border-cyan-800 text-cyan-300 font-bold">
                        Marché Live
                      </span>
                    </div>

                    {/* PORTFOLIO POSITION INVENTORY */}
                    <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-400">Actions Détenues</span>
                        <span
                          className={`font-mono font-bold px-2 py-0.5 rounded text-xs ${
                            ownedShares > 0
                              ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                              : 'bg-slate-800 text-slate-400 border border-slate-700'
                          }`}
                        >
                          {ownedShares > 0 ? `${ownedShares} actions` : '0 action (Liquidité pure)'}
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-400">Cash Disponible</span>
                        <span className="font-mono font-bold text-white">
                          ${cash.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </span>
                      </div>

                      {ownedShares > 0 && (
                        <>
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-slate-400">Prix Moyen (PRU)</span>
                            <span className="font-mono text-white">${avgBuyPrice.toFixed(2)}</span>
                          </div>
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-slate-400">Valeur Marchande</span>
                            <span className="font-mono text-cyan-300">
                              ${(ownedShares * currentPrice).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-800">
                            <span className="text-slate-400">Gain Latent</span>
                            <span className={`font-mono font-bold text-sm ${playerUnrealizedPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                              ${playerUnrealizedPnl >= 0 ? '+' : ''}{playerUnrealizedPnl.toFixed(2)} ({playerUnrealizedPnlPct >= 0 ? '+' : ''}{playerUnrealizedPnlPct.toFixed(2)}%)
                            </span>
                          </div>
                        </>
                      )}

                      {realizedPnl !== 0 && (
                        <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-800/60 text-slate-400">
                          <span>PnL Réalisé Encaissé</span>
                          <span className={`font-mono font-bold ${realizedPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                            ${realizedPnl >= 0 ? '+' : ''}{realizedPnl.toFixed(2)}
                          </span>
                        </div>
                      )}
                    </div>

                    {/* QUANTITY SELECTOR & NOTIONAL QUOTE */}
                    <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 space-y-3">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                          Nombre d'actions (Quantité)
                        </label>
                        <span className="text-[11px] font-mono text-cyan-400 font-semibold">
                          Cours: ${currentPrice.toFixed(2)}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min="1"
                          step="1"
                          value={orderQuantity}
                          onChange={(e) => setOrderQuantity(Math.max(1, parseInt(e.target.value) || 1))}
                          className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white font-mono font-bold focus:outline-none focus:border-cyan-400"
                        />
                        <button
                          type="button"
                          onClick={() => setOrderQuantity(Math.max(1, Math.floor(cash / currentPrice)))}
                          className="px-2.5 py-2 bg-slate-800 hover:bg-slate-700 text-cyan-400 border border-slate-700 rounded-lg text-xs font-mono font-bold transition-all"
                          title="Acheter le maximum possible avec votre cash"
                        >
                          MAX
                        </button>
                      </div>

                      {/* QUICK QUANTITY PRESETS */}
                      <div className="flex items-center gap-1.5">
                        {[1, 5, 10, 50, 100].map((q) => (
                          <button
                            key={q}
                            type="button"
                            onClick={() => setOrderQuantity(q)}
                            className={`flex-1 py-1 rounded text-xs font-mono font-bold border transition-all ${
                              orderQuantity === q
                                ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                                : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                            }`}
                          >
                            {q}
                          </button>
                        ))}
                      </div>

                      {/* NOTIONAL ORDER VALUE / ESTIMATE */}
                      <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between text-xs">
                        <span className="text-slate-400">Montant total de l'ordre</span>
                        <span className="font-mono font-bold text-white">
                          ${(orderQuantity * currentPrice).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </span>
                      </div>
                    </div>

                    {/* STOP-LOSS & TAKE-PROFIT CONTROLS */}
                    <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                          <Shield className="w-3.5 h-3.5 text-rose-400" /> Protection SL / TP
                        </span>
                        {(stopLossPrice !== null || takeProfitPrice !== null) && (
                          <button
                            type="button"
                            onClick={() => {
                              setStopLossPrice(null);
                              setTakeProfitPrice(null);
                            }}
                            className="text-[10px] text-slate-500 hover:text-rose-400 flex items-center gap-0.5"
                          >
                            <X className="w-3 h-3" /> Réinitialiser
                          </button>
                        )}
                      </div>

                      {/* STOP LOSS */}
                      <div>
                        <div className="flex items-center justify-between text-xs mb-1">
                          <span className="text-slate-400 flex items-center gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-rose-500" /> Stop-Loss ($)
                          </span>
                          <span className="font-mono text-rose-400 font-bold text-[11px]">
                            {stopLossPrice !== null ? `$${stopLossPrice.toFixed(2)}` : 'Désactivé'}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            step="0.01"
                            placeholder={avgBuyPrice > 0 ? `${(avgBuyPrice * 0.95).toFixed(2)}` : 'Prix SL ($)'}
                            value={stopLossPrice !== null ? stopLossPrice : ''}
                            onChange={(e) => setStopLossPrice(e.target.value ? parseFloat(e.target.value) : null)}
                            className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2 py-1 text-xs text-white font-mono focus:outline-none focus:border-rose-400"
                          />
                          <div className="flex items-center gap-1">
                            {[2, 5, 10].map((pct) => (
                              <button
                                key={pct}
                                type="button"
                                onClick={() => setSlPresetPct(pct)}
                                className="px-1.5 py-1 bg-slate-800 hover:bg-rose-950/60 hover:text-rose-300 border border-slate-700 rounded text-[10px] font-mono text-slate-300 font-bold transition-all"
                                title={`Placer le Stop-Loss à -${pct}% du PRU`}
                              >
                                -{pct}%
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>

                      {/* TAKE PROFIT */}
                      <div>
                        <div className="flex items-center justify-between text-xs mb-1">
                          <span className="text-slate-400 flex items-center gap-1">
                            <Target className="w-3.5 h-3.5 text-emerald-400" /> Take-Profit ($)
                          </span>
                          <span className="font-mono text-emerald-400 font-bold text-[11px]">
                            {takeProfitPrice !== null ? `$${takeProfitPrice.toFixed(2)}` : 'Désactivé'}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            step="0.01"
                            placeholder={avgBuyPrice > 0 ? `${(avgBuyPrice * 1.05).toFixed(2)}` : 'Prix TP ($)'}
                            value={takeProfitPrice !== null ? takeProfitPrice : ''}
                            onChange={(e) => setTakeProfitPrice(e.target.value ? parseFloat(e.target.value) : null)}
                            className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2 py-1 text-xs text-white font-mono focus:outline-none focus:border-emerald-400"
                          />
                          <div className="flex items-center gap-1">
                            {[3, 5, 10].map((pct) => (
                              <button
                                key={pct}
                                type="button"
                                onClick={() => setTpPresetPct(pct)}
                                className="px-1.5 py-1 bg-slate-800 hover:bg-emerald-950/60 hover:text-emerald-300 border border-slate-700 rounded text-[10px] font-mono text-slate-300 font-bold transition-all"
                                title={`Placer le Take-Profit à +${pct}% du PRU`}
                              >
                                +{pct}%
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* ACTION BUTTONS (ACHETER / VENDRE / TOUT VENDRE) */}
                  <div className="space-y-2 pt-2">
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => handleBuyShares(orderQuantity)}
                        disabled={cash < orderQuantity * currentPrice}
                        className={`w-full py-3 px-2 font-bold rounded-xl shadow-lg transition-all flex flex-col items-center justify-center gap-0.5 ${
                          cash >= orderQuantity * currentPrice
                            ? 'bg-gradient-to-r from-emerald-600 to-teal-500 hover:from-emerald-500 hover:to-teal-400 text-white shadow-emerald-500/20 active:scale-95'
                            : 'bg-slate-800/80 text-slate-500 border border-slate-700/60 cursor-not-allowed opacity-50'
                        }`}
                      >
                        <span className="flex items-center gap-1.5 text-xs">
                          <TrendingUp className="w-3.5 h-3.5" /> ACHETER ({orderQuantity})
                        </span>
                        <span className="text-[10px] font-mono">
                          -${(orderQuantity * currentPrice).toFixed(0)}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleSellShares(orderQuantity)}
                        disabled={ownedShares <= 0}
                        className={`w-full py-3 px-2 font-bold rounded-xl shadow-lg transition-all flex flex-col items-center justify-center gap-0.5 ${
                          ownedShares > 0
                            ? 'bg-gradient-to-r from-rose-600 to-red-500 hover:from-rose-500 hover:to-red-400 text-white shadow-rose-500/20 active:scale-95'
                            : 'bg-slate-800/80 text-slate-500 border border-slate-700/60 cursor-not-allowed opacity-50'
                        }`}
                      >
                        <span className="flex items-center gap-1.5 text-xs">
                          <TrendingDown className="w-3.5 h-3.5" /> VENDRE ({Math.min(ownedShares, orderQuantity)})
                        </span>
                        <span className="text-[10px] font-mono">
                          +${(Math.min(ownedShares, orderQuantity) * currentPrice).toFixed(0)}
                        </span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={handleCloseAllShares}
                      disabled={ownedShares <= 0}
                      className={`w-full py-2.5 rounded-xl font-bold text-xs uppercase tracking-wider transition-all flex items-center justify-center gap-2 ${
                        ownedShares > 0
                          ? 'bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/40 shadow-sm active:scale-95'
                          : 'bg-slate-900 text-slate-600 cursor-not-allowed border border-slate-800'
                      }`}
                    >
                      <X className="w-3.5 h-3.5" /> Tout Vendre ({ownedShares} actions)
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ) : activeTab === 'admin_challenges' ? (
            /* ─────────────────────────────────────────────────────────────────── */
            /* 2. DÉFIS OFFICIELS DE L'ADMIN (IA 3 NIVEAUX OU INVITER UN AMI)     */
            /* ─────────────────────────────────────────────────────────────────── */
            <div className="space-y-6 animate-fadeIn">
              <div className="flex flex-col gap-5 bg-gradient-to-r from-purple-950/60 via-slate-900 to-indigo-950/50 border border-purple-500/30 rounded-3xl p-7 shadow-xl">
                <div>
                  <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-purple-500/10 border border-purple-500/30 text-purple-300 text-xs font-mono font-bold mb-2">
                    <Sparkles className="w-3.5 h-3.5" /> ÉPREUVES DU MAÎTRE DU JEU
                  </div>
                  <h2 className="text-2xl font-black text-white tracking-tight flex items-center gap-2">
                    Défis Officiels de l'Admin <span className="text-purple-400">Actif X</span>
                  </h2>
                  <p className="text-xs text-slate-300 mt-1 max-w-3xl leading-relaxed">
                    Choisissez votre niveau d'adversaire IA (<b>strictement à l'aveugle</b> : l'IA ne connaît pas le scénario à l'avance et peut perdre face à un bon trader) ou invitez un ami via son <span className="font-mono text-sky-300">@pseudo</span>.
                  </p>
                </div>

                {/* SÉLECTEUR DE NIVEAU IA (DÉBUTANT / MOYEN / EXPERT INTERMÉDIAIRE) */}
                <div className="space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                    <Bot className="w-4 h-4 text-cyan-400" />
                    Niveau de l'IA à affronter sur les défis :
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {AI_LEVEL_OPTIONS.map((lvl) => {
                      const active = selectedBotProfile === lvl.id;
                      return (
                        <button
                          key={lvl.id}
                          type="button"
                          onClick={() => setSelectedBotProfile(lvl.id)}
                          className={`rounded-2xl border p-3.5 text-left transition-all ${
                            active
                              ? `${lvl.accent} shadow-lg scale-[1.01]`
                              : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-700'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-black text-white">{lvl.label}</span>
                            <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-black/30">
                              {lvl.badge}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-300/90 mt-1 leading-snug">{lvl.desc}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {customChallenges.map((c) => (
                  <div
                    key={c.id}
                    className="bg-slate-900/90 border border-slate-800 hover:border-purple-500/50 rounded-3xl p-6 shadow-xl flex flex-col justify-between transition-all group relative overflow-hidden"
                  >
                    <div className="space-y-4">
                      {/* TOP BADGES: 100% SUSPENSE & DURATION ONLY */}
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-mono font-bold px-3 py-1 rounded-full bg-purple-500/10 text-purple-300 border border-purple-500/30 flex items-center gap-1.5">
                          <Sparkles className="w-3 h-3 text-purple-400" /> DÉFI MYSTÈRE
                        </span>
                        <span className="text-xs font-black font-mono px-3.5 py-1.5 rounded-full bg-gradient-to-r from-amber-500/20 via-orange-500/20 to-amber-500/20 text-amber-300 border border-amber-500/40 shadow-sm shadow-amber-500/10">
                          ⏱ {c.durationMinutes} MINUTES
                        </span>
                      </div>

                      {/* TITLE */}
                      <div>
                        <h3 className="text-xl font-black text-white group-hover:text-purple-300 transition-colors tracking-tight">
                          {c.assetName}
                        </h3>
                        <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                          Confectionné par l'Admin • Mode Replay à l'Aveugle
                        </div>
                      </div>

                      {/* SUSPENSE TEASER (ZERO SPOILERS!) */}
                      <div className="p-4 rounded-2xl bg-slate-950/80 border border-slate-800/80 space-y-2">
                        <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
                          <span>🔒 Effet Suspens Garanti</span>
                        </div>
                        <p className="text-xs text-slate-400 leading-relaxed">
                          L'identité de l'actif, son historique et la chronologie des chocs sont tenus secrets pour vous comme pour l'IA.
                        </p>
                      </div>
                    </div>

                    <div className="mt-6 pt-4 border-t border-slate-800/80 space-y-3">
                      <div className="flex items-center justify-between text-xs font-mono text-slate-400">
                        <span>Capital : <b className="text-white">${c.initialCapital.toLocaleString()}</b></span>
                        <span>Levier Max : <b className="text-purple-300">{c.maxLeverage}x</b></span>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <button
                          onClick={() => handleLaunchSoloChallenge(c, selectedBotProfile)}
                          className="w-full py-3 bg-gradient-to-r from-purple-600 via-indigo-600 to-blue-600 hover:from-purple-500 hover:to-blue-500 text-white font-black text-xs rounded-xl shadow-lg shadow-purple-500/20 active:scale-95 transition-all flex items-center justify-center gap-1.5"
                        >
                          <Bot className="w-3.5 h-3.5" /> vs {formatBotLabel(selectedBotProfile).replace('IA ', '')}
                        </button>

                        <button
                          onClick={() => handleOpen1v1Modal(c)}
                          className="w-full py-3 bg-slate-800 hover:bg-slate-700 text-white font-black text-xs rounded-xl border border-slate-700 hover:border-cyan-500/40 active:scale-95 transition-all flex items-center justify-center gap-1.5"
                        >
                          <Users className="w-3.5 h-3.5 text-cyan-400" /> Inviter Ami
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            /* ─────────────────────────────────────────────────────────────────── */
            /* 3. MES DUELS & HISTORIQUE (AVEC SUPPRESSION 1-CLIC)                 */
            /* ─────────────────────────────────────────────────────────────────── */
            <div className="space-y-6 animate-fadeIn">
              <div>
                <h2 className="text-xl font-bold text-white flex items-center gap-2">
                  <History className="w-6 h-6 text-cyan-400" /> Mes Duels & Historique
                </h2>
                <p className="text-xs text-slate-400">
                  Retrouvez vos matchs en cours, invitations 1v1 et résultats passés. Vous pouvez supprimer n'importe quel duel à tout moment.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {myDuels.length === 0 ? (
                  <div className="col-span-3 text-center p-12 bg-slate-900 border border-slate-800 rounded-2xl text-slate-400">
                    Vous n'avez pas encore disputé de duel. Lancez un Défi de l'Admin contre l'IA ou un ami !
                  </div>
                ) : (
                  myDuels.map((m) => (
                    <div key={m.id} className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-mono font-bold text-cyan-400 truncate">{m.scenarioTitle}</span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                              m.status === 'COMPLETED'
                                ? 'bg-emerald-500/20 text-emerald-400'
                                : 'bg-amber-500/20 text-amber-400'
                            }`}
                          >
                            {m.status}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleDeleteDuel(m.id)}
                            disabled={deletingDuelId === m.id}
                            title="Supprimer ce duel"
                            className="p-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-400 hover:bg-rose-500/25 hover:text-rose-200 transition disabled:opacity-40"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      <div className="text-sm font-semibold text-white">
                        Adversaire :{' '}
                        {m.opponentType === 'AI_QUANT'
                          ? formatBotLabel(m.botProfile)
                          : m.opponentName || m.opponentEmail || 'Ami'}
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-xs font-mono pt-2 border-t border-slate-800">
                        <div>
                          <div className="text-slate-400 text-[10px]">Votre PnL</div>
                          <div className={`font-bold ${m.challengerPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                            ${m.challengerPnl?.toLocaleString()}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-400 text-[10px]">Vainqueur</div>
                          <div className="font-bold text-amber-400">{m.winnerName || 'En attente'}</div>
                        </div>
                      </div>

                      {m.status === 'PENDING' && (
                        <button
                          onClick={async () => {
                            try {
                              const inviteMatch = await getDuelInvite(m.inviteToken);
                              setCurrentMatch(inviteMatch);
                              let sc = scenarios.find((s) => s.id === m.scenarioId);
                              if (!sc) {
                                try { sc = await getDuelScenario(m.scenarioId); } catch (e) {}
                              }
                              if (sc) setSelectedScenario(sc);
                              handleStartInvitedDuel();
                            } catch (err) {
                              console.warn('[DUELS] Erreur chargement match:', err);
                            }
                          }}
                          className="w-full mt-2 py-2 bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white font-bold text-xs rounded-xl shadow-md flex items-center justify-center gap-1.5 transition-all active:scale-95"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" /> Jouer mon round maintenant
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </main>

        {/* ── THE BIG REVEAL MODAL (DÉVOILEMENT POST-MATCH) ───────────────────────── */}
        {showRevealModal && completedMatchResult && (
          <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4 z-50 animate-fadeIn">
            <div className="bg-slate-900 border border-cyan-500/40 rounded-3xl p-8 max-w-xl w-full shadow-2xl relative overflow-hidden">
              <div className="absolute top-0 right-0 -mr-20 -mt-20 w-64 h-64 bg-cyan-500/20 rounded-full blur-3xl pointer-events-none" />

              {/* CORONATION BANNER */}
              <div className="text-center space-y-2">
                <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-amber-400 to-yellow-600 mx-auto flex items-center justify-center shadow-lg shadow-amber-500/20">
                  <Trophy className="w-8 h-8 text-slate-950" />
                </div>
                <h3 className="text-2xl font-black text-white tracking-tight">
                  {completedMatchResult.winnerRole === 'CHALLENGER' ? (
                    <span className="text-emerald-400">🏆 VICTOIRE ÉCRASANTE !</span>
                  ) : completedMatchResult.winnerRole === 'OPPONENT' ? (
                    <span className="text-rose-400">⚡ VICTOIRE DE L'ADVERSAIRE</span>
                  ) : (
                    <span className="text-amber-400">🤝 ÉGALITÉ PARFAITE</span>
                  )}
                </h3>
                <p className="text-xs text-slate-400">
                  Le duel à l'aveugle est terminé. Voici la vérité historique sur cet actif !
                </p>
              </div>

              {/* THE BIG REVEAL CONTAINER */}
              <div className="my-6 bg-slate-950 border border-cyan-500/40 rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono uppercase tracking-wider text-cyan-400 font-bold flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" /> DÉVOILEMENT DE L'ACTIF
                  </span>
                  <span className="text-xs font-mono font-bold text-white bg-slate-800 px-2 py-0.5 rounded">
                    {completedMatchResult.realAssetSymbol || selectedScenario?.realAssetSymbol || 'ACTIF X'}
                  </span>
                </div>
                <div className="text-lg font-bold text-white">
                  {completedMatchResult.realAssetName || selectedScenario?.realAssetName || selectedScenario?.codeName || 'Scénario Officiel'}
                </div>
                <div className="text-xs text-amber-300 font-mono">
                  Période réelle : {completedMatchResult.realPeriod || selectedScenario?.realPeriod || 'Session Officielle'}
                </div>
                <p className="text-xs text-slate-300 leading-relaxed pt-1 border-t border-slate-800/80">
                  {completedMatchResult.historicalContext ||
                    selectedScenario?.historicalContext ||
                    selectedScenario?.description ||
                    "Vous avez tradé un scénario officiel sur-mesure confectionné par l'administrateur."}
                </p>
              </div>

              {/* STATS COMPARISON */}
              <div className="grid grid-cols-2 gap-3 text-center mb-6">
                <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3">
                  <div className="text-[11px] text-slate-400 uppercase font-semibold">Votre Score</div>
                  <div className="text-xl font-black font-mono text-cyan-400 mt-1">
                    {completedMatchResult.challengerScore} pts
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    PnL: <b className="text-emerald-400">${completedMatchResult.challengerPnl?.toLocaleString()}</b>
                  </div>
                </div>

                <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3">
                  <div className="text-[11px] text-slate-400 uppercase font-semibold">Adversaire</div>
                  <div className="text-xl font-black font-mono text-purple-400 mt-1">
                    {completedMatchResult.opponentScore} pts
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    PnL: <b className="text-purple-300">${completedMatchResult.opponentPnl?.toLocaleString()}</b>
                  </div>
                </div>
              </div>

              {/* ACTIONS */}
              <div className="flex items-center gap-3">
                <button
                  onClick={copyShareDuelResult}
                  className="flex-1 py-3 bg-slate-800 hover:bg-slate-700 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-2 border border-slate-700 transition-all"
                >
                  {copiedShareText ? <Check className="w-4 h-4 text-emerald-400" /> : <Share2 className="w-4 h-4" />}
                  {copiedShareText ? 'Copié dans le presse-papier !' : 'Partager mon Résultat'}
                </button>

                <button
                  onClick={() => {
                    setShowRevealModal(false);
                    setActiveTab('admin_challenges');
                  }}
                  className="flex-1 py-3 bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-2 shadow-lg shadow-cyan-500/20 transition-all"
                >
                  <RotateCcw className="w-4 h-4" /> Revanche / Nouveau Défi
                </button>
              </div>
            </div>
          </div>
        )}
        {/* ── 1V1 DUEL CREATION MODAL FOR ADMIN CHALLENGE ────────────────────────── */}
        {selected1v1Challenge && (
          <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-md z-50 flex items-center justify-center p-4 animate-fadeIn">
            <div className="bg-slate-900 border border-slate-700/80 rounded-3xl max-w-lg w-full p-6 shadow-2xl relative space-y-5">
              <button
                onClick={() => setSelected1v1Challenge(null)}
                className="absolute top-5 right-5 text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>

              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-cyan-500 to-blue-600 flex items-center justify-center shadow-lg shadow-cyan-500/20">
                  <Swords className="w-6 h-6 text-white" />
                </div>
                <div>
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-cyan-500/10 border border-cyan-500/30 text-cyan-300 text-[10px] font-mono font-bold">
                    ⚔️ DUEL 1V1 • BLIND REPLAY
                  </div>
                  <h3 className="text-lg font-bold text-white tracking-tight mt-0.5">
                    {selected1v1Challenge.assetName}
                  </h3>
                  <div className="text-xs text-amber-300 font-mono font-bold">
                    ⏱ Session de {selected1v1Challenge.durationMinutes} Minutes • Capital ${selected1v1Challenge.initialCapital.toLocaleString()}
                  </div>
                </div>
              </div>

              {!custom1v1InviteUrl ? (
                <div className="space-y-4 pt-2">
                  <div className="p-3.5 bg-slate-950/70 border border-slate-800 rounded-2xl text-xs text-slate-300 leading-relaxed">
                    🔒 <b>Effet Suspens Garanti</b> : L'actif est masqué pour vous deux. Le joueur qui réalise la meilleure performance (PnL & Drawdown) remporte le duel !
                  </div>

                  {/* OPTION 1 : DUEL IMMEDIAT VS IA (CHOIX DU NIVEAU) */}
                  <div className="border border-slate-800 rounded-2xl p-4 bg-slate-950/40 space-y-3">
                    <div className="text-xs font-bold text-white flex items-center gap-2">
                      <Bot className="w-4 h-4 text-cyan-400" /> Option 1 : Défier l'IA (Choisissez le niveau)
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {AI_LEVEL_OPTIONS.map((lvl) => (
                        <button
                          key={lvl.id}
                          type="button"
                          onClick={() => setSelectedBotProfile(lvl.id)}
                          className={`rounded-xl border px-2 py-2 text-center text-[11px] font-bold transition ${
                            selectedBotProfile === lvl.id
                              ? lvl.accent
                              : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-white'
                          }`}
                        >
                          {lvl.label.replace('IA ', '')}
                        </button>
                      ))}
                    </div>
                    <button
                      onClick={() => handleLaunchSoloChallenge(selected1v1Challenge, selectedBotProfile)}
                      className="w-full py-2.5 bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white font-bold text-xs rounded-xl shadow-md shadow-cyan-500/20 active:scale-95 transition-all flex items-center justify-center gap-1.5"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" /> Lancer contre {formatBotLabel(selectedBotProfile)}
                    </button>
                  </div>

                  {/* OPTION 2 : INVITER UN AMI PAR @PSEUDO */}
                  <div className="border border-purple-500/30 rounded-2xl p-4 bg-purple-950/20 space-y-3">
                    <div className="text-xs font-bold text-white flex items-center gap-2">
                      <Users className="w-4 h-4 text-purple-400" /> Option 2 : Inviter un Ami par @pseudo
                    </div>

                    {friendsList.length > 0 && (
                      <div className="space-y-1.5">
                        <span className="text-[10px] text-slate-400 font-semibold block">
                          Sélection rapide parmi vos amis MarketSim :
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {friendsList.map((f) => (
                            <button
                              key={f.friendshipId}
                              type="button"
                              onClick={() => setCustom1v1FriendPseudo(f.friendPseudo)}
                              className={`px-2.5 py-1 rounded-lg border text-[11px] font-mono font-bold transition ${
                                custom1v1FriendPseudo === f.friendPseudo
                                  ? 'border-purple-400 bg-purple-500/25 text-white'
                                  : 'border-slate-700 bg-slate-900 text-sky-300 hover:border-purple-400/50'
                              }`}
                            >
                              @{f.friendPseudo}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <div>
                      <label className="text-[10px] text-slate-400 font-semibold block mb-1">
                        Pseudo unique de votre ami (ou laissez vide pour un lien libre) :
                      </label>
                      <div className="relative">
                        <AtSign className="w-3.5 h-3.5 text-purple-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={custom1v1FriendPseudo}
                          onChange={(e) => setCustom1v1FriendPseudo(e.target.value)}
                          placeholder="pseudo_ami"
                          className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-8 pr-3 py-2 text-xs font-mono text-white placeholder-slate-600 focus:outline-none focus:border-purple-400"
                        />
                      </div>
                    </div>
                    <button
                      onClick={() => handleCreate1v1FriendInvite()}
                      disabled={isCreating1v1}
                      className="w-full py-2.5 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-bold text-xs rounded-xl shadow-md shadow-purple-500/20 active:scale-95 transition-all flex items-center justify-center gap-1.5"
                    >
                      <Link className="w-3.5 h-3.5" />
                      {isCreating1v1 ? 'Création du défi...' : "Envoyer le Défi & Générer le Lien 1v1"}
                    </button>
                  </div>
                </div>
              ) : (
                /* INVITATION LINK READY VIEW */
                <div className="space-y-4 pt-2">
                  <div className="p-4 bg-emerald-950/40 border border-emerald-500/40 rounded-2xl space-y-2">
                    <div className="text-xs font-bold text-emerald-300 flex items-center gap-2">
                      <Check className="w-4 h-4 text-emerald-400" /> Défi 1v1 Créé & Ajouté à "Mes Duels" !
                    </div>
                    <p className="text-xs text-slate-300">
                      Envoyez ce lien à votre ami. Il pourra rejoindre le match depuis n'importe quel navigateur !
                    </p>
                  </div>

                  {/* LIEN LOCAL / ACTUEL */}
                  <div className="space-y-1">
                    <span className="text-[10px] text-slate-400 font-semibold block">
                      Lien local (si test sur ce même PC dans un autre navigateur) :
                    </span>
                    <div className="bg-slate-950 border border-slate-800 rounded-xl p-2.5 flex items-center justify-between gap-2">
                      <input
                        type="text"
                        readOnly
                        value={custom1v1InviteUrl || ''}
                        className="bg-transparent text-xs font-mono text-cyan-300 w-full focus:outline-none select-all truncate"
                      />
                      <button
                        onClick={() => {
                          if (custom1v1InviteUrl) navigator.clipboard.writeText(custom1v1InviteUrl);
                          setCopiedCustom1v1(true);
                          setTimeout(() => setCopiedCustom1v1(false), 2500);
                        }}
                        className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold rounded-lg flex items-center gap-1 shrink-0 transition-colors"
                      >
                        {copiedCustom1v1 ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                        {copiedCustom1v1 ? 'Copié !' : 'Copier'}
                      </button>
                    </div>
                  </div>

                  {/* LIEN PUBLIC PARTAGEABLE (si VITE_SITE_URL est défini et différent de l'origine locale) */}
                  {(() => {
                    const configuredSiteUrl = (
                      (import.meta.env.VITE_SITE_URL as string | undefined)?.trim() || ''
                    ).replace(/\/+$/, '');
                    const publicInviteUrl =
                      configuredSiteUrl && custom1v1InviteUrl
                        ? custom1v1InviteUrl.replace(/^https?:\/\/[^/]+/i, configuredSiteUrl)
                        : '';
                    if (!publicInviteUrl || publicInviteUrl === custom1v1InviteUrl) {
                      return null;
                    }
                    return (
                      <div className="space-y-1 pt-1">
                        <span className="text-[10px] text-amber-300 font-bold flex items-center gap-1">
                          🌐 Lien Public (À partager directement avec votre ami) :
                        </span>
                        <div className="bg-slate-950 border border-amber-500/40 rounded-xl p-2.5 flex items-center justify-between gap-2 shadow-inner">
                          <input
                            type="text"
                            readOnly
                            value={publicInviteUrl}
                            className="bg-transparent text-xs font-mono text-amber-300 w-full focus:outline-none select-all truncate"
                          />
                          <button
                            onClick={() => {
                              if (publicInviteUrl) navigator.clipboard.writeText(publicInviteUrl);
                              setCopiedWifi1v1(true);
                              setTimeout(() => setCopiedWifi1v1(false), 2500);
                            }}
                            className="px-3 py-1.5 bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 text-xs font-bold rounded-lg flex items-center gap-1 shrink-0 transition-colors"
                          >
                            {copiedWifi1v1 ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                            {copiedWifi1v1 ? 'Copié !' : 'Copier Lien Public'}
                          </button>
                        </div>
                      </div>
                    );
                  })()}

                  <div className="grid grid-cols-2 gap-2 pt-2">
                    <button
                      onClick={() => {
                        setSelected1v1Challenge(null);
                        setActiveTab('history');
                      }}
                      className="w-full py-3 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs rounded-xl border border-slate-700 transition-all text-center"
                    >
                      Voir dans "Mes Duels"
                    </button>

                    <button
                      onClick={handleStart1v1ChallengerRound}
                      className="w-full py-3 bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-bold text-xs rounded-xl shadow-lg shadow-cyan-500/20 active:scale-95 transition-all flex items-center justify-center gap-1.5"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" /> Jouer Mon Round
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
};
