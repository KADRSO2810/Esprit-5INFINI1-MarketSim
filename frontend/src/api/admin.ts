import api from './axios';
import { CertificationReward } from './learning';

export interface UserSummary {
  id: number;
  email: string;
  pseudo?: string;
  role: 'USER' | 'ADMIN';
  authProvider?: string;
  banned?: boolean;
  bannedAt?: string | null;
  bannedUntil?: string | null;
  banReason?: string | null;
  lastKickedAt?: string | null;
  lastKickReason?: string | null;
  tokenVersion?: number;
  createdAt?: string;
}

export interface PlatformOverview {
  totalUsers: number;
  bannedUsers?: number;
  totalPortfolios: number;
  totalTrades: number;
  totalStressRuns: number;
  totalQuizAttempts: number;
  totalAiModels: number;
  serviceHealth: Record<string, boolean>;
  recentUsers: UserSummary[];
}

export interface RewardPreset {
  badgeCode: string;
  certificateTitle: string;
  rewardType: string;
  rewardTitle: string;
  cashBonusAmount: number;
  xpBonusPoints: number;
  honorsTitle: string;
  vipPrivilegeLabel: string;
  description: string;
}

export interface AdminUserCertification {
  badgeId: number;
  userId: number;
  userEmail: string;
  userName: string;
  badgeCode: string;
  certificateTitle: string;
  category: string;
  certificateId: string;
  quizScorePct: number;
  unlockedAt: string;
  currentPortfolioCash: number;
  currentPortfolioEquity: number;
  rewarded: boolean;
  reward?: CertificationReward | null;
  recommendedPreset: RewardPreset;
}

export interface AdminCertificationsDashboard {
  totalCertifications: number;
  pendingRewardsCount: number;
  rewardedCount: number;
  totalCashBonusDistributed: number;
  totalXpBonusDistributed: number;
  certifications: AdminUserCertification[];
  rewardPresets: RewardPreset[];
}

export interface GrantCertificationRewardRequest {
  userId: number;
  badgeCode: string;
  rewardType?: string;
  rewardTitle?: string;
  cashBonusAmount?: number;
  xpBonusPoints?: number;
  honorsTitle?: string;
  vipPrivilegeLabel?: string;
  adminNote?: string;
}

export const adminApi = {
  getOverview: async (): Promise<PlatformOverview> => {
    const res = await api.get<PlatformOverview>('/api/admin/platform/overview');
    return res.data;
  },

  getUsers: async (): Promise<UserSummary[]> => {
    const res = await api.get<UserSummary[]>('/api/admin/platform/users');
    return res.data;
  },

  updateUserRole: async (userId: number, role: 'USER' | 'ADMIN'): Promise<UserSummary> => {
    const res = await api.put<UserSummary>(`/api/admin/platform/users/${userId}/role?role=${role}`);
    return res.data;
  },

  kickUser: async (userId: number, reason?: string): Promise<UserSummary> => {
    const res = await api.post<UserSummary>(`/api/admin/platform/users/${userId}/kick`, {
      reason: reason?.trim() || undefined,
    });
    return res.data;
  },

  banUser: async (
    userId: number,
    payload: { reason?: string; durationHours?: number | null }
  ): Promise<UserSummary> => {
    const res = await api.post<UserSummary>(`/api/admin/platform/users/${userId}/ban`, {
      reason: payload.reason?.trim() || undefined,
      durationHours: payload.durationHours ?? null,
    });
    return res.data;
  },

  unbanUser: async (userId: number): Promise<UserSummary> => {
    const res = await api.post<UserSummary>(`/api/admin/platform/users/${userId}/unban`);
    return res.data;
  },

  getCertificationsDashboard: async (): Promise<AdminCertificationsDashboard> => {
    const res = await api.get<AdminCertificationsDashboard>('/api/admin/certifications');
    return res.data;
  },

  grantCertificationReward: async (
    payload: GrantCertificationRewardRequest
  ): Promise<CertificationReward> => {
    const res = await api.post<CertificationReward>('/api/admin/certifications/grant', payload);
    return res.data;
  },
};
