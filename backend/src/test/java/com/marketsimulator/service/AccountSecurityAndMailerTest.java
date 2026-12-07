package com.marketsimulator.service;

import com.marketsimulator.domain.CertificationReward;
import com.marketsimulator.domain.EmailVerificationToken;
import com.marketsimulator.domain.MailOutbox;
import com.marketsimulator.domain.PasswordResetToken;
import com.marketsimulator.domain.Reclamation;
import com.marketsimulator.domain.ReclamationMessage;
import com.marketsimulator.domain.Role;
import com.marketsimulator.domain.User;
import com.marketsimulator.dto.auth.AccountSecurityDtos.*;
import com.marketsimulator.dto.reclamation.ReclamationDtos.*;
import com.marketsimulator.repository.EmailVerificationTokenRepository;
import com.marketsimulator.repository.MailOutboxRepository;
import com.marketsimulator.repository.PasswordResetTokenRepository;
import com.marketsimulator.repository.ReclamationMessageRepository;
import com.marketsimulator.repository.ReclamationRepository;
import com.marketsimulator.repository.UserRepository;
import com.marketsimulator.security.JwtTokenProvider;
import com.marketsimulator.service.mail.MarketSimMailService;
import com.marketsimulator.service.reclamation.ReclamationService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.util.ReflectionTestUtils;

import java.lang.reflect.Proxy;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.*;
import java.util.concurrent.atomic.AtomicLong;

import static org.junit.jupiter.api.Assertions.*;

class AccountSecurityAndMailerTest {

    private Map<Long, User> usersById;
    private Map<Long, MailOutbox> mailsById;
    private Map<Long, PasswordResetToken> resetTokensById;
    private Map<Long, EmailVerificationToken> verifyTokensById;
    private Map<Long, Reclamation> reclamationsById;
    private List<ReclamationMessage> reclamationMessages;

    private AtomicLong seq;
    private PasswordEncoder passwordEncoder;
    private JwtTokenProvider jwtTokenProvider;
    private MarketSimMailService mailService;
    private AccountSecurityService accountSecurityService;
    private ReclamationService reclamationService;

    @BeforeEach
    void setUp() {
        usersById = new LinkedHashMap<>();
        mailsById = new LinkedHashMap<>();
        resetTokensById = new LinkedHashMap<>();
        verifyTokensById = new LinkedHashMap<>();
        reclamationsById = new LinkedHashMap<>();
        reclamationMessages = new ArrayList<>();
        seq = new AtomicLong(100);

        passwordEncoder = new BCryptPasswordEncoder();
        jwtTokenProvider = new JwtTokenProvider(
                "4c69b2d887e5f1a92e10c73294c6b840e34b9d09a25ef14c995f3b728d1c92ea",
                86400000L
        );

        UserRepository userRepo = createProxy(UserRepository.class, (method, args) -> switch (method) {
            case "save" -> {
                User u = (User) args[0];
                if (u.getId() == null) u.setId(seq.incrementAndGet());
                usersById.put(u.getId(), u);
                yield u;
            }
            case "findByEmail" -> {
                String e = ((String) args[0]).toLowerCase(Locale.ROOT);
                yield usersById.values().stream().filter(u -> e.equalsIgnoreCase(u.getEmail())).findFirst();
            }
            case "findByGoogleSub" -> {
                String sub = (String) args[0];
                yield usersById.values().stream().filter(u -> sub.equals(u.getGoogleSub())).findFirst();
            }
            case "existsByPseudoIgnoreCase" -> {
                String p = (String) args[0];
                yield usersById.values().stream().anyMatch(u -> p.equalsIgnoreCase(u.getPseudo()));
            }
            default -> throw new UnsupportedOperationException("UserRepository." + method);
        });

        MailOutboxRepository mailRepo = createProxy(MailOutboxRepository.class, (method, args) -> switch (method) {
            case "save" -> {
                MailOutbox m = (MailOutbox) args[0];
                if (m.getId() == null) m.setId(seq.incrementAndGet());
                if (m.getCreatedAt() == null) m.setCreatedAt(LocalDateTime.now());
                mailsById.put(m.getId(), m);
                yield m;
            }
            case "findTop50ByRecipientUserIdOrRecipientEmailIgnoreCaseOrderByCreatedAtDesc" -> {
                Long uid = (Long) args[0];
                String email = (String) args[1];
                yield mailsById.values().stream()
                        .filter(m -> Objects.equals(m.getRecipientUserId(), uid) || email.equalsIgnoreCase(m.getRecipientEmail()))
                        .toList();
            }
            case "findTop100ByOrderByCreatedAtDesc" -> new ArrayList<>(mailsById.values());
            default -> throw new UnsupportedOperationException("MailOutboxRepository." + method);
        });

        PasswordResetTokenRepository resetRepo = createProxy(PasswordResetTokenRepository.class, (method, args) -> switch (method) {
            case "save" -> {
                PasswordResetToken t = (PasswordResetToken) args[0];
                if (t.getId() == null) t.setId(seq.incrementAndGet());
                resetTokensById.put(t.getId(), t);
                yield t;
            }
            case "findByToken" -> {
                String tk = (String) args[0];
                yield resetTokensById.values().stream().filter(t -> tk.equals(t.getToken())).findFirst();
            }
            case "findFirstByUserIdAndResetCodeAndUsedFalseOrderByCreatedAtDesc" -> {
                Long uid = (Long) args[0];
                String code = (String) args[1];
                yield resetTokensById.values().stream()
                        .filter(t -> Objects.equals(t.getUser().getId(), uid) && code.equals(t.getResetCode()) && !Boolean.TRUE.equals(t.getUsed()))
                        .findFirst();
            }
            default -> throw new UnsupportedOperationException("PasswordResetTokenRepository." + method);
        });

        EmailVerificationTokenRepository verifyRepo = createProxy(EmailVerificationTokenRepository.class, (method, args) -> switch (method) {
            case "save" -> {
                EmailVerificationToken t = (EmailVerificationToken) args[0];
                if (t.getId() == null) t.setId(seq.incrementAndGet());
                verifyTokensById.put(t.getId(), t);
                yield t;
            }
            case "findByToken" -> {
                String tk = (String) args[0];
                yield verifyTokensById.values().stream().filter(t -> tk.equals(t.getToken())).findFirst();
            }
            default -> throw new UnsupportedOperationException("EmailVerificationTokenRepository." + method);
        });

        ReclamationRepository recRepo = createProxy(ReclamationRepository.class, (method, args) -> switch (method) {
            case "save" -> {
                Reclamation r = (Reclamation) args[0];
                if (r.getId() == null) r.setId(seq.incrementAndGet());
                if (r.getCreatedAt() == null) r.setCreatedAt(LocalDateTime.now());
                reclamationsById.put(r.getId(), r);
                yield r;
            }
            case "findById" -> Optional.ofNullable(reclamationsById.get(args[0]));
            case "findByAdminUnreadTrueOrderByLastMessageAtDescCreatedAtDesc" ->
                    reclamationsById.values().stream().filter(r -> Boolean.TRUE.equals(r.getAdminUnread())).toList();
            case "findByUserIdAndTraderUnreadReplyTrueOrderByLastMessageAtDescUpdatedAtDesc" -> {
                Long uid = (Long) args[0];
                yield reclamationsById.values().stream()
                        .filter(r -> Objects.equals(r.getUser().getId(), uid) && Boolean.TRUE.equals(r.getTraderUnreadReply()))
                        .toList();
            }
            default -> throw new UnsupportedOperationException("ReclamationRepository." + method);
        });

        ReclamationMessageRepository recMsgRepo = createProxy(ReclamationMessageRepository.class, (method, args) -> switch (method) {
            case "save" -> {
                ReclamationMessage m = (ReclamationMessage) args[0];
                if (m.getId() == null) m.setId(seq.incrementAndGet());
                if (m.getCreatedAt() == null) m.setCreatedAt(LocalDateTime.now());
                reclamationMessages.add(m);
                yield m;
            }
            case "findByReclamationIdOrderByCreatedAtAsc" -> {
                Long rid = (Long) args[0];
                yield reclamationMessages.stream()
                        .filter(m -> m.getReclamation() != null && Objects.equals(m.getReclamation().getId(), rid))
                        .toList();
            }
            default -> throw new UnsupportedOperationException("ReclamationMessageRepository." + method);
        });

        mailService = new MarketSimMailService(mailRepo);
        ReflectionTestUtils.setField(mailService, "mailEnabled", false);
        ReflectionTestUtils.setField(mailService, "frontendBaseUrl", "http://localhost:5173");

        accountSecurityService = new AccountSecurityService(
                userRepo, resetRepo, verifyRepo, passwordEncoder, jwtTokenProvider, mailService
        );
        ReflectionTestUtils.setField(accountSecurityService, "googleClientId", "");
        ReflectionTestUtils.setField(accountSecurityService, "googleDevFallbackEnabled", true);

        reclamationService = new ReclamationService(recRepo);
        ReflectionTestUtils.setField(reclamationService, "reclamationMessageRepository", recMsgRepo);
    }

    @Test
    void mailerArchivesRegisterCertificationAndRewardEmails() {
        User trader = User.builder()
                .id(10L)
                .email("aziz@marketsim.local")
                .pseudo("aziz_quant")
                .passwordHash(passwordEncoder.encode("Secret123!"))
                .role(Role.USER)
                .build();

        MailOutbox regMail = mailService.sendRegisterConfirmation(trader, "verify-tok-123");
        assertEquals("REGISTER_CONFIRMATION", regMail.getMailType());
        assertEquals("LOCAL_INBOX", regMail.getDeliveryStatus());
        assertTrue(regMail.getHtmlBody().contains("/verify-email?token=verify-tok-123"));
        assertTrue(regMail.getHtmlBody().contains("@aziz_quant"));

        MailOutbox certMail = mailService.sendCertificationEarned(
                trader, "Analyste Technique & Quant", new BigDecimal("92.50"), "ESPRIT-MS-2026-CHARTIST-0123"
        );
        assertEquals("CERTIFICATION_EARNED", certMail.getMailType());
        assertTrue(certMail.getHtmlBody().contains("ESPRIT-MS-2026-CHARTIST-0123"));
        assertTrue(certMail.getHtmlBody().contains("92.5%"));

        CertificationReward reward = CertificationReward.builder()
                .user(trader)
                .badgeCode("BADGE_CHARTIST")
                .certificateTitle("Analyste Technique & Quant")
                .rewardTitle("Pack Lauréat Analyse Quantitative")
                .cashBonusAmount(new BigDecimal("10000.00"))
                .xpBonusPoints(500)
                .honorsTitle("Lauréat Quant")
                .vipPrivilegeLabel("Accès Desk Quant")
                .adminNote("Excellent travail !")
                .build();

        MailOutbox rewardMail = mailService.sendCertificationRewardGranted(trader, reward);
        assertEquals("CERTIFICATION_REWARD", rewardMail.getMailType());
        assertTrue(rewardMail.getHtmlBody().contains("+$10000.00"));
        assertTrue(rewardMail.getHtmlBody().contains("+500 XP"));
        assertTrue(rewardMail.getHtmlBody().contains("Excellent travail !"));
    }

    @Test
    void forgotResetAndChangePasswordFlowsWorkEndToEnd() {
        User trader = User.builder()
                .id(20L)
                .email("trader@marketsim.local")
                .pseudo("trader_one")
                .passwordHash(passwordEncoder.encode("InitialPass123!"))
                .role(Role.USER)
                .emailVerified(false)
                .build();
        usersById.put(trader.getId(), trader);

        // 1. Change password rejects wrong current password
        assertThrows(IllegalArgumentException.class, () ->
                accountSecurityService.changePassword(trader.getEmail(), ChangePasswordRequest.builder()
                        .currentPassword("WrongPass!")
                        .newPassword("NewStrongPass1!")
                        .confirmPassword("NewStrongPass1!")
                        .build())
        );

        // 2. Change password rejects mismatched confirmation
        assertThrows(IllegalArgumentException.class, () ->
                accountSecurityService.changePassword(trader.getEmail(), ChangePasswordRequest.builder()
                        .currentPassword("InitialPass123!")
                        .newPassword("NewStrongPass1!")
                        .confirmPassword("DifferentPass2!")
                        .build())
        );

        // 3. Valid change password updates hash & emails security confirmation
        SimpleMessageResponse chgRes = accountSecurityService.changePassword(trader.getEmail(), ChangePasswordRequest.builder()
                .currentPassword("InitialPass123!")
                .newPassword("UpdatedPass456!")
                .confirmPassword("UpdatedPass456!")
                .build());
        assertTrue(chgRes.isSuccess());
        assertTrue(passwordEncoder.matches("UpdatedPass456!", trader.getPasswordHash()));
        assertTrue(mailsById.values().stream().anyMatch(m -> "PASSWORD_CHANGED".equals(m.getMailType())));

        // 4. Forgot password via email -> generates 6-digit code & token
        ForgotPasswordResponse forgotRes = accountSecurityService.requestPasswordReset(
                ForgotPasswordRequest.builder().email(trader.getEmail()).build()
        );
        assertTrue(forgotRes.isSent());
        assertNotNull(forgotRes.getDevResetCode());
        assertEquals(6, forgotRes.getDevResetCode().length());

        // 5. Reset password using email + 6-digit code
        SimpleMessageResponse resetRes = accountSecurityService.resetPassword(ResetPasswordRequest.builder()
                .email(trader.getEmail())
                .code(forgotRes.getDevResetCode())
                .newPassword("RecoveredPass789!")
                .confirmPassword("RecoveredPass789!")
                .build());
        assertTrue(resetRes.isSuccess());
        assertTrue(passwordEncoder.matches("RecoveredPass789!", trader.getPasswordHash()));

        // 6. Code cannot be reused
        assertThrows(IllegalArgumentException.class, () ->
                accountSecurityService.resetPassword(ResetPasswordRequest.builder()
                        .email(trader.getEmail())
                        .code(forgotRes.getDevResetCode())
                        .newPassword("AnotherPass999!")
                        .confirmPassword("AnotherPass999!")
                        .build())
        );
    }

    @Test
    void googleLoginRequiresUniqueNonAdminPseudoThenIssuesJwt() {
        // First time Google login without pseudo -> needsPseudo = true
        GoogleLoginResponse step1 = accountSecurityService.authenticateWithGoogle(GoogleLoginRequest.builder()
                .devGoogleEmail("sarra.quant@gmail.com")
                .devGoogleName("Sarra Ben")
                .build());
        assertTrue(step1.isNeedsPseudo());
        assertNull(step1.getAccessToken());
        assertNotNull(step1.getSuggestedPseudo());

        // Reserved 'admin' pseudo is rejected
        assertThrows(IllegalArgumentException.class, () ->
                accountSecurityService.authenticateWithGoogle(GoogleLoginRequest.builder()
                        .devGoogleEmail("sarra.quant@gmail.com")
                        .devGoogleName("Sarra Ben")
                        .pseudo("admin")
                        .build())
        );

        // Complete Google registration with chosen unique @pseudo
        GoogleLoginResponse step2 = accountSecurityService.authenticateWithGoogle(GoogleLoginRequest.builder()
                .devGoogleEmail("sarra.quant@gmail.com")
                .devGoogleName("Sarra Ben")
                .pseudo("sarra_alpha")
                .build());
        assertFalse(step2.isNeedsPseudo());
        assertNotNull(step2.getAccessToken());
        assertEquals("sarra_alpha", step2.getPseudo());
        assertEquals(Role.USER, step2.getRole());
        assertTrue(mailsById.values().stream().anyMatch(m -> "REGISTER_CONFIRMATION".equals(m.getMailType())));

        // Returning Google login skips pseudo step directly
        GoogleLoginResponse returning = accountSecurityService.authenticateWithGoogle(GoogleLoginRequest.builder()
                .devGoogleEmail("sarra.quant@gmail.com")
                .build());
        assertFalse(returning.isNeedsPseudo());
        assertNotNull(returning.getAccessToken());
        assertEquals("sarra_alpha", returning.getPseudo());
    }

    @Test
    void bidirectionalReclamationBubbleStatesAndThreadMessagesWork() {
        User trader = User.builder().id(31L).email("t@ms.local").pseudo("trader_x").role(Role.USER).build();
        User admin = User.builder().id(1L).email("admin@ms.local").pseudo("admin").role(Role.ADMIN).build();

        ReclamationDto created = reclamationService.submitReclamation(trader, CreateReclamationRequest.builder()
                .category("BUG_TECHNIQUE")
                .priority("HIGH")
                .subject("Problème affichage graphique")
                .description("Le graphique ne se met pas à jour après changement de timeframe.")
                .build());

        assertTrue(created.isAdminUnread());
        assertFalse(created.isTraderUnreadReply());
        assertEquals(1, created.getMessages().size());
        assertEquals(1, reclamationService.getUnreadForAdmin().size());

        // Admin replies directly from the Admin Reclamation Bubble
        ReclamationDto answered = reclamationService.respondToReclamation(admin, created.getId(), RespondReclamationRequest.builder()
                .status("RESOLVED")
                .adminResponse("Problème corrigé, rechargez le terminal SVP.")
                .build());

        assertFalse(answered.isAdminUnread());
        assertTrue(answered.isTraderUnreadReply());
        assertEquals(2, answered.getMessages().size());
        assertEquals(0, reclamationService.getUnreadForAdmin().size());
        assertEquals(1, reclamationService.getUnreadRepliesForTrader(trader).size());

        // Trader replies in follow-up -> re-alerts Admin bubble & re-opens to IN_PROGRESS
        ReclamationDto followUp = reclamationService.addTraderReply(trader, created.getId(), "Merci Admin, tout fonctionne maintenant !");
        assertTrue(followUp.isAdminUnread());
        assertFalse(followUp.isTraderUnreadReply());
        assertEquals("IN_PROGRESS", followUp.getStatus());
        assertEquals(3, followUp.getMessages().size());
        assertEquals(1, reclamationService.getUnreadForAdmin().size());
    }

    @FunctionalInterface
    private interface RepoHandler {
        Object handle(String methodName, Object[] args);
    }

    @SuppressWarnings("unchecked")
    private static <T> T createProxy(Class<T> iface, RepoHandler handler) {
        return (T) Proxy.newProxyInstance(
                iface.getClassLoader(),
                new Class<?>[]{iface},
                (proxy, method, args) -> {
                    if ("toString".equals(method.getName())) return iface.getSimpleName() + "Stub";
                    if ("hashCode".equals(method.getName())) return System.identityHashCode(proxy);
                    if ("equals".equals(method.getName())) return proxy == args[0];
                    return handler.handle(method.getName(), args == null ? new Object[0] : args);
                }
        );
    }
}
