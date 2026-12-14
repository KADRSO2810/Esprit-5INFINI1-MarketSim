package com.marketsimulator.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.marketsimulator.domain.EmailVerificationToken;
import com.marketsimulator.domain.MailOutbox;
import com.marketsimulator.domain.PasswordResetToken;
import com.marketsimulator.domain.Role;
import com.marketsimulator.domain.User;
import com.marketsimulator.dto.auth.AccountSecurityDtos.*;
import com.marketsimulator.exception.AccountBannedException;
import com.marketsimulator.exception.ResourceNotFoundException;
import com.marketsimulator.repository.EmailVerificationTokenRepository;
import com.marketsimulator.repository.PasswordResetTokenRepository;
import com.marketsimulator.repository.UserRepository;
import com.marketsimulator.security.CustomUserDetailsService;
import com.marketsimulator.security.JwtTokenProvider;
import com.marketsimulator.service.mail.MarketSimMailService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class AccountSecurityService {

    private static final SecureRandom SECURE_RANDOM = new SecureRandom();
    private static final ObjectMapper OBJECT_MAPPER = new ObjectMapper();

    private final UserRepository userRepository;
    private final PasswordResetTokenRepository passwordResetTokenRepository;
    private final EmailVerificationTokenRepository emailVerificationTokenRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtTokenProvider jwtTokenProvider;
    private final MarketSimMailService mailService;

    @Autowired(required = false)
    private CustomUserDetailsService customUserDetailsService;

    @Value("${app.google.client-id:}")
    private String googleClientId;

    @Value("${app.google.dev-fallback-enabled:true}")
    private boolean googleDevFallbackEnabled;

    public PublicAuthConfigResponse getPublicConfig() {
        return PublicAuthConfigResponse.builder()
                .googleClientId(googleClientId != null ? googleClientId.trim() : "")
                .googleDevFallbackEnabled(googleDevFallbackEnabled)
                .smtpConfigured(mailService.isSmtpConfigured())
                .build();
    }

    @Transactional
    public ForgotPasswordResponse requestPasswordReset(ForgotPasswordRequest request) {
        if (request == null || request.getEmail() == null || request.getEmail().isBlank()) {
            throw new IllegalArgumentException("Veuillez saisir votre adresse email.");
        }
        String normalizedEmail = request.getEmail().trim().toLowerCase(Locale.ROOT);
        Optional<User> userOpt = userRepository.findByEmail(normalizedEmail);

        if (userOpt.isEmpty()) {
            // Réponse neutre pour ne pas exposer la présence d'un compte en production
            return ForgotPasswordResponse.builder()
                    .sent(true)
                    .smtpSent(mailService.isSmtpConfigured())
                    .message("Si un compte existe pour cette adresse email, un code et un lien de réinitialisation ont été envoyés.")
                    .build();
        }

        User user = userOpt.get();
        if (user.isCurrentlyBanned()) {
            throw new AccountBannedException(user.buildBanNoticeMessage());
        }
        String token = UUID.randomUUID().toString().replace("-", "") + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
        String resetCode = String.format("%06d", SECURE_RANDOM.nextInt(1_000_000));

        PasswordResetToken entity = PasswordResetToken.builder()
                .user(user)
                .token(token)
                .resetCode(resetCode)
                .expiresAt(LocalDateTime.now().plusMinutes(30))
                .used(false)
                .build();
        passwordResetTokenRepository.save(entity);

        MailOutbox sentMail = mailService.sendPasswordReset(user, token, resetCode);
        boolean smtpDelivered = sentMail != null && "SENT".equalsIgnoreCase(sentMail.getDeliveryStatus());

        ForgotPasswordResponse.ForgotPasswordResponseBuilder builder = ForgotPasswordResponse.builder()
                .sent(true)
                .smtpSent(smtpDelivered)
                .message(smtpDelivered
                        ? "Un email contenant votre code à 6 chiffres et le lien de réinitialisation a été envoyé à " + normalizedEmail + "."
                        : "Email généré par MarketSim Mailer (mode boîte locale sans SMTP). Utilisez le code ci-dessous ou consultez votre boîte Mail MarketSim.");

        if (!smtpDelivered && !mailService.isSmtpConfigured()) {
            builder.devResetCode(resetCode).devResetToken(token);
        }

        return builder.build();
    }

    @Transactional
    public SimpleMessageResponse resetPassword(ResetPasswordRequest request) {
        if (request == null) {
            throw new IllegalArgumentException("Requête de réinitialisation invalide.");
        }
        validateNewPasswordPair(request.getNewPassword(), request.getConfirmPassword());

        PasswordResetToken resetToken = resolveValidResetToken(request);
        if (Boolean.TRUE.equals(resetToken.getUsed())) {
            throw new IllegalArgumentException("Ce lien ou code de réinitialisation a déjà été utilisé.");
        }
        if (resetToken.getExpiresAt().isBefore(LocalDateTime.now())) {
            throw new IllegalArgumentException("Ce code de réinitialisation a expiré (validité 30 minutes). Veuillez en demander un nouveau.");
        }

        User user = resetToken.getUser();
        if (user.isCurrentlyBanned()) {
            throw new AccountBannedException(user.buildBanNoticeMessage());
        }
        user.setPasswordHash(passwordEncoder.encode(request.getNewPassword()));
        user.setTokenVersion(user.safeTokenVersion() + 1);
        userRepository.save(user);
        if (customUserDetailsService != null) customUserDetailsService.evictUser(user.getEmail());

        resetToken.setUsed(true);
        passwordResetTokenRepository.save(resetToken);

        mailService.sendPasswordChangedNotice(user);
        log.info("Mot de passe réinitialisé avec succès via email/code pour {}", user.getEmail());

        return SimpleMessageResponse.builder()
                .success(true)
                .message("Votre mot de passe a été réinitialisé avec succès. Vous pouvez maintenant vous connecter.")
                .build();
    }

    @Transactional
    public SimpleMessageResponse changePassword(String authenticatedEmail, ChangePasswordRequest request) {
        if (request == null) {
            throw new IllegalArgumentException("Requête invalide.");
        }
        if (request.getCurrentPassword() == null || request.getCurrentPassword().isBlank()) {
            throw new IllegalArgumentException("Veuillez saisir votre mot de passe actuel.");
        }
        validateNewPasswordPair(request.getNewPassword(), request.getConfirmPassword());

        String normalizedEmail = authenticatedEmail.trim().toLowerCase(Locale.ROOT);
        User user = userRepository.findByEmail(normalizedEmail)
                .orElseThrow(() -> new ResourceNotFoundException("Utilisateur introuvable : " + normalizedEmail));

        if (!passwordEncoder.matches(request.getCurrentPassword(), user.getPasswordHash())) {
            throw new IllegalArgumentException("Le mot de passe actuel saisi est incorrect.");
        }
        if (request.getCurrentPassword().equals(request.getNewPassword())) {
            throw new IllegalArgumentException("Le nouveau mot de passe doit être différent de votre mot de passe actuel.");
        }

        user.setPasswordHash(passwordEncoder.encode(request.getNewPassword()));
        userRepository.save(user);

        mailService.sendPasswordChangedNotice(user);
        log.info("Mot de passe modifié manuellement par l'utilisateur {}", user.getEmail());

        return SimpleMessageResponse.builder()
                .success(true)
                .message("Votre mot de passe a été mis à jour avec succès. Un email de confirmation vous a été envoyé.")
                .build();
    }

    @Transactional
    public SimpleMessageResponse verifyEmail(String rawToken) {
        if (rawToken == null || rawToken.isBlank()) {
            throw new IllegalArgumentException("Jeton de confirmation manquant.");
        }
        EmailVerificationToken token = emailVerificationTokenRepository.findByToken(rawToken.trim())
                .orElseThrow(() -> new IllegalArgumentException("Lien de confirmation invalide ou introuvable."));

        if (Boolean.TRUE.equals(token.getVerified())) {
            return SimpleMessageResponse.builder()
                    .success(true)
                    .message("Votre adresse email MarketSim est déjà confirmée.")
                    .build();
        }
        if (token.getExpiresAt().isBefore(LocalDateTime.now())) {
            throw new IllegalArgumentException("Ce lien de confirmation a expiré. Demandez un nouvel email depuis votre profil.");
        }

        User user = token.getUser();
        user.setEmailVerified(true);
        userRepository.save(user);

        token.setVerified(true);
        emailVerificationTokenRepository.save(token);

        return SimpleMessageResponse.builder()
                .success(true)
                .message("Adresse email confirmée avec succès ! Votre compte @" + user.getPseudo() + " est pleinement vérifié.")
                .build();
    }

    @Transactional
    public SimpleMessageResponse resendVerificationEmail(String authenticatedEmail) {
        String normalizedEmail = authenticatedEmail.trim().toLowerCase(Locale.ROOT);
        User user = userRepository.findByEmail(normalizedEmail)
                .orElseThrow(() -> new ResourceNotFoundException("Utilisateur introuvable : " + normalizedEmail));

        if (Boolean.TRUE.equals(user.getEmailVerified())) {
            return SimpleMessageResponse.builder()
                    .success(true)
                    .message("Votre adresse email est déjà confirmée.")
                    .build();
        }

        String tokenValue = UUID.randomUUID().toString().replace("-", "");
        EmailVerificationToken token = EmailVerificationToken.builder()
                .user(user)
                .token(tokenValue)
                .expiresAt(LocalDateTime.now().plusHours(48))
                .verified(false)
                .build();
        emailVerificationTokenRepository.save(token);

        mailService.sendRegisterConfirmation(user, tokenValue);
        return SimpleMessageResponse.builder()
                .success(true)
                .message("Un nouvel email de confirmation MarketSim a été envoyé à " + user.getEmail() + ".")
                .build();
    }

    @Transactional
    public GoogleLoginResponse authenticateWithGoogle(GoogleLoginRequest request) {
        if (request == null) {
            throw new IllegalArgumentException("Requête Google OAuth invalide.");
        }

        GoogleProfile profile = verifyGoogleProfile(request);

        Optional<User> existingOpt = Optional.empty();
        if (profile.sub() != null && !profile.sub().isBlank()) {
            existingOpt = userRepository.findByGoogleSub(profile.sub());
        }
        if (existingOpt.isEmpty()) {
            existingOpt = userRepository.findByEmail(profile.email());
        }

        if (existingOpt.isPresent()) {
            User existing = existingOpt.get();
            if (existing.isCurrentlyBanned()) {
                throw new AccountBannedException(existing.buildBanNoticeMessage());
            }
            boolean changed = false;
            if (Boolean.TRUE.equals(existing.getBanned())) {
                existing.setBanned(false);
                existing.setBannedAt(null);
                existing.setBannedUntil(null);
                existing.setBanReason(null);
                existing.setBannedByEmail(null);
                changed = true;
            }
            if ((existing.getGoogleSub() == null || existing.getGoogleSub().isBlank()) && profile.sub() != null) {
                existing.setGoogleSub(profile.sub());
                changed = true;
            }
            if (!Boolean.TRUE.equals(existing.getEmailVerified())) {
                existing.setEmailVerified(true);
                changed = true;
            }
            if (changed) {
                userRepository.save(existing);
                if (customUserDetailsService != null) customUserDetailsService.evictUser(existing.getEmail());
            }

            if (existing.getId() != null) {
                try {
                    mailService.sendLoginWelcomeAsync(existing.getId(), "Google OAuth");
                } catch (Exception ex) {
                    log.warn("Email de bienvenue Google login différé pour {}: {}", existing.getEmail(), ex.getMessage());
                }
            }

            String jwt = jwtTokenProvider.generateToken(existing.getEmail(), existing.getRole().name(), existing.safeTokenVersion());
            return GoogleLoginResponse.builder()
                    .needsPseudo(false)
                    .email(existing.getEmail())
                    .displayName(profile.name())
                    .accessToken(jwt)
                    .tokenType("Bearer")
                    .pseudo(existing.getPseudo())
                    .role(existing.getRole())
                    .build();
        }

        // Nouvel utilisateur Google -> exiger le choix d'un @pseudo unique et définitif
        if (request.getPseudo() == null || request.getPseudo().isBlank()) {
            return GoogleLoginResponse.builder()
                    .needsPseudo(true)
                    .email(profile.email())
                    .displayName(profile.name())
                    .suggestedPseudo(suggestAvailablePseudo(profile.name(), profile.email()))
                    .build();
        }

        String validatedPseudo = validateStrictUniquePseudo(request.getPseudo());
        String randomSecret = UUID.randomUUID().toString() + "!Aa9";

        User newUser = User.builder()
                .email(profile.email())
                .pseudo(validatedPseudo)
                .passwordHash(passwordEncoder.encode(randomSecret))
                .role(Role.USER)
                .emailVerified(true)
                .authProvider("GOOGLE")
                .googleSub(profile.sub())
                .build();

        User saved = userRepository.save(newUser);
        log.info("Nouvel utilisateur Google créé: {} (@{})", saved.getEmail(), saved.getPseudo());

        try {
            mailService.sendRegisterConfirmation(saved, null);
        } catch (Exception ex) {
            log.warn("Email de bienvenue Google différé pour {}: {}", saved.getEmail(), ex.getMessage());
        }

        String jwt = jwtTokenProvider.generateToken(saved.getEmail(), saved.getRole().name(), saved.safeTokenVersion());
        return GoogleLoginResponse.builder()
                .needsPseudo(false)
                .email(saved.getEmail())
                .displayName(profile.name())
                .accessToken(jwt)
                .tokenType("Bearer")
                .pseudo(saved.getPseudo())
                .role(saved.getRole())
                .build();
    }

    /**
     * Étape 1 du "Reset Password via Google" : vérifie cryptographiquement le compte Google
     * et délivre un jeton unique à usage unique (valable 15 min) pour choisir un nouveau mot de passe.
     */
    @Transactional
    public GooglePasswordResetVerifyResponse verifyGoogleForPasswordReset(GooglePasswordResetVerifyRequest request) {
        if (request == null) {
            throw new IllegalArgumentException("Requête de vérification Google invalide.");
        }
        GoogleLoginRequest proxyReq = GoogleLoginRequest.builder()
                .idToken(request.getIdToken())
                .devGoogleEmail(request.getDevGoogleEmail())
                .devGoogleName(request.getDevGoogleName())
                .build();
        GoogleProfile profile = verifyGoogleProfile(proxyReq);

        User user = resolveExistingGoogleOrEmailUser(profile);
        if (user.isCurrentlyBanned()) {
            throw new AccountBannedException(user.buildBanNoticeMessage());
        }

        boolean changed = false;
        if ((user.getGoogleSub() == null || user.getGoogleSub().isBlank()) && profile.sub() != null) {
            user.setGoogleSub(profile.sub());
            changed = true;
        }
        if (!Boolean.TRUE.equals(user.getEmailVerified())) {
            user.setEmailVerified(true);
            changed = true;
        }
        if (changed) {
            userRepository.save(user);
        }

        String token = UUID.randomUUID().toString().replace("-", "") + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
        String resetCode = String.format("%06d", SECURE_RANDOM.nextInt(1_000_000));
        PasswordResetToken entity = PasswordResetToken.builder()
                .user(user)
                .token(token)
                .resetCode(resetCode)
                .expiresAt(LocalDateTime.now().plusMinutes(15))
                .used(false)
                .build();
        passwordResetTokenRepository.save(entity);

        log.info("Identité vérifiée via Google pour réinitialisation de mot de passe : {} (@{})", user.getEmail(), user.getPseudo());
        return GooglePasswordResetVerifyResponse.builder()
                .resetToken(token)
                .email(user.getEmail())
                .pseudo(user.getPseudo())
                .displayName(profile.name())
                .message("Identité vérifiée avec Google (" + user.getEmail() + "). Vous pouvez définir votre nouveau mot de passe.")
                .build();
    }

    /**
     * Réinitialisation directe en une étape avec un jeton Google ID vérifié.
     */
    @Transactional
    public SimpleMessageResponse resetPasswordWithGoogle(GoogleResetPasswordDirectRequest request) {
        if (request == null) {
            throw new IllegalArgumentException("Requête de réinitialisation Google invalide.");
        }
        validateNewPasswordPair(request.getNewPassword(), request.getConfirmPassword());

        GoogleLoginRequest proxyReq = GoogleLoginRequest.builder()
                .idToken(request.getIdToken())
                .devGoogleEmail(request.getDevGoogleEmail())
                .devGoogleName(request.getDevGoogleName())
                .build();
        GoogleProfile profile = verifyGoogleProfile(proxyReq);

        User user = resolveExistingGoogleOrEmailUser(profile);
        if (user.isCurrentlyBanned()) {
            throw new AccountBannedException(user.buildBanNoticeMessage());
        }

        user.setPasswordHash(passwordEncoder.encode(request.getNewPassword()));
        user.setTokenVersion(user.safeTokenVersion() + 1);
        if ((user.getGoogleSub() == null || user.getGoogleSub().isBlank()) && profile.sub() != null) {
            user.setGoogleSub(profile.sub());
        }
        if (!Boolean.TRUE.equals(user.getEmailVerified())) {
            user.setEmailVerified(true);
        }
        userRepository.save(user);
        if (customUserDetailsService != null) customUserDetailsService.evictUser(user.getEmail());

        mailService.sendPasswordChangedNotice(user);
        log.info("Mot de passe réinitialisé directement via Google pour {}", user.getEmail());

        return SimpleMessageResponse.builder()
                .success(true)
                .message("Votre mot de passe a été réinitialisé avec succès via Google. Un email de confirmation vous a été envoyé.")
                .build();
    }

    private User resolveExistingGoogleOrEmailUser(GoogleProfile profile) {
        Optional<User> existingOpt = Optional.empty();
        if (profile.sub() != null && !profile.sub().isBlank()) {
            existingOpt = userRepository.findByGoogleSub(profile.sub());
        }
        if (existingOpt.isEmpty()) {
            existingOpt = userRepository.findByEmail(profile.email());
        }
        return existingOpt.orElseThrow(() -> new IllegalArgumentException(
                "Aucun compte MarketSim n'est associé à l'adresse Google " + profile.email() + ". Veuillez d'abord créer un compte."));
    }

    private PasswordResetToken resolveValidResetToken(ResetPasswordRequest request) {
        if (request.getToken() != null && !request.getToken().isBlank()) {
            return passwordResetTokenRepository.findByToken(request.getToken().trim())
                    .orElseThrow(() -> new IllegalArgumentException("Lien de réinitialisation invalide ou expiré."));
        }
        if (request.getEmail() != null && !request.getEmail().isBlank()
                && request.getCode() != null && !request.getCode().isBlank()) {
            String normalizedEmail = request.getEmail().trim().toLowerCase(Locale.ROOT);
            User user = userRepository.findByEmail(normalizedEmail)
                    .orElseThrow(() -> new IllegalArgumentException("Code ou adresse email invalide."));
            return passwordResetTokenRepository
                    .findFirstByUserIdAndResetCodeAndUsedFalseOrderByCreatedAtDesc(user.getId(), request.getCode().trim())
                    .orElseThrow(() -> new IllegalArgumentException("Code de réinitialisation à 6 chiffres invalide ou déjà utilisé."));
        }
        throw new IllegalArgumentException("Veuillez fournir soit le lien de réinitialisation, soit votre email et le code à 6 chiffres.");
    }

    private void validateNewPasswordPair(String newPassword, String confirmPassword) {
        if (newPassword == null || newPassword.length() < 8) {
            throw new IllegalArgumentException("Le nouveau mot de passe doit contenir au moins 8 caractères.");
        }
        if (confirmPassword == null || !newPassword.equals(confirmPassword)) {
            throw new IllegalArgumentException("La confirmation du nouveau mot de passe ne correspond pas.");
        }
    }

    private String validateStrictUniquePseudo(String rawPseudo) {
        String trimmed = rawPseudo.trim();
        if (trimmed.startsWith("@")) {
            trimmed = trimmed.substring(1).trim();
        }
        if (!trimmed.matches("^[a-zA-Z0-9_-]{3,30}$")) {
            throw new IllegalArgumentException("Le pseudo doit contenir entre 3 et 30 caractères (lettres, chiffres, '_' ou '-').");
        }
        if ("admin".equalsIgnoreCase(trimmed) || trimmed.toLowerCase(Locale.ROOT).startsWith("admin_")) {
            throw new IllegalArgumentException("Le pseudo 'admin' est strictement réservé à l'administrateur.");
        }
        if (userRepository.existsByPseudoIgnoreCase(trimmed)) {
            throw new IllegalArgumentException("Le pseudo '@" + trimmed + "' est déjà pris par un autre trader.");
        }
        return trimmed;
    }

    private String suggestAvailablePseudo(String displayName, String email) {
        String raw = (displayName != null && !displayName.isBlank())
                ? displayName
                : (email.contains("@") ? email.substring(0, email.indexOf('@')) : email);
        String base = raw.trim().toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9_-]", "_").replaceAll("_+", "_");
        base = base.replaceAll("^_+|_+$", "");
        if (base.length() < 3 || "admin".equalsIgnoreCase(base) || base.startsWith("admin_")) {
            base = "trader_pro";
        }
        if (base.length() > 22) {
            base = base.substring(0, 22);
        }
        String candidate = base;
        int suffix = 1;
        while (userRepository.existsByPseudoIgnoreCase(candidate)) {
            candidate = base + "_" + suffix++;
        }
        return candidate;
    }

    private GoogleProfile verifyGoogleProfile(GoogleLoginRequest request) {
        if (request.getIdToken() != null && !request.getIdToken().isBlank()) {
            return verifyRealGoogleIdToken(request.getIdToken().trim());
        }

        boolean hasConfiguredClient = googleClientId != null && !googleClientId.isBlank();
        if (googleDevFallbackEnabled && !hasConfiguredClient
                && request.getDevGoogleEmail() != null && !request.getDevGoogleEmail().isBlank()) {
            String email = request.getDevGoogleEmail().trim().toLowerCase(Locale.ROOT);
            if (!email.matches("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$")) {
                throw new IllegalArgumentException("Veuillez saisir une adresse Gmail / Google valide.");
            }
            String name = (request.getDevGoogleName() != null && !request.getDevGoogleName().isBlank())
                    ? request.getDevGoogleName().trim()
                    : email.substring(0, email.indexOf('@'));
            return new GoogleProfile("dev-google-" + email, email, name);
        }

        throw new IllegalArgumentException("Jeton Google OAuth requis. Veuillez vous connecter avec le bouton Google.");
    }

    protected GoogleProfile verifyRealGoogleIdToken(String idToken) {
        try {
            String url = "https://oauth2.googleapis.com/tokeninfo?id_token="
                    + URLEncoder.encode(idToken, StandardCharsets.UTF_8);
            HttpClient client = HttpClient.newBuilder()
                    .connectTimeout(Duration.ofSeconds(8))
                    .build();
            HttpRequest httpReq = HttpRequest.newBuilder()
                    .uri(URI.create(url))
                    .timeout(Duration.ofSeconds(8))
                    .GET()
                    .build();
            HttpResponse<String> resp = client.send(httpReq, HttpResponse.BodyHandlers.ofString());
            if (resp.statusCode() != 200) {
                throw new IllegalArgumentException("Jeton Google invalide ou expiré. Veuillez réessayer.");
            }
            JsonNode json = OBJECT_MAPPER.readTree(resp.body());
            String email = json.path("email").asText("").trim().toLowerCase(Locale.ROOT);
            String sub = json.path("sub").asText("").trim();
            String aud = json.path("aud").asText("").trim();
            String name = json.path("name").asText("").trim();
            boolean emailVerified = "true".equalsIgnoreCase(json.path("email_verified").asText("true"));

            if (email.isBlank() || sub.isBlank() || !emailVerified) {
                throw new IllegalArgumentException("Impossible de vérifier votre compte Google (email non vérifié).");
            }
            if (googleClientId != null && !googleClientId.isBlank() && !googleClientId.trim().equals(aud)) {
                throw new IllegalArgumentException("Le jeton Google ne correspond pas au Client ID de cette application.");
            }
            if (name.isBlank()) {
                name = email.substring(0, email.indexOf('@'));
            }
            return new GoogleProfile(sub, email, name);
        } catch (IllegalArgumentException ex) {
            throw ex;
        } catch (Exception ex) {
            log.warn("Erreur lors de la vérification du token Google: {}", ex.getMessage());
            throw new IllegalArgumentException("Échec de la vérification Google OAuth. Vérifiez votre connexion réseau.");
        }
    }

    public record GoogleProfile(String sub, String email, String name) {}
}
