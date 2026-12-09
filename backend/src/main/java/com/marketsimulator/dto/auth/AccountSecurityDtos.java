package com.marketsimulator.dto.auth;

import com.marketsimulator.domain.Role;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

public final class AccountSecurityDtos {

    private AccountSecurityDtos() {}

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class PublicAuthConfigResponse {
        private String googleClientId;
        private boolean googleDevFallbackEnabled;
        private boolean smtpConfigured;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class ForgotPasswordRequest {
        private String email;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class ForgotPasswordResponse {
        private boolean sent;
        private boolean smtpSent;
        private String message;
        // Uniquement renseignés en mode développement local quand SMTP n'est pas encore configuré
        private String devResetCode;
        private String devResetToken;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class ResetPasswordRequest {
        private String token;
        private String email;
        private String code;
        private String newPassword;
        private String confirmPassword;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class ChangePasswordRequest {
        private String currentPassword;
        private String newPassword;
        private String confirmPassword;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class VerifyEmailRequest {
        private String token;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class GoogleLoginRequest {
        private String idToken;
        private String devGoogleEmail;
        private String devGoogleName;
        private String pseudo;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class GoogleLoginResponse {
        private boolean needsPseudo;
        private String email;
        private String displayName;
        private String suggestedPseudo;
        private String accessToken;
        @Builder.Default
        private String tokenType = "Bearer";
        private String pseudo;
        private Role role;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class GooglePasswordResetVerifyRequest {
        private String idToken;
        private String devGoogleEmail;
        private String devGoogleName;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class GooglePasswordResetVerifyResponse {
        private String resetToken;
        private String email;
        private String pseudo;
        private String displayName;
        private String message;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class GoogleResetPasswordDirectRequest {
        private String idToken;
        private String devGoogleEmail;
        private String devGoogleName;
        private String newPassword;
        private String confirmPassword;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class SimpleMessageResponse {
        private boolean success;
        private String message;
    }
}
