import api from './axios';

export type StrategyType =
  | 'SMA_CROSS'
  | 'RSI'
  | 'SMA_SENTIMENT'
  | 'PORTFOLIO_ADVISOR'
  | 'TREND_MACD_ADX'
  | 'BOLLINGER_MEAN_REVERSION'
  | 'DONCHIAN_TURTLE_BREAKOUT'
  | 'DUAL_MOMENTUM_QUALITY';
export type StrategyMode = 'LIVE';
export type StrategyStatus = 'RUNNING' | 'STOPPED';
export type PositionSizingType = 'FIXED_NOTIONAL' | 'PCT_EQUITY';
export type SignalType = 'BUY' | 'SELL' | 'HOLD';

export interface Strategy {
  id: number;
  name: string;
  strategyType: StrategyType;
  symbols: string[];
  syncWithPortfolio?: boolean;
  resolution: string;
  params: Record<string, any>;
  mode: StrategyMode;
  sessionId: number;
  autoTrade: boolean;
  positionSizing: PositionSizingType;
  sizingValue: number;
  riskRules?: Record<string, any>;
  status: StrategyStatus;
  createdAt: string;
  latestSignal?: StrategySignal;
}

export interface StrategySignal {
  id: number;
  strategyId: number;
  ts: string;
  symbol: string;
  signal: SignalType;
  price: number;
  explanation: Record<string, any>;
}

export interface StrategyExecution {
  id: number;
  strategyId: number;
  ts: string;
  symbol: string;
  side: 'BUY' | 'SELL';
  quantity: number;
  price: number;
  orderResult: Record<string, any>;
}

export interface StrategyPerformance {
  strategyId: number;
  totalSignals: number;
  buySignals: number;
  sellSignals: number;
  holdSignals: number;
  totalExecutions: number;
  totalVolume: number;
  winRatePct: number;
  realizedPnl: number;
  returnPct: number;
  maxDrawdownPct: number;
}

export interface CreateStrategyParams {
  name: string;
  strategyType: StrategyType;
  symbols: string[];
  syncWithPortfolio?: boolean;
  resolution?: string;
  params: Record<string, any>;
  mode?: StrategyMode;
  sessionId?: number;
  autoTrade?: boolean;
  positionSizing?: PositionSizingType;
  sizingValue?: number;
  riskRules?: Record<string, any>;
}

export interface UpdateStrategyParams {
  name?: string;
  symbols?: string[];
  syncWithPortfolio?: boolean;
  resolution?: string;
  params?: Record<string, any>;
  autoTrade?: boolean;
  positionSizing?: PositionSizingType;
  sizingValue?: number;
  riskRules?: Record<string, any>;
}

export async function listStrategies(): Promise<Strategy[]> {
  const res = await api.get<Strategy[]>('/api/strategies');
  return res.data;
}

export async function getStrategy(id: number): Promise<Strategy> {
  const res = await api.get<Strategy>(`/api/strategies/${id}`);
  return res.data;
}

export async function createStrategy(data: CreateStrategyParams): Promise<Strategy> {
  const res = await api.post<Strategy>('/api/strategies', data);
  return res.data;
}

export async function updateStrategy(id: number, data: UpdateStrategyParams): Promise<Strategy> {
  const res = await api.put<Strategy>(`/api/strategies/${id}`, data);
  return res.data;
}

export async function deleteStrategy(id: number): Promise<void> {
  await api.delete(`/api/strategies/${id}`);
}

export async function startStrategy(id: number): Promise<Strategy> {
  const res = await api.post<Strategy>(`/api/strategies/${id}/start`);
  return res.data;
}

export async function stopStrategy(id: number): Promise<Strategy> {
  const res = await api.post<Strategy>(`/api/strategies/${id}/stop`);
  return res.data;
}

export async function getSignals(id: number, limit: number = 100): Promise<StrategySignal[]> {
  const res = await api.get<StrategySignal[]>(`/api/strategies/${id}/signals`, { params: { limit } });
  return res.data;
}

export async function getExecutions(id: number, limit: number = 100): Promise<StrategyExecution[]> {
  const res = await api.get<StrategyExecution[]>(`/api/strategies/${id}/executions`, { params: { limit } });
  return res.data;
}

export async function getPerformance(id: number): Promise<StrategyPerformance> {
  const res = await api.get<StrategyPerformance>(`/api/strategies/${id}/performance`);
  return res.data;
}

// =========================================================================
// Portfolio-Linked 5-Pillar Quantitative Strategy Advisor
// =========================================================================

export interface StrategyPolicyParams {
  maxPositionWeightPct: number;
  stopLossPct: number;
  takeProfitPct: number;
  minCashReservePct: number;
}

export interface PillarScore {
  code: string;
  label: string;
  score: number;
  maxAbsScore: number;
  status: 'BULLISH' | 'NEUTRAL' | 'BEARISH' | 'ALERT' | string;
  metricSummary: string;
  detail: string;
}

export interface TechnicalSnapshot {
  ema9: number;
  ema21: number;
  sma50: number;
  rsi14: number;
  macdHistogram: number;
  bollingerPctB: number;
  atrPct: number;
  trendRegime: string;
  sentimentLabel: string;
  newsArticles48h: number;
  positiveNews48h: number;
  negativeNews48h: number;
  candlesUsed: number;
  dataSource: string;
}

export interface StrategyBenchmark {
  strategyCode: string;
  strategyName: string;
  category: string;
  description: string;
  keyIndicators: string;
  recommended: boolean;
  rank: number;
  winRatePct: number;
  totalActionableSignals: number;
  winningSignals: number;
  losingSignals: number;
  avgSignalReturnPct: number;
  profitFactor: number;
  cumulativeReturnPct: number;
  maxDrawdownPct: number;
  reliabilityScore: number;
  recommendationReason: string;
  currentBuyCount: number;
  currentHoldCount: number;
  currentSellCount: number;
}

export interface AssetStrategyVote {
  strategyCode: string;
  strategyName: string;
  signal: SignalType;
  actionCode: string;
  actionLabel: string;
  score: number;
  historicalWinRatePct: number;
  totalHistoricalSignals: number;
  winningHistoricalSignals: number;
  avgSignalReturnPct: number;
  profitFactor: number;
  bestForAsset: boolean;
  rationale: string;
  keyMetrics: string;
}

export interface PositionStrategyAdvice {
  symbol: string;
  assetClass: string;
  quantityHeld: number;
  avgCost: number;
  currentPrice: number;
  marketValue: number;
  unrealizedPnl: number;
  unrealizedPnlPct: number;
  portfolioWeightPct: number;
  configuredStopLoss?: number | null;
  configuredTakeProfit?: number | null;
  signal: SignalType;
  actionCode: 'BUY_MORE' | 'HOLD' | 'TRIM_PROFIT' | 'REBALANCE_TRIM' | 'SELL_EXIT' | string;
  actionLabel: string;
  compositeScore: number;
  confidencePct: number;
  riskLevel: 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL' | string;
  suggestedOrderSide: 'BUY' | 'SELL' | 'NONE' | string;
  suggestedQuantity: number;
  suggestedNotionalUsd: number;
  suggestedPercentOfPosition: number;
  suggestedStopLoss: number;
  suggestedTakeProfit: number;
  riskRewardRatio: number;
  headlineSummary: string;
  detailedRationale: string;
  actionPlan: string;
  activeStrategyCode?: string;
  activeStrategyName?: string;
  bestStrategyCode?: string;
  bestStrategyName?: string;
  bestStrategyWinRatePct?: number;
  strategyComparison?: AssetStrategyVote[];
  pillars: PillarScore[];
  technicals: TechnicalSnapshot;
}

export interface PortfolioStrategyAdviceResponse {
  evaluatedAt: string;
  sessionId: number;
  totalEquity: number;
  cashBalance: number;
  cashRatioPct: number;
  totalPositions: number;
  buyMoreCount: number;
  holdCount: number;
  sellOrTrimCount: number;
  activeStrategyCode?: string;
  activeStrategyName?: string;
  policy: StrategyPolicyParams;
  recommendedStrategy?: StrategyBenchmark | null;
  strategyLeaderboard?: StrategyBenchmark[];
  positions: PositionStrategyAdvice[];
}

export async function getPortfolioStrategyAdvice(params?: {
  sessionId?: number;
  maxPositionWeightPct?: number;
  stopLossPct?: number;
  takeProfitPct?: number;
  minCashReservePct?: number;
  strategyType?: string;
}): Promise<PortfolioStrategyAdviceResponse> {
  const res = await api.get<PortfolioStrategyAdviceResponse>('/api/strategies/portfolio-advisor', {
    params,
  });
  return res.data;
}

export async function syncPortfolioStrategy(params?: {
  sessionId?: number;
  maxPositionWeightPct?: number;
  stopLossPct?: number;
  takeProfitPct?: number;
  autoTrade?: boolean;
  strategyType?: string;
}): Promise<Strategy> {
  const res = await api.post<Strategy>('/api/strategies/sync-portfolio', null, { params });
  return res.data;
}

export async function evaluateStrategyNow(id: number): Promise<StrategySignal[]> {
  const res = await api.post<StrategySignal[]>(`/api/strategies/${id}/evaluate`);
  return res.data;
}

export async function purgeRedundantHoldSignals(
  id: number
): Promise<{ strategyId: number; deletedCount: number; remainingCount: number }> {
  const res = await api.delete<{ strategyId: number; deletedCount: number; remainingCount: number }>(
    `/api/strategies/${id}/signals/redundant-holds`
  );
  return res.data;
}
