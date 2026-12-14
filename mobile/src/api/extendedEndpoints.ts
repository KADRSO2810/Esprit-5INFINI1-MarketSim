import { apiClient } from './client';
import { cachedFetch, invalidateCache, setCache } from '../services/apiCache';

// ── Copilot IA ───────────────────────────────────────────────────────────────

export interface CopilotTurn {
  role: 'user' | 'bot';
  text: string;
}

export interface CopilotQuoteCard {
  symbol: string;
  displayName: string;
  price: number;
  changePct?: number | null;
  assetClass: string;
}

export interface CopilotResponse {
  reply: string;
  category: string;
  quoteCards: CopilotQuoteCard[];
  poweredBy: string;
}

export async function chatWithCopilot(
  message: string,
  history: CopilotTurn[] = []
): Promise<CopilotResponse> {
  const res = await apiClient.post<CopilotResponse>('/api/assistant/chat', {
    message,
    history: history.slice(-6),
  });
  return res.data;
}

// ── Wallet Cartes Multi-Actifs ───────────────────────────────────────────────

export type WalletAssetClass = 'EQUITY' | 'CRYPTO' | 'FOREX' | 'COMMODITY' | 'BOND';

export interface WalletCardItem {
  id: number;
  assetClass: WalletAssetClass;
  assetClassLabel: string;
  cardLabel: string;
  cardTheme: string;
  last4: string;
  allocatedCash: number;
  investedValue: number;
  totalClassExposure: number;
  exposurePct: number;
  riskMaxPct: number;
  maxFundableNow: number;
  positionsCount: number;
  symbolsPreview: string[];
}

export interface WalletDeck {
  totalCash: number;
  freeLiquidityCash: number;
  allocatedCardsTotal: number;
  portfolioEquity: number;
  cashShieldPct: number;
  cards: WalletCardItem[];
  availableAssetClasses: WalletAssetClass[];
}

export async function getWalletDeck(forceRefresh = false): Promise<WalletDeck> {
  return cachedFetch(
    'wallet:deck',
    async () => {
      const res = await apiClient.get<WalletDeck>('/api/portfolio/wallet-cards', {
        params: { sessionId: 0 },
      });
      return res.data;
    },
    { freshTtlMs: 25_000, forceRefresh }
  );
}

export async function createWalletCard(
  assetClass: WalletAssetClass,
  cardLabel?: string
): Promise<WalletDeck> {
  const res = await apiClient.post<WalletDeck>(
    '/api/portfolio/wallet-cards',
    { assetClass, cardLabel },
    { params: { sessionId: 0 } }
  );
  setCache('wallet:deck', res.data);
  return res.data;
}

export async function fundWalletCard(
  cardId: number,
  amount: number,
  direction: 'FROM_LIQUIDITY' | 'TO_LIQUIDITY' = 'FROM_LIQUIDITY'
): Promise<WalletDeck> {
  const res = await apiClient.post<WalletDeck>(
    `/api/portfolio/wallet-cards/${cardId}/fund`,
    { amount, direction },
    { params: { sessionId: 0 } }
  );
  setCache('wallet:deck', res.data);
  return res.data;
}

export async function applyStructurerToWallet(): Promise<WalletDeck> {
  const res = await apiClient.post<WalletDeck>(
    '/api/portfolio/wallet-cards/apply-structurer',
    {},
    { params: { sessionId: 0 } }
  );
  setCache('wallet:deck', res.data);
  return res.data;
}

// ── Hub Multi-Actifs (Forex, Matières Premières, Obligations) ────────────────

export interface ForexQuoteItem {
  symbol: string;
  displayName: string;
  bid: number;
  ask: number;
  midPrice: number;
  spreadPips: number;
  change24hPct: number;
  sessionStatus: string;
}

export interface CommodityItem {
  symbol: string;
  displayName: string;
  commodityGroup: string;
  unit: string;
  currentPrice: number;
  change24hPct: number;
}

export interface BondItem {
  symbol: string;
  displayName: string;
  issuerName: string;
  cleanPrice: number;
  couponRate: number;
  yieldToMaturity: number;
  maturityYears: number;
  change24hPct: number;
}

export async function getForexQuotes(forceRefresh = false): Promise<ForexQuoteItem[]> {
  return cachedFetch(
    'ma:forex',
    async () => {
      const res = await apiClient.get<ForexQuoteItem[]>('/api/multi-asset/forex');
      return res.data;
    },
    { freshTtlMs: 120_000, persist: true, forceRefresh }
  );
}

export async function getCommodityQuotes(forceRefresh = false): Promise<CommodityItem[]> {
  return cachedFetch(
    'ma:commodities',
    async () => {
      const res = await apiClient.get<CommodityItem[]>('/api/multi-asset/commodities');
      return res.data;
    },
    { freshTtlMs: 120_000, persist: true, forceRefresh }
  );
}

export async function getBondQuotes(forceRefresh = false): Promise<BondItem[]> {
  return cachedFetch(
    'ma:bonds',
    async () => {
      const res = await apiClient.get<BondItem[]>('/api/multi-asset/bonds');
      return res.data;
    },
    { freshTtlMs: 120_000, persist: true, forceRefresh }
  );
}

export async function convertForex(
  amount: number,
  from: string,
  to: string
): Promise<{ convertedAmount: number; exchangeRate: number }> {
  const res = await apiClient.get<{ convertedAmount: number; exchangeRate: number }>(
    '/api/multi-asset/forex/convert',
    { params: { amount, from, to } }
  );
  return res.data;
}

// ── Journal Quotidien IA ─────────────────────────────────────────────────────

export interface JournalPriceDriver {
  symbol: string;
  assetClass: string;
  price: number;
  changePct: number;
  direction?: 'UP' | 'DOWN' | 'FLAT';
  causalExplanation: string;
  catalystCategory?: string;
}

export interface JournalArticle {
  id: number;
  pageNumber?: number;
  columnSlot?: string;
  category: string;
  headline: string;
  kicker?: string | null;
  summary: string;
  body: string;
  whyPriceMoved?: string | null;
  politicalImpact?: 'POSITIVE' | 'NEGATIVE' | 'MIXED' | 'NEUTRAL' | string;
  politicalActor?: string | null;
  sentimentLabel: string;
  sentimentScore?: number;
  sourceName: string;
  twitterHandle?: string | null;
  originalTweetExcerpt?: string | null;
  relatedSymbols: string[];
  priceMovePct?: number | null;
  imageUrl?: string | null;
  publishedAt?: string;
}

export interface JournalEdition {
  id: number;
  editionDate: string;
  coverageDate?: string | null;
  editionNumber: number;
  mastheadTitle: string;
  bannerKicker: string;
  frontHeadline: string;
  frontSubheadline: string;
  frontLeadStory: string;
  marketClimate: string;
  totalPages?: number;
  priceDrivers?: JournalPriceDriver[];
  articles: JournalArticle[];
}

export async function getDailyJournal(
  lang: 'fr' | 'en' | 'ar' = 'fr',
  refresh = false
): Promise<JournalEdition> {
  return cachedFetch(
    `journal:${lang}`,
    async () => {
      const res = await apiClient.get<JournalEdition>('/api/journal', {
        params: { lang, refresh },
      });
      return res.data;
    },
    { freshTtlMs: 4 * 60 * 60 * 1000, persist: true, forceRefresh: refresh }
  );
}

// ── Académie & Quiz ──────────────────────────────────────────────────────────

export interface LearningLessonItem {
  id: string;
  title: string;
  summary: string;
  contentMarkdown: string;
  keyTakeaways: string[];
  durationMinutes: number;
}

export interface LearningModuleItem {
  id: string;
  title: string;
  description: string;
  category: string;
  level: string;
  durationMinutes: number;
  lessonsCount: number;
  quizId: string;
  lessons: LearningLessonItem[];
}

export interface LearningQuiz {
  id: string;
  title: string;
  passingScorePct: number;
  questions: Array<{
    id: string;
    question: string;
    options: string[];
  }>;
}

export interface QuizSubmitResult {
  score: number;
  totalQuestions: number;
  percentage: number;
  passed: boolean;
  feedback: string;
}

export interface LearningProfile {
  completedLessonIds: string[];
  passedQuizIds: string[];
  overallProgressPct: number;
  userTitle: string;
  badges: Array<{ badgeCode: string; title: string; scorePercentage?: number }>;
}

export async function getLearningModules(): Promise<LearningModuleItem[]> {
  return cachedFetch(
    'learning:modules',
    async () => {
      const res = await apiClient.get<LearningModuleItem[]>('/api/learning/modules');
      return res.data;
    },
    { freshTtlMs: 24 * 60 * 60 * 1000, persist: true }
  );
}

export async function getLearningProfile(forceRefresh = false): Promise<LearningProfile> {
  return cachedFetch(
    'learning:profile',
    async () => {
      const res = await apiClient.get<LearningProfile>('/api/learning/profile');
      return res.data;
    },
    { freshTtlMs: 60_000, forceRefresh }
  );
}

export async function completeLesson(lessonId: string): Promise<void> {
  await apiClient.post(`/api/learning/lessons/${encodeURIComponent(lessonId)}/complete`);
  invalidateCache('learning:profile');
}

export async function getQuizById(quizId: string): Promise<LearningQuiz> {
  return cachedFetch(
    `learning:quiz:${quizId}`,
    async () => {
      const res = await apiClient.get<LearningQuiz>(
        `/api/learning/quizzes/${encodeURIComponent(quizId)}`
      );
      return res.data;
    },
    { freshTtlMs: 24 * 60 * 60 * 1000, persist: true }
  );
}

export async function submitQuizAnswers(
  quizId: string,
  answers: Record<string, number>
): Promise<QuizSubmitResult> {
  const res = await apiClient.post<QuizSubmitResult>(
    `/api/learning/quizzes/${encodeURIComponent(quizId)}/submit`,
    { quizId, answers }
  );
  invalidateCache('learning:profile');
  return res.data;
}

// ── Duels 1v1 & Arène Flash Crash ────────────────────────────────────────────

export interface DuelScenarioItem {
  id: string;
  codeName: string;
  category: string;
  difficulty: string;
  description: string;
  durationSeconds: number;
  initialCapital: number;
  realAssetSymbol?: string;
}

export interface DuelMatchItem {
  id: number;
  challengerName: string;
  opponentName?: string;
  opponentType: string;
  scenarioTitle: string;
  status: string;
  inviteToken: string;
  inviteUrl: string;
  challengerPnl: number;
  challengerRoi: number;
  opponentPnl: number;
  opponentRoi: number;
  winnerName?: string | null;
  createdAt: string;
}

export interface DuelLeaderItem {
  rank: number;
  matchId: number;
  winnerName: string;
  loserName: string;
  scenarioTitle: string;
  winnerPnl: number;
  winnerRoi: number;
}

export interface ArenaPresetItem {
  id: string;
  name: string;
  subtitle: string;
  eraLabel: string;
  difficulty: string;
  historicalMaxDrawdown: number;
  vixPeak: number;
  assets: string[];
  lore: string;
}

export async function getDuelScenarios(): Promise<DuelScenarioItem[]> {
  return cachedFetch(
    'duels:scenarios',
    async () => {
      const res = await apiClient.get<DuelScenarioItem[]>('/api/duels/scenarios');
      return res.data;
    },
    { freshTtlMs: 60 * 60 * 1000, persist: true }
  );
}

export async function getMyDuels(forceRefresh = false): Promise<DuelMatchItem[]> {
  return cachedFetch(
    'duels:mine',
    async () => {
      const res = await apiClient.get<DuelMatchItem[]>('/api/duels/my-duels');
      return res.data;
    },
    { freshTtlMs: 30_000, forceRefresh }
  );
}

export async function getDuelLeaderboard(forceRefresh = false): Promise<DuelLeaderItem[]> {
  return cachedFetch(
    'duels:leaderboard',
    async () => {
      const res = await apiClient.get<DuelLeaderItem[]>('/api/duels/leaderboard');
      return res.data;
    },
    { freshTtlMs: 60_000, forceRefresh }
  );
}

export async function createFriendDuel(
  scenarioId: string,
  friendPseudo?: string
): Promise<DuelMatchItem> {
  const res = await apiClient.post<DuelMatchItem>('/api/duels/friend', {
    scenarioId,
    friendPseudo: friendPseudo?.trim() || undefined,
  });
  invalidateCache('duels:mine');
  return res.data;
}

export async function createAiDuel(
  scenarioId: string,
  botProfile = 'AI_INTERMEDIAIRE'
): Promise<DuelMatchItem> {
  const res = await apiClient.post<DuelMatchItem>('/api/duels/ai', {
    scenarioId,
    botProfile,
  });
  invalidateCache('duels:mine');
  return res.data;
}

export async function getArenaPresets(): Promise<ArenaPresetItem[]> {
  return cachedFetch(
    'arena:presets',
    async () => {
      const res = await apiClient.get<ArenaPresetItem[]>('/api/arena/presets');
      return res.data;
    },
    { freshTtlMs: 60 * 60 * 1000, persist: true }
  );
}

// ── Messagerie & Social ──────────────────────────────────────────────────────

export interface SocialFriend {
  friendshipId: number;
  friendUserId: number;
  friendPseudo: string;
  friendRole: string;
  unreadCount: number;
  lastMessagePreview?: string | null;
}

export interface SocialFriendRequest {
  friendshipId: number;
  userId: number;
  pseudo: string;
  direction: string;
}

export interface SocialOverview {
  friends: SocialFriend[];
  incomingRequests: SocialFriendRequest[];
  outgoingRequests: SocialFriendRequest[];
  totalUnreadMessages: number;
}

export interface ChatMessageItem {
  id: number;
  senderId: number;
  senderPseudo: string;
  recipientId: number;
  content?: string | null;
  messageType: string;
  createdAt: string;
}

export async function getFriendsOverview(forceRefresh = false): Promise<SocialOverview> {
  return cachedFetch(
    'social:friends',
    async () => {
      const res = await apiClient.get<SocialOverview>('/api/social/friends');
      return res.data;
    },
    { freshTtlMs: 25_000, forceRefresh }
  );
}

export async function sendFriendRequest(pseudo: string): Promise<void> {
  await apiClient.post('/api/social/friends/request', {
    pseudo: pseudo.trim().replace(/^@/, ''),
  });
  invalidateCache('social:friends');
}

export async function respondFriendRequest(
  friendshipId: number,
  accept: boolean
): Promise<void> {
  await apiClient.post(`/api/social/friends/${friendshipId}/respond`, { accept });
  invalidateCache('social:friends');
}

export async function getConversation(friendUserId: number): Promise<ChatMessageItem[]> {
  const res = await apiClient.get<ChatMessageItem[]>(`/api/social/messages/${friendUserId}`);
  return res.data;
}

export async function sendDirectMessage(
  recipientId: number,
  content: string
): Promise<ChatMessageItem> {
  const res = await apiClient.post<ChatMessageItem>('/api/social/messages', {
    recipientId,
    messageType: 'TEXT',
    content,
  });
  return res.data;
}

// ── Backtesting Quant ────────────────────────────────────────────────────────

export interface BacktestRunItem {
  id: number;
  symbol: string;
  resolution: string;
  strategy: string;
  initialCash: number;
  status: string;
  totalReturn?: number;
  maxDrawdown?: number;
  sharpeRatio?: number;
  tradesCount?: number;
  winRate?: number;
  errorMessage?: string;
  createdAt: string;
}

export async function getBacktestRuns(forceRefresh = false): Promise<BacktestRunItem[]> {
  return cachedFetch(
    'backtests:list',
    async () => {
      const res = await apiClient.get<BacktestRunItem[]>('/api/backtests');
      return res.data;
    },
    { freshTtlMs: 60_000, forceRefresh }
  );
}

export async function launchBacktest(payload: {
  symbol: string;
  resolution: string;
  strategy: 'SMA_CROSS' | 'RSI_MEAN_REVERSION' | 'BOLLINGER_BANDS';
  days?: number;
  initialCash?: number;
}): Promise<BacktestRunItem> {
  const nowSec = Math.floor(Date.now() / 1000);
  const fromEpochSec = nowSec - (payload.days ?? 30) * 86400;
  const params =
    payload.strategy === 'SMA_CROSS'
      ? { fast: 10, slow: 30 }
      : payload.strategy === 'RSI_MEAN_REVERSION'
        ? { period: 14, oversold: 30, overbought: 70 }
        : { period: 20, stdDev: 2 };

  const res = await apiClient.post<BacktestRunItem>('/api/backtests', {
    symbol: payload.symbol,
    resolution: payload.resolution,
    fromEpochSec,
    toEpochSec: nowSec,
    strategy: payload.strategy,
    params,
    initialCash: payload.initialCash ?? 100000,
  });
  invalidateCache('backtests:');
  return res.data;
}

// ── Stress Testing IA & Risque Avancé ────────────────────────────────────────

export interface StressRunItem {
  id: number;
  scenarioName: string;
  modelName?: string;
  targetKey?: string;
  status: string;
  createdAt: string;
}

export interface StressScenarioItem {
  id: number;
  name: string;
  description?: string;
}

export interface StressModelItem {
  id: number;
  name: string;
  modelType: string;
  targetKey: string;
}

export interface PortfolioRiskAnalyticsItem {
  portfolioEquity: number;
  totalExposurePct: number;
  var95Pct: number | null;
  var95Amount: number | null;
  cvar95Amount: number | null;
  annualizedVolatilityPct: number | null;
  currentDrawdownPct: number;
  maxHistoricalDrawdownPct: number;
  hhi: number;
  hhiLevel: string;
  activeAlerts: Array<{ id: number; severity: string; title: string; suggestion: string }>;
}

export async function getStressOverview(): Promise<{
  runs: StressRunItem[];
  scenarios: StressScenarioItem[];
  models: StressModelItem[];
}> {
  const [runs, scenarios, models] = await Promise.all([
    apiClient.get<StressRunItem[]>('/api/stress/runs').then((r) => r.data).catch(() => []),
    apiClient.get<StressScenarioItem[]>('/api/stress/scenarios').then((r) => r.data).catch(() => []),
    apiClient.get<StressModelItem[]>('/api/stress/models').then((r) => r.data).catch(() => []),
  ]);
  return { runs, scenarios, models };
}

export async function launchStressRun(scenarioId: number, modelId: number): Promise<StressRunItem> {
  const res = await apiClient.post<StressRunItem>('/api/stress/runs', { scenarioId, modelId });
  return res.data;
}

export async function getPortfolioRiskAnalytics(
  forceRefresh = false
): Promise<PortfolioRiskAnalyticsItem> {
  return cachedFetch(
    'risk:analytics',
    async () => {
      const res = await apiClient.get<PortfolioRiskAnalyticsItem>(
        '/api/risk/portfolio-analytics',
        { params: { sessionId: 0 } }
      );
      return res.data;
    },
    { freshTtlMs: 60_000, forceRefresh }
  );
}

// ── Fondamentaux & Actuariat ─────────────────────────────────────────────────

export interface FundamentalRatiosResponse {
  symbol: string;
  ratios: Array<{
    key: string;
    label: string;
    category: string;
    formattedValue: string;
    benchmarkText?: string;
  }>;
}

export interface TradingActuarialItem {
  currentCapital: number;
  winRatePct: number;
  rewardRiskRatio: number;
  lundbergRuinProbability: number;
  optimalKellyFractionPct: number;
  actuarialSafePositionSizePct: number;
  maxSafeLeverage: number;
  actuarialEvtVaR95: number;
  actuarialEvtVaR99: number;
  evtDiagnosis: string;
}

export async function getFundamentalRatios(symbol: string): Promise<FundamentalRatiosResponse> {
  return cachedFetch(
    `fund:ratios:${symbol.toUpperCase()}`,
    async () => {
      const res = await apiClient.get<FundamentalRatiosResponse>('/api/fundamentals/ratios', {
        params: { symbol },
      });
      return res.data;
    },
    { freshTtlMs: 30 * 60 * 1000, persist: true }
  );
}

export async function getTradingActuarial(): Promise<TradingActuarialItem> {
  const res = await apiClient.get<TradingActuarialItem>('/api/actuary/trading-risk', {
    params: { sessionId: 0 },
  });
  return res.data;
}

// ── Réclamations Support ─────────────────────────────────────────────────────

export interface ReclamationTicket {
  id: number;
  category: string;
  subject: string;
  description: string;
  priority: string;
  status: string;
  adminResponse?: string | null;
  createdAt: string;
}

export async function getMyReclamations(forceRefresh = false): Promise<ReclamationTicket[]> {
  return cachedFetch(
    'reclamations:mine',
    async () => {
      const res = await apiClient.get<ReclamationTicket[]>('/api/reclamations/mine');
      return res.data;
    },
    { freshTtlMs: 45_000, forceRefresh }
  );
}

export async function submitReclamation(payload: {
  category: string;
  subject: string;
  description: string;
  priority: string;
}): Promise<ReclamationTicket> {
  const res = await apiClient.post<ReclamationTicket>('/api/reclamations', payload);
  invalidateCache('reclamations:');
  return res.data;
}

// ── Console Admin Mobile (Kick / Ban / Débannir) ─────────────────────────────

export interface AdminUserItem {
  id: number;
  email: string;
  pseudo?: string;
  role: 'USER' | 'ADMIN';
  authProvider?: string;
  banned?: boolean;
  bannedUntil?: string | null;
  banReason?: string | null;
}

export interface AdminOverviewData {
  totalUsers: number;
  bannedUsers?: number;
  totalTrades: number;
  totalPortfolios: number;
  totalStressRuns: number;
}

export async function getAdminDashboard(): Promise<{
  overview: AdminOverviewData;
  users: AdminUserItem[];
}> {
  const [ov, us] = await Promise.all([
    apiClient.get<AdminOverviewData>('/api/admin/platform/overview'),
    apiClient.get<AdminUserItem[]>('/api/admin/platform/users'),
  ]);
  return { overview: ov.data, users: us.data };
}

export async function adminKickUser(userId: number, reason?: string): Promise<AdminUserItem> {
  const res = await apiClient.post<AdminUserItem>(
    `/api/admin/platform/users/${userId}/kick`,
    { reason: reason?.trim() || undefined }
  );
  return res.data;
}

export async function adminBanUser(
  userId: number,
  reason?: string,
  durationHours?: number | null
): Promise<AdminUserItem> {
  const res = await apiClient.post<AdminUserItem>(
    `/api/admin/platform/users/${userId}/ban`,
    {
      reason: reason?.trim() || undefined,
      durationHours: durationHours ?? null,
    }
  );
  return res.data;
}

export async function adminUnbanUser(userId: number): Promise<AdminUserItem> {
  const res = await apiClient.post<AdminUserItem>(
    `/api/admin/platform/users/${userId}/unban`
  );
  return res.data;
}

// ── Wallet Cartes : Retrait total & Suppression ──────────────────────────────

export async function withdrawAllFromWalletCard(cardId: number): Promise<WalletDeck> {
  const res = await apiClient.post<WalletDeck>(
    `/api/portfolio/wallet-cards/${cardId}/withdraw-all`,
    {},
    { params: { sessionId: 0 } }
  );
  setCache('wallet:deck', res.data);
  return res.data;
}

export async function deleteWalletCard(cardId: number): Promise<WalletDeck> {
  const res = await apiClient.delete<WalletDeck>(`/api/portfolio/wallet-cards/${cardId}`, {
    params: { sessionId: 0 },
  });
  setCache('wallet:deck', res.data);
  return res.data;
}

// ── Portfolio Structurer HDSF ────────────────────────────────────────────────

export interface StructurerAllocationItem {
  symbol: string;
  assetClass: string;
  sectorDomain: string;
  currentPrice: number;
  annualVolatilityPct: number;
  finalWeightPct: number;
  targetValue: number;
  targetUnits: number;
  deltaValue: number;
  rebalanceAction: 'BUY' | 'SELL' | 'HOLD';
}

export interface StructurerResponse {
  objectiveTitle: string;
  totalCapital: number;
  riskyCapital: number;
  cashShieldPct: number;
  cashShieldAmount: number;
  structuredMetrics: {
    annualVolatilityPct: number;
    var95Pct: number;
    var95Amount: number;
    cvar95Pct: number;
    maxDrawdownPct: number;
    annualizedReturnPct: number;
    sharpeRatio: number;
    sortinoRatio: number;
  };
  lossReduction: {
    cvarReductionPct: number;
    varReductionPct: number;
    volatilityReductionPct: number;
    drawdownReductionPct: number;
    savedTailLossAmount: number;
    diversificationScore: number;
  };
  allocations: StructurerAllocationItem[];
}

export async function runPortfolioStructurer(payload: {
  totalCapital?: number | null;
  minCashFloorPct?: number;
  maxSingleAssetWeightPct?: number;
  maxAcceptableTailLossPct?: number;
  lookbackDays?: number;
}): Promise<StructurerResponse> {
  const res = await apiClient.post<StructurerResponse>('/api/portfolio/structurer', payload, {
    params: { sessionId: 0 },
  });
  return res.data;
}

// ── Strategy Lab Automatisé ──────────────────────────────────────────────────

export type StrategyType =
  | 'SMA_CROSS'
  | 'RSI'
  | 'SMA_SENTIMENT'
  | 'TREND_MACD_ADX'
  | 'BOLLINGER_MEAN_REVERSION'
  | 'DONCHIAN_TURTLE_BREAKOUT'
  | 'DUAL_MOMENTUM_QUALITY';

export interface StrategyItem {
  id: number;
  name: string;
  strategyType: StrategyType;
  symbols: string[];
  resolution: string;
  autoTrade: boolean;
  positionSizing: string;
  sizingValue: number;
  status: 'RUNNING' | 'STOPPED';
  createdAt: string;
  latestSignal?: {
    symbol: string;
    signal: 'BUY' | 'SELL' | 'HOLD';
    price: number;
    ts: string;
  };
}

export async function listStrategies(forceRefresh = false): Promise<StrategyItem[]> {
  return cachedFetch(
    'strategies:list',
    async () => {
      const res = await apiClient.get<StrategyItem[]>('/api/strategies');
      return res.data;
    },
    { freshTtlMs: 30_000, forceRefresh }
  );
}

export async function createStrategy(payload: {
  name: string;
  strategyType: StrategyType;
  symbols: string[];
  resolution: string;
  autoTrade: boolean;
  sizingValue: number;
}): Promise<StrategyItem> {
  const res = await apiClient.post<StrategyItem>('/api/strategies', {
    ...payload,
    params: payload.strategyType === 'RSI' ? { period: 14, oversold: 30, overbought: 70 } : { fast: 10, slow: 30 },
    mode: 'LIVE',
    sessionId: 0,
    positionSizing: 'PCT_EQUITY',
  });
  invalidateCache('strategies:');
  return res.data;
}

export async function startStrategy(id: number): Promise<StrategyItem> {
  const res = await apiClient.post<StrategyItem>(`/api/strategies/${id}/start`);
  invalidateCache('strategies:');
  return res.data;
}

export async function stopStrategy(id: number): Promise<StrategyItem> {
  const res = await apiClient.post<StrategyItem>(`/api/strategies/${id}/stop`);
  invalidateCache('strategies:');
  return res.data;
}

export async function deleteStrategy(id: number): Promise<void> {
  await apiClient.delete(`/api/strategies/${id}`);
  invalidateCache('strategies:');
}

// ── Défis & Challenges Personnalisés ─────────────────────────────────────────

export interface ChallengeCandle {
  step: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  hint?: string | null;
}

export interface CustomChallengeItem {
  id: number;
  creatorName: string;
  assetName: string;
  assetSymbol: string;
  category: string;
  description: string;
  durationMinutes: number;
  initialPrice: number;
  initialCapital: number;
  maxLeverage: number;
  status: string;
  trajectory?: ChallengeCandle[];
}

export interface ChallengeLeaderRow {
  rank: number;
  userName?: string;
  pseudo?: string;
  netPnl: number;
  returnPct: number;
  tradesCount: number;
}

export async function getActiveChallenges(forceRefresh = false): Promise<CustomChallengeItem[]> {
  return cachedFetch(
    'challenges:active',
    async () => {
      const res = await apiClient.get<CustomChallengeItem[]>('/api/challenges/active');
      return Array.isArray(res.data) ? res.data : [];
    },
    { freshTtlMs: 90_000, forceRefresh }
  );
}

export async function getChallengeDetail(id: number): Promise<CustomChallengeItem> {
  const res = await apiClient.get<CustomChallengeItem>(`/api/challenges/${id}`);
  return res.data;
}

export async function submitChallengeRun(
  challengeId: number,
  payload: {
    netPnl: number;
    returnPct: number;
    maxDrawdownPct: number;
    tradesCount: number;
    equityCurve: number[];
  }
): Promise<void> {
  await apiClient.post(`/api/challenges/${challengeId}/submit`, {
    challengeId,
    ...payload,
  });
}

export async function getChallengeLeaderboard(id: number): Promise<ChallengeLeaderRow[]> {
  const res = await apiClient.get<ChallengeLeaderRow[]>(`/api/challenges/${id}/leaderboard`);
  return Array.isArray(res.data) ? res.data : [];
}

// ── Duel Jouable & Salles Arène ──────────────────────────────────────────────

export interface DuelFullScenario extends DuelScenarioItem {
  priceTrajectory: Array<{
    step: number;
    open: number;
    high: number;
    low: number;
    close: number;
    hint?: string | null;
  }>;
}

export async function getDuelScenarioDetail(scenarioId: string): Promise<DuelFullScenario> {
  const res = await apiClient.get<DuelFullScenario>(
    `/api/duels/scenarios/${encodeURIComponent(scenarioId)}`
  );
  return res.data;
}

export async function submitDuelRun(payload: {
  matchId?: number;
  inviteToken?: string;
  netPnl: number;
  returnPct: number;
  maxDrawdownPct: number;
  tradesCount: number;
  equityCurve: number[];
}): Promise<DuelMatchItem> {
  const res = await apiClient.post<DuelMatchItem>('/api/duels/submit', payload);
  invalidateCache('duels:mine');
  invalidateCache('duels:leaderboard');
  return res.data;
}

// ── Fondamentaux complets + Actuariat complet ────────────────────────────────

export interface CompanyProfileData {
  symbol: string;
  name: string;
  country?: string;
  exchange?: string;
  marketCapitalization?: number;
  finnhubIndustry?: string;
  sector?: string;
}

export interface CompanyCompareData {
  symbols: string[];
  comparisonRows: Array<{
    label: string;
    formattedValues: Record<string, string>;
    bestSymbol?: string | null;
  }>;
}

export async function getCompanyProfile(symbol: string): Promise<CompanyProfileData> {
  return cachedFetch(
    `fund:profile:${symbol.toUpperCase()}`,
    async () => {
      const res = await apiClient.get<CompanyProfileData>('/api/fundamentals/profile', {
        params: { symbol },
      });
      return res.data;
    },
    { freshTtlMs: 30 * 60 * 1000, persist: true }
  );
}

export async function compareTwoCompanies(symbols: string[]): Promise<CompanyCompareData> {
  const key = symbols.map((s) => s.toUpperCase()).sort().join(':');
  return cachedFetch(
    `fund:cmp:${key}`,
    async () => {
      const res = await apiClient.post<CompanyCompareData>('/api/fundamentals/compare', symbols);
      return res.data;
    },
    { freshTtlMs: 30 * 60 * 1000, persist: true }
  );
}

export interface ActuarialPricingData {
  productLabel: string;
  purePremium: number;
  commercialPremium: number;
  monthlyPremium: number;
  lossRatio: number;
  combinedRatio: number;
  isProfitable: boolean;
  underwritingAssessment: string;
}

export async function calculateActuarialPricing(payload: {
  productType: 'AUTO' | 'HEALTH' | 'HOME' | 'LIFE' | 'COMMERCIAL';
  age: number;
  bonusMalus: number;
  coverageAmount: number;
  deductible: number;
  geographicalZone: 'A' | 'B' | 'C';
  historyClaimsCount: number;
  portfolioSize: number;
}): Promise<ActuarialPricingData> {
  const res = await apiClient.post<ActuarialPricingData>('/api/actuary/pricing', payload);
  return res.data;
}

// ── Admin Complet (Certifications + Réclamations Admin) ──────────────────────

export interface AdminCertItem {
  badgeId: number;
  userId: number;
  userEmail: string;
  userName: string;
  badgeCode: string;
  certificateTitle: string;
  quizScorePct: number;
  rewarded: boolean;
  recommendedPreset?: {
    rewardTitle: string;
    cashBonusAmount: number;
    xpBonusPoints: number;
  };
}

export interface AdminCertDashboard {
  totalCertifications: number;
  pendingRewardsCount: number;
  rewardedCount: number;
  certifications: AdminCertItem[];
}

export interface AdminReclamationItem {
  id: number;
  userPseudo: string;
  userEmail: string;
  category: string;
  subject: string;
  description: string;
  priority: string;
  status: string;
  adminResponse?: string | null;
  createdAt: string;
}

export async function getAdminCertifications(): Promise<AdminCertDashboard> {
  const res = await apiClient.get<AdminCertDashboard>('/api/admin/certifications');
  return res.data;
}

export async function grantAdminCertReward(userId: number, badgeCode: string): Promise<void> {
  await apiClient.post('/api/admin/certifications/grant', { userId, badgeCode });
}

export async function getAdminReclamations(): Promise<AdminReclamationItem[]> {
  const res = await apiClient.get<{ reclamations: AdminReclamationItem[] }>(
    '/api/admin/reclamations'
  );
  return res.data.reclamations || [];
}

export async function respondAdminReclamation(
  reclamationId: number,
  status: 'IN_PROGRESS' | 'RESOLVED' | 'REJECTED',
  adminResponse: string
): Promise<void> {
  await apiClient.put(`/api/admin/reclamations/${reclamationId}/respond`, {
    status,
    adminResponse,
  });
}
