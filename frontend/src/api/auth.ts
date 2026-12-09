import api from './axios';

export interface RegisterPayload {
  email: string;
  pseudo: string;
  password: string;
}

export interface RegisterResponse {
  id: number;
  email: string;
  pseudo?: string;
  role?: 'USER' | 'ADMIN';
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface LoginResponse {
  accessToken: string;
  tokenType?: string;
}

export interface UserProfile {
  id: number;
  email: string;
  pseudo?: string;
  role: 'USER' | 'ADMIN';
  emailVerified?: boolean;
  authProvider?: string;
}

export interface PublicAuthConfig {
  googleClientId: string;
  googleDevFallbackEnabled: boolean;
  smtpConfigured: boolean;
}

export interface ForgotPasswordResponse {
  sent: boolean;
  smtpSent: boolean;
  message: string;
  devResetCode?: string | null;
  devResetToken?: string | null;
}

export interface ResetPasswordPayload {
  token?: string;
  email?: string;
  code?: string;
  newPassword: string;
  confirmPassword: string;
}

export interface ChangePasswordPayload {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}

export interface GoogleLoginPayload {
  idToken?: string;
  devGoogleEmail?: string;
  devGoogleName?: string;
  pseudo?: string;
}

export interface GoogleLoginResponse {
  needsPseudo: boolean;
  email: string;
  displayName?: string;
  suggestedPseudo?: string;
  accessToken?: string;
  tokenType?: string;
  pseudo?: string;
  role?: 'USER' | 'ADMIN';
}

export interface GooglePasswordResetVerifyPayload {
  idToken?: string;
  devGoogleEmail?: string;
  devGoogleName?: string;
}

export interface GooglePasswordResetVerifyResponse {
  resetToken: string;
  email: string;
  pseudo?: string;
  displayName?: string;
  message: string;
}

export interface GoogleResetPasswordDirectPayload {
  idToken?: string;
  devGoogleEmail?: string;
  devGoogleName?: string;
  newPassword: string;
  confirmPassword: string;
}

export interface SimpleMessageResponse {
  success: boolean;
  message: string;
}

export interface MailOutboxItem {
  id: number;
  recipientEmail: string;
  recipientUserId?: number | null;
  mailType: string;
  subject: string;
  htmlBody: string;
  plainPreview?: string | null;
  deliveryStatus: 'SENT' | 'LOCAL_INBOX' | 'FAILED' | string;
  errorMessage?: string | null;
  createdAt: string;
}

export interface UserMailboxResponse {
  smtpConfigured: boolean;
  emailVerified: boolean;
  emails: MailOutboxItem[];
}

export interface AdminMailboxResponse {
  smtpConfigured: boolean;
  totalCount: number;
  emails: MailOutboxItem[];
}

export const registerUser = async (data: RegisterPayload): Promise<RegisterResponse> => {
  const response = await api.post<RegisterResponse>('/api/auth/register', data);
  return response.data;
};

export const checkPseudoAvailability = async (
  pseudo: string
): Promise<{ pseudo: string; available: boolean }> => {
  const response = await api.get<{ pseudo: string; available: boolean }>(
    `/api/auth/check-pseudo?pseudo=${encodeURIComponent(pseudo)}`
  );
  return response.data;
};

export const loginUser = async (data: LoginPayload): Promise<LoginResponse> => {
  const response = await api.post<LoginResponse>('/api/auth/login', data);
  return response.data;
};

export const getMe = async (): Promise<UserProfile> => {
  const response = await api.get<UserProfile>('/api/me');
  return response.data;
};

export const getPublicAuthConfig = async (): Promise<PublicAuthConfig> => {
  const response = await api.get<PublicAuthConfig>('/api/auth/public-config');
  return response.data;
};

export const forgotPassword = async (email: string): Promise<ForgotPasswordResponse> => {
  const response = await api.post<ForgotPasswordResponse>('/api/auth/forgot-password', { email });
  return response.data;
};

export const resetPassword = async (payload: ResetPasswordPayload): Promise<SimpleMessageResponse> => {
  const response = await api.post<SimpleMessageResponse>('/api/auth/reset-password', payload);
  return response.data;
};

export const changePassword = async (payload: ChangePasswordPayload): Promise<SimpleMessageResponse> => {
  const response = await api.post<SimpleMessageResponse>('/api/auth/change-password', payload);
  return response.data;
};

export const verifyEmailToken = async (token: string): Promise<SimpleMessageResponse> => {
  const response = await api.post<SimpleMessageResponse>('/api/auth/verify-email', { token });
  return response.data;
};

export const resendVerificationEmail = async (): Promise<SimpleMessageResponse> => {
  const response = await api.post<SimpleMessageResponse>('/api/auth/resend-verification');
  return response.data;
};

export const loginWithGoogle = async (payload: GoogleLoginPayload): Promise<GoogleLoginResponse> => {
  const response = await api.post<GoogleLoginResponse>('/api/auth/google', payload);
  return response.data;
};

export const verifyGoogleForPasswordReset = async (
  payload: GooglePasswordResetVerifyPayload
): Promise<GooglePasswordResetVerifyResponse> => {
  const response = await api.post<GooglePasswordResetVerifyResponse>(
    '/api/auth/forgot-password/google',
    payload
  );
  return response.data;
};

export const resetPasswordWithGoogle = async (
  payload: GoogleResetPasswordDirectPayload
): Promise<SimpleMessageResponse> => {
  const response = await api.post<SimpleMessageResponse>('/api/auth/reset-password/google', payload);
  return response.data;
};

export const getMyEmails = async (): Promise<UserMailboxResponse> => {
  const response = await api.get<UserMailboxResponse>('/api/mail/mine');
  return response.data;
};

export const getAdminMailOutbox = async (): Promise<AdminMailboxResponse> => {
  const response = await api.get<AdminMailboxResponse>('/api/admin/mail/outbox');
  return response.data;
};
