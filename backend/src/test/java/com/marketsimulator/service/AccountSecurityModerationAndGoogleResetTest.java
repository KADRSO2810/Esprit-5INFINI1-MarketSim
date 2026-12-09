package com.marketsimulator.service;

import com.marketsimulator.domain.MailOutbox;
import com.marketsimulator.domain.PasswordResetToken;
import com.marketsimulator.domain.Role;
import com.marketsimulator.domain.User;
import com.marketsimulator.dto.auth.AccountSecurityDtos.*;
import com.marketsimulator.exception.AccountBannedException;
import com.marketsimulator.repository.EmailVerificationTokenRepository;
import com.marketsimulator.repository.MailOutboxRepository;
import com.marketsimulator.repository.PasswordResetTokenRepository;
import com.marketsimulator.repository.UserRepository;
import com.marketsimulator.security.JwtTokenProvider;
import com.marketsimulator.service.mail.MarketSimMailService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class AccountSecurityModerationAndGoogleResetTest {

    private UserRepository userRepository;
    private PasswordResetTokenRepository passwordResetTokenRepository;
    private EmailVerificationTokenRepository emailVerificationTokenRepository;
    private MailOutboxRepository mailOutboxRepository;
    private MarketSimMailService mailService;
    private PasswordEncoder passwordEncoder;
    private JwtTokenProvider jwtTokenProvider;
    private AccountSecurityService accountSecurityService;

    @BeforeEach
    void setUp() {
        userRepository = mock(UserRepository.class);
        passwordResetTokenRepository = mock(PasswordResetTokenRepository.class);
        emailVerificationTokenRepository = mock(EmailVerificationTokenRepository.class);
        mailOutboxRepository = mock(MailOutboxRepository.class);
        when(mailOutboxRepository.save(any(MailOutbox.class))).thenAnswer(inv -> inv.getArgument(0));
        when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));
        when(passwordResetTokenRepository.save(any(PasswordResetToken.class))).thenAnswer(inv -> inv.getArgument(0));

        mailService = new MarketSimMailService(mailOutboxRepository);
        ReflectionTestUtils.setField(mailService, "frontendBaseUrl", "https://marketsim-2jp.pages.dev");
        ReflectionTestUtils.setField(mailService, "mailEnabled", false);

        passwordEncoder = new BCryptPasswordEncoder();
        jwtTokenProvider = new JwtTokenProvider(
                "test-secret-key-for-unit-tests-must-be-at-least-32-bytes-long",
                86400000L
        );

        accountSecurityService = new AccountSecurityService(
                userRepository,
                passwordResetTokenRepository,
                emailVerificationTokenRepository,
                passwordEncoder,
                jwtTokenProvider,
                mailService
        ) {
            @Override
            protected GoogleProfile verifyRealGoogleIdToken(String idToken) {
                if ("valid-google-token".equals(idToken)) {
                    return new GoogleProfile("google-sub-42", "trader@gmail.com", "Aziz Trader");
                }
                throw new IllegalArgumentException("Jeton Google invalide ou expiré.");
            }
        };
        ReflectionTestUtils.setField(accountSecurityService, "googleDevFallbackEnabled", false);
    }

    @Test
    @DisplayName("Devrait vérifier l'identité Google et délivrer un token de réinitialisation de mot de passe")
    void shouldVerifyGoogleAndIssueResetToken() {
        User trader = User.builder()
                .id(10L)
                .email("trader@gmail.com")
                .pseudo("aziz_trader")
                .passwordHash(passwordEncoder.encode("OldPassword123!"))
                .role(Role.USER)
                .banned(false)
                .tokenVersion(0)
                .build();
        when(userRepository.findByGoogleSub("google-sub-42")).thenReturn(Optional.empty());
        when(userRepository.findByEmail("trader@gmail.com")).thenReturn(Optional.of(trader));

        GooglePasswordResetVerifyResponse response = accountSecurityService.verifyGoogleForPasswordReset(
                GooglePasswordResetVerifyRequest.builder().idToken("valid-google-token").build()
        );

        assertThat(response.getResetToken()).isNotBlank();
        assertThat(response.getEmail()).isEqualTo("trader@gmail.com");
        assertThat(response.getPseudo()).isEqualTo("aziz_trader");
        verify(passwordResetTokenRepository).save(any(PasswordResetToken.class));
    }

    @Test
    @DisplayName("Devrait réinitialiser directement le mot de passe via Google et révoquer les anciennes sessions")
    void shouldResetPasswordDirectlyViaGoogleAndBumpTokenVersion() {
        User trader = User.builder()
                .id(10L)
                .email("trader@gmail.com")
                .pseudo("aziz_trader")
                .passwordHash(passwordEncoder.encode("OldPassword123!"))
                .role(Role.USER)
                .banned(false)
                .tokenVersion(2)
                .build();
        when(userRepository.findByGoogleSub("google-sub-42")).thenReturn(Optional.of(trader));

        SimpleMessageResponse res = accountSecurityService.resetPasswordWithGoogle(
                GoogleResetPasswordDirectRequest.builder()
                        .idToken("valid-google-token")
                        .newPassword("NewStrongPass2026!")
                        .confirmPassword("NewStrongPass2026!")
                        .build()
        );

        assertThat(res.isSuccess()).isTrue();
        assertThat(passwordEncoder.matches("NewStrongPass2026!", trader.getPasswordHash())).isTrue();
        assertThat(trader.safeTokenVersion()).isEqualTo(3);

        ArgumentCaptor<MailOutbox> mailCaptor = ArgumentCaptor.forClass(MailOutbox.class);
        verify(mailOutboxRepository).save(mailCaptor.capture());
        assertThat(mailCaptor.getValue().getMailType()).isEqualTo("PASSWORD_CHANGED");
    }

    @Test
    @DisplayName("Devrait bloquer un utilisateur banni sur Google Login et Reset Password via Google")
    void shouldRejectBannedUserOnGoogleLoginAndReset() {
        User bannedUser = User.builder()
                .id(11L)
                .email("trader@gmail.com")
                .pseudo("banned_trader")
                .passwordHash("hash")
                .role(Role.USER)
                .banned(true)
                .banReason("Spam détecté")
                .build();
        when(userRepository.findByGoogleSub("google-sub-42")).thenReturn(Optional.of(bannedUser));

        assertThatThrownBy(() -> accountSecurityService.authenticateWithGoogle(
                GoogleLoginRequest.builder().idToken("valid-google-token").build()
        )).isInstanceOf(AccountBannedException.class)
                .hasMessageContaining("Spam détecté");

        assertThatThrownBy(() -> accountSecurityService.verifyGoogleForPasswordReset(
                GooglePasswordResetVerifyRequest.builder().idToken("valid-google-token").build()
        )).isInstanceOf(AccountBannedException.class)
                .hasMessageContaining("Spam détecté");
    }

    @Test
    @DisplayName("Devrait générer un email de bienvenue au login dans le thème Quantum Glass")
    void shouldGenerateQuantumGlassLoginWelcomeEmail() {
        User trader = User.builder()
                .id(12L)
                .email("trader@gmail.com")
                .pseudo("aziz_quant")
                .role(Role.USER)
                .build();

        MailOutbox outbox = mailService.sendLoginWelcome(trader, "Google OAuth");

        assertThat(outbox).isNotNull();
        assertThat(outbox.getMailType()).isEqualTo("LOGIN_WELCOME");
        assertThat(outbox.getSubject()).contains("@aziz_quant");
        assertThat(outbox.getHtmlBody())
                .contains("Bienvenue sur MarketSim Quant")
                .contains("@aziz_quant")
                .contains("Google OAuth")
                .contains("https://marketsim-2jp.pages.dev/app")
                .contains("#38BDF8");
    }
}
