export type AuthStackParamList = {
  Login: undefined;
  Register: undefined;
  ForgotPassword: undefined;
};

export type HubStackParamList = {
  HubHome: undefined;
  PortfolioDetail: undefined;
  WalletCards: undefined;
  Structurer: undefined;
  MultiAsset: undefined;
  StrategyLab: undefined;
  Challenges: undefined;
  Academy: undefined;
  ArenaDuels: undefined;
  SocialChat: undefined;
  BacktestLab: undefined;
  Fundamentals: undefined;
  Reclamations: undefined;
  AdminMobile: undefined;
  ProfileSettings: undefined;
};

export type MainTabParamList = {
  Markets: undefined;
  Trade: { symbol?: string } | undefined;
  Journal: undefined;
  Copilot: undefined;
  Hub: { screen?: keyof HubStackParamList } | undefined;
};
