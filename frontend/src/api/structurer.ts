import api from './axios';

export interface PortfolioStructurerRequest {
  symbols?: string[];
  totalCapital?: number | null;
  alphaGmv?: number;
  betaErc?: number;
  gammaCvar?: number;
  lambdaIdd?: number;
  maxSingleAssetWeightPct?: number;
  minCashFloorPct?: number;
  maxAcceptableTailLossPct?: number;
  shrinkageDelta?: number;
  lookbackDays?: number;
}

export interface StructurerFormulaStep {
  stepNumber: number;
  title: string;
  symbolTag: string;
  equation: string;
  explanation: string;
  numericResult: string;
}

export interface StructurerRiskProfile {
  annualVolatilityPct: number;
  downsideDeviationPct: number;
  var95Pct: number;
  var95Amount: number;
  cvar95Pct: number;
  cvar95Amount: number;
  maxDrawdownPct: number;
  annualizedReturnPct: number;
  sharpeRatio: number;
  sortinoRatio: number;
}

export interface StructurerLossReductionSummary {
  cvarReductionPct: number;
  varReductionPct: number;
  volatilityReductionPct: number;
  drawdownReductionPct: number;
  savedTailLossAmount: number;
  diversificationScore: number;
}

export interface StructuredAssetAllocation {
  symbol: string;
  assetClass: string;
  sectorDomain: string;
  currentPrice: number;
  annualVolatilityPct: number;
  downsideDevPct: number;
  assetMaxDrawdownPct: number;
  betaVsSpy: number;
  gmvWeightPct: number;
  ercWeightPct: number;
  minCvarWeightPct: number;
  iddWeightPct: number;
  ensembleRiskyWeightPct: number;
  finalWeightPct: number;
  targetValue: number;
  targetUnits: number;
  currentValue: number;
  currentWeightPct: number;
  deltaValue: number;
  rebalanceAction: 'BUY' | 'SELL' | 'HOLD';
  dataSource: 'REAL_CANDLES' | 'MULTI_FACTOR_CALIBRATED' | string;
}

export interface StructurerSimulationPoint {
  dayIndex: number;
  label: string;
  baselineEquity: number;
  structuredEquity: number;
  baselineDrawdownPct: number;
  structuredDrawdownPct: number;
}

export interface PortfolioStructurerResponse {
  objectiveTitle: string;
  baselineMode: 'CURRENT_PORTFOLIO' | 'EQUAL_WEIGHT_BENCHMARK' | string;
  observationDays: number;
  calculatedAt: string;
  alphaGmv: number;
  betaErc: number;
  gammaCvar: number;
  lambdaIdd: number;
  shrinkageDelta: number;
  totalCapital: number;
  riskyCapital: number;
  cashShieldPct: number;
  cashShieldAmount: number;
  thetaRisky: number;
  minCashFloorPct: number;
  maxSingleAssetWeightPct: number;
  maxAcceptableTailLossPct: number;
  rawEnsembleCvar95Pct: number;
  shockMultiplier: number;
  masterFormulaLatex: string;
  numericalSubstitutionText: string;
  formulaSteps: StructurerFormulaStep[];
  baselineMetrics: StructurerRiskProfile;
  structuredMetrics: StructurerRiskProfile;
  lossReduction: StructurerLossReductionSummary;
  allocations: StructuredAssetAllocation[];
  simulationCurve: StructurerSimulationPoint[];
}

export const runPortfolioStructurer = async (
  request: PortfolioStructurerRequest,
  sessionId = 0
): Promise<PortfolioStructurerResponse> => {
  const res = await api.post<PortfolioStructurerResponse>(
    '/api/portfolio/structurer',
    request,
    { params: { sessionId } }
  );
  return res.data;
};
