import axios from './axios';

export type ArenaTimeframe = '1m' | '3m' | '5m' | '15m' | '30m' | '1h' | '1D' | '1W' | '1M';

export const ARENA_TIMEFRAMES: ArenaTimeframe[] = ['1m', '3m', '5m', '15m', '30m', '1h', '1D', '1W', '1M'];

export interface ArenaAssetMeta {
  symbol: string;
  name: string;
  category: string;
  sector: string;
  firstYear: number;
  lastYear: number;
  color: string;
  binanceSymbol?: string | null;
  fallbackStartPrice: number;
  description: string;
}

export interface ArenaCrisisEvent {
  timeSec: number;
  headline: string;
  severity: string;
  source: string;
  shockMultiplier: number;
  hint: string;
}

export interface ArenaPresetSession {
  id: string;
  name: string;
  subtitle: string;
  eraLabel: string;
  difficulty: string;
  themeColor: string;
  startDate: string;
  endDate: string;
  recommendedTimeframe: ArenaTimeframe;
  nextPresetId: string;
  historicalMaxDrawdown: number;
  vixPeak: number;
  assets: string[];
  lore: string;
  gmBriefing: string;
  historicalEvents: ArenaCrisisEvent[];
}

export interface ArenaCandle {
  epochSec: number;
  dateLabel: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface ArenaSeriesResponse {
  symbol: string;
  assetName: string;
  category: string;
  timeframe: ArenaTimeframe;
  sourceType: string;
  sourceLabel: string;
  currentPrice: number;
  changePct: number;
  periodHigh: number;
  periodLow: number;
  currentEpochSec: number;
  currentDateLabel: string;
  candles: ArenaCandle[];
}

export interface ArenaAssetQuote {
  symbol: string;
  name: string;
  category: string;
  color: string;
  price: number;
  prevPrice: number;
  changePct: number;
  dayHigh: number;
  dayLow: number;
  sourceType: string;
}

export interface ArenaSpotPosition {
  symbol: string;
  quantity: number;
  avgEntryPrice: number;
  marketPrice: number;
  marketValue: number;
  unrealizedPnl: number;
  returnPct: number;
}

export interface ArenaFutureContract {
  id: string;
  symbol: string;
  contractType: 'LONG_FUTURE' | 'SHORT_FUTURE' | 'SCHEDULED_BUY' | 'SCHEDULED_SELL';
  status: 'SCHEDULED' | 'OPEN' | 'SETTLED' | 'LIQUIDATED' | 'CANCELLED';
  margin: number;
  leverage: number;
  notional: number;
  entryPrice: number;
  markPrice: number;
  exitPrice?: number;
  unrealizedPnl: number;
  realizedPnl: number;
  createdStep: number;
  executeAtStep: number;
  expiryStep: number;
  createdEpochSec: number;
  note?: string;
  launchedByGm?: boolean;
}

export interface ArenaTradeRecord {
  id: string;
  symbol: string;
  side: string;
  quantity: number;
  price: number;
  notional: number;
  realizedPnl: number;
  step: number;
  historicalDate: string;
  note: string;
}

export interface ArenaEquityPoint {
  step: number;
  epochSec: number;
  dateLabel: string;
  equity: number;
}

export interface ArenaParticipant {
  participantKey: string;
  userId?: number | null;
  displayName: string;
  isAiBot: boolean;
  botStyle?: string | null;
  isGameMaster: boolean;
  cashBalance: number;
  equity: number;
  returnPct: number;
  realizedPnl: number;
  unrealizedPnl: number;
  maxDrawdownPct: number;
  actionsCount: number;
  futuresCount: number;
  score: number;
  rankGrade: string;
  positions: ArenaSpotPosition[];
  futures: ArenaFutureContract[];
  trades: ArenaTradeRecord[];
  equityCurve: ArenaEquityPoint[];
}

export interface ArenaFutureCall {
  id: string;
  symbol: string;
  direction: 'LONG' | 'SHORT';
  executionMode: 'OPEN_CALL' | 'COLLECTIVE_EXECUTE';
  leverage: number;
  createdStep: number;
  executeAtStep: number;
  expiryStep: number;
  suggestedAllocationPct: number;
  referencePrice: number;
  launchedBy: string;
  note: string;
  status: 'ACTIVE' | 'EXECUTED' | 'EXPIRED';
}

export interface ArenaRoomEvent {
  id: string;
  step: number;
  historicalDate: string;
  type: string;
  severity: string;
  title: string;
  detail: string;
  actor: string;
}

export interface ArenaRoomState {
  id: number;
  roomCode: string;
  title: string;
  presetId: string;
  nextPresetId: string;
  sessionIndex: number;
  hostUserId: number;
  hostName: string;
  status: 'LOBBY' | 'ACTIVE' | 'PAUSED' | 'ORDERS_FROZEN' | 'SETTLED';
  startDate: string;
  endDate: string;
  activeTimeframe: ArenaTimeframe;
  currentStep: number;
  totalSteps: number;
  currentEpochSec: number;
  currentDateLabel: string;
  initialCapital: number;
  maxLeverage: number;
  playbackSpeed: number;
  autoPlay: boolean;
  futuresEnabled: boolean;
  ordersFrozen: boolean;
  includeAiBots: boolean;
  dataSourceSummary: string;
  assets: ArenaAssetMeta[];
  assetQuotes: Record<string, ArenaAssetQuote>;
  participants: ArenaParticipant[];
  futuresCalls: ArenaFutureCall[];
  eventsLog: ArenaRoomEvent[];
  createdAt: string;
}

export interface ArenaRoomSummary {
  id: number;
  roomCode: string;
  title: string;
  presetId: string;
  sessionIndex: number;
  status: string;
  startDate: string;
  endDate: string;
  activeTimeframe: ArenaTimeframe;
  currentStep: number;
  totalSteps: number;
  initialCapital: number;
  participantCount: number;
  futuresEnabled: boolean;
  ordersFrozen: boolean;
  hostUserId?: number;
  gameMasterName: string;
  assets: string[];
  createdAt: string;
}

export interface ArenaLeaderboardEntry {
  rank: number;
  runId: number;
  traderName: string;
  bossId: string;
  bossName: string;
  finalEquity: number;
  netPnl: number;
  returnPct: number;
  maxDrawdownPct: number;
  survivalSeconds: number;
  survived: boolean;
  rankGrade: string;
  score: number;
  date: string;
}

export interface CreateRoomPayload {
  title?: string;
  presetId?: string;
  assets?: string[];
  startDate?: string;
  endDate?: string;
  activeTimeframe?: ArenaTimeframe;
  initialCapital?: number;
  maxLeverage?: number;
  includeAiBots?: boolean;
  futuresEnabled?: boolean;
}

export interface GmMomentPayload {
  action:
    | 'START'
    | 'PAUSE'
    | 'RESUME'
    | 'FREEZE_ORDERS'
    | 'UNFREEZE_ORDERS'
    | 'STEP'
    | 'TOGGLE_AUTO_PLAY'
    | 'SET_SPEED'
    | 'SET_TIMEFRAME'
    | 'INJECT_EVENT'
    | 'SETTLE'
    | 'TRANSFER_GM';
  steps?: number;
  playbackSpeed?: number;
  autoPlay?: boolean;
  timeframe?: ArenaTimeframe;
  headline?: string;
  severity?: string;
  assetSymbol?: string;
  shockPct?: number;
  transferToUserId?: number;
}

export interface GmLaunchFuturePayload {
  mode: 'TOGGLE_FUTURES' | 'OPEN_CALL' | 'COLLECTIVE_EXECUTE' | 'SETTLE_MATURED';
  enabled?: boolean;
  symbol?: string;
  direction?: 'LONG' | 'SHORT';
  leverage?: number;
  maturitySteps?: number;
  executeDelaySteps?: number;
  allocationPct?: number;
  marginAmount?: number;
  note?: string;
}

export interface GmPassSessionPayload {
  nextPresetId?: string;
  customTitle?: string;
  customStartDate?: string;
  customEndDate?: string;
  customAssets?: string[];
  customTimeframe?: ArenaTimeframe;
  carryOverCapital?: boolean;
}

export const getArenaPresets = async (): Promise<ArenaPresetSession[]> => {
  const res = await axios.get<ArenaPresetSession[]>('/api/arena/presets');
  return res.data;
};

export const getArenaAssets = async (): Promise<ArenaAssetMeta[]> => {
  const res = await axios.get<ArenaAssetMeta[]>('/api/arena/assets');
  return res.data;
};

export const listArenaRooms = async (): Promise<ArenaRoomSummary[]> => {
  const res = await axios.get<ArenaRoomSummary[]>('/api/arena/rooms');
  return res.data;
};

export const createArenaRoom = async (payload: CreateRoomPayload): Promise<ArenaRoomState> => {
  const res = await axios.post<ArenaRoomState>('/api/arena/rooms', payload);
  return res.data;
};

export const getArenaRoomState = async (roomCode: string): Promise<ArenaRoomState> => {
  const res = await axios.get<ArenaRoomState>(`/api/arena/rooms/${encodeURIComponent(roomCode)}`);
  return res.data;
};

export const joinArenaRoom = async (roomCode: string): Promise<ArenaRoomState> => {
  const res = await axios.post<ArenaRoomState>(`/api/arena/rooms/${encodeURIComponent(roomCode)}/join`);
  return res.data;
};

export const deleteArenaRoom = async (roomCode: string): Promise<void> => {
  await axios.delete(`/api/arena/rooms/${encodeURIComponent(roomCode)}`);
};

export const getArenaRoomCandles = async (
  roomCode: string,
  symbol: string,
  timeframe: ArenaTimeframe
): Promise<ArenaSeriesResponse> => {
  const res = await axios.get<ArenaSeriesResponse>(
    `/api/arena/rooms/${encodeURIComponent(roomCode)}/candles`,
    { params: { symbol, timeframe } }
  );
  return res.data;
};

export const gmControlMoment = async (
  roomCode: string,
  payload: GmMomentPayload
): Promise<ArenaRoomState> => {
  const res = await axios.post<ArenaRoomState>(
    `/api/arena/rooms/${encodeURIComponent(roomCode)}/gm/moment`,
    payload
  );
  return res.data;
};

export const gmLaunchFuture = async (
  roomCode: string,
  payload: GmLaunchFuturePayload
): Promise<ArenaRoomState> => {
  const res = await axios.post<ArenaRoomState>(
    `/api/arena/rooms/${encodeURIComponent(roomCode)}/gm/futures`,
    payload
  );
  return res.data;
};

export const gmPassSession = async (
  roomCode: string,
  payload: GmPassSessionPayload
): Promise<ArenaRoomState> => {
  const res = await axios.post<ArenaRoomState>(
    `/api/arena/rooms/${encodeURIComponent(roomCode)}/gm/pass-session`,
    payload
  );
  return res.data;
};

export const submitArenaSpotOrder = async (
  roomCode: string,
  payload: { symbol: string; side: 'BUY' | 'SELL' | 'CLOSE'; quantity?: number; notionalUsd?: number }
): Promise<ArenaRoomState> => {
  const res = await axios.post<ArenaRoomState>(
    `/api/arena/rooms/${encodeURIComponent(roomCode)}/orders/spot`,
    payload
  );
  return res.data;
};

export const submitArenaFutureOrder = async (
  roomCode: string,
  payload: {
    symbol?: string;
    side: 'LONG_FUTURE' | 'SHORT_FUTURE' | 'SCHEDULED_BUY' | 'SCHEDULED_SELL' | 'CLOSE';
    leverage?: number;
    marginAmount?: number;
    expirySteps?: number;
    scheduledDelaySteps?: number;
    closeContractId?: string;
    directiveId?: string;
  }
): Promise<ArenaRoomState> => {
  const res = await axios.post<ArenaRoomState>(
    `/api/arena/rooms/${encodeURIComponent(roomCode)}/orders/future`,
    payload
  );
  return res.data;
};

export const getArenaLeaderboard = async (): Promise<ArenaLeaderboardEntry[]> => {
  const res = await axios.get<ArenaLeaderboardEntry[]>('/api/arena/leaderboard');
  return res.data;
};
