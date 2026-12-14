package com.marketsimulator.service;

import com.marketsimulator.domain.EmailVerificationToken;
import com.marketsimulator.domain.Role;
import com.marketsimulator.domain.User;
import com.marketsimulator.dto.LoginRequest;
import com.marketsimulator.dto.LoginResponse;
import com.marketsimulator.dto.RegisterRequest;
import com.marketsimulator.dto.RegisterResponse;
import com.marketsimulator.exception.AccountBannedException;
import com.marketsimulator.exception.EmailAlreadyExistsException;
import com.marketsimulator.repository.EmailVerificationTokenRepository;
import com.marketsimulator.repository.UserRepository;
import com.marketsimulator.security.CustomUserDetailsService;
import com.marketsimulator.security.JwtTokenProvider;
import com.marketsimulator.service.mail.MarketSimMailService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class AuthService {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtTokenProvider jwtTokenProvider;
    private final AuthenticationManager authenticationManager;

    @Autowired(required = false)
    private EmailVerificationTokenRepository emailVerificationTokenRepository;

    @Autowired(required = false)
    private MarketSimMailService marketSimMailService;

    @Autowired(required = false)
    private CustomUserDetailsService customUserDetailsService;

    @Transactional
    public RegisterResponse register(RegisterRequest request) {
        String normalizedEmail = request.getEmail().trim().toLowerCase();

        if (userRepository.existsByEmail(normalizedEmail)) {
            throw new EmailAlreadyExistsException("L'adresse email '" + normalizedEmail + "' est déjà utilisée");
        }

        String resolvedPseudo = resolveAndValidatePseudo(request.getPseudo(), normalizedEmail);

        User user = User.builder()
                .email(normalizedEmail)
                .pseudo(resolvedPseudo)
                .passwordHash(passwordEncoder.encode(request.getPassword()))
                .role(Role.USER)
                .emailVerified(emailVerificationTokenRepository == null)
                .authProvider("LOCAL")
                .build();

        User savedUser = userRepository.save(user);
        log.info("Nouvel utilisateur enregistré avec l'ID {} (pseudo=@{}, rôle={})",
                savedUser.getId(), savedUser.getPseudo(), savedUser.getRole());

        // Générer le lien de confirmation et envoyer le mail de bienvenue MarketSim
        try {
            String tokenValue = UUID.randomUUID().toString().replace("-", "");
            if (emailVerificationTokenRepository != null) {
                EmailVerificationToken verificationToken = EmailVerificationToken.builder()
                        .user(savedUser)
                        .token(tokenValue)
                        .expiresAt(LocalDateTime.now().plusHours(48))
                        .verified(false)
                        .build();
                emailVerificationTokenRepository.save(verificationToken);
            }
            if (marketSimMailService != null) {
                marketSimMailService.sendRegisterConfirmation(savedUser, tokenValue);
            }
        } catch (Exception ex) {
            log.warn("Envoi du mail de confirmation d'inscription différé pour {}: {}", savedUser.getEmail(), ex.getMessage());
        }

        return RegisterResponse.builder()
                .id(savedUser.getId())
                .email(savedUser.getEmail())
                .pseudo(savedUser.getPseudo())
                .role(savedUser.getRole())
                .build();
    }

    private String resolveAndValidatePseudo(String rawPseudo, String normalizedEmail) {
        if (rawPseudo != null) {
            String trimmed = rawPseudo.trim();
            if (trimmed.startsWith("@")) {
                trimmed = trimmed.substring(1).trim();
            }
            if (trimmed.isEmpty()) {
                throw new IllegalArgumentException("Le pseudo est obligatoire lors de l'inscription.");
            }
            if (!trimmed.matches("^[a-zA-Z0-9_-]{3,30}$")) {
                throw new IllegalArgumentException(
                        "Le pseudo doit contenir entre 3 et 30 caractères (lettres, chiffres, '_' ou '-').");
            }
            if ("admin".equalsIgnoreCase(trimmed) || trimmed.toLowerCase().startsWith("admin_")) {
                throw new IllegalArgumentException("Le pseudo 'admin' est strictement réservé à l'administrateur.");
            }
            if (userRepository.existsByPseudoIgnoreCase(trimmed)) {
                throw new IllegalArgumentException("Le pseudo '@" + trimmed + "' est déjà utilisé par un autre trader.");
            }
            return trimmed;
        }

        // Fallback uniquement pour compatibilité des tests/appels sans champ pseudo
        String prefix = normalizedEmail.contains("@")
                ? normalizedEmail.substring(0, normalizedEmail.indexOf('@'))
                : normalizedEmail;
        String base = prefix.replaceAll("[^a-zA-Z0-9_-]", "_");
        if (base.length() < 3) {
            base = "trader_" + base;
        }
        if (base.length() > 24) {
            base = base.substring(0, 24);
        }
        if ("admin".equalsIgnoreCase(base)) {
            base = "trader_user";
        }
        String candidate = base;
        int suffix = 1;
        while (userRepository.existsByPseudoIgnoreCase(candidate)) {
            candidate = base + "_" + suffix++;
        }
        return candidate;
    }

    public LoginResponse login(LoginRequest request) {
        String normalizedEmail = request.getEmail().trim().toLowerCase();

        Authentication authentication = authenticationManager.authenticate(
                new UsernamePasswordAuthenticationToken(normalizedEmail, request.getPassword())
        );

        User user = userRepository.findByEmail(normalizedEmail)
                .orElseThrow(() -> new IllegalArgumentException("Utilisateur introuvable"));

        if (user.isCurrentlyBanned()) {
            throw new AccountBannedException(user.buildBanNoticeMessage());
        }
        if (Boolean.TRUE.equals(user.getBanned())) {
            // Ban temporaire expiré -> réactivation automatique propre
            user.setBanned(false);
            user.setBannedAt(null);
            user.setBannedUntil(null);
            user.setBanReason(null);
            user.setBannedByEmail(null);
            userRepository.save(user);
            if (customUserDetailsService != null) customUserDetailsService.evictUser(user.getEmail());
        }

        String token = jwtTokenProvider.generateToken(user.getEmail(), user.getRole().name(), user.safeTokenVersion());
        log.info("Connexion réussie pour l'utilisateur {}", user.getEmail());

        if (marketSimMailService != null && user.getId() != null) {
            try {
                marketSimMailService.sendLoginWelcomeAsync(user.getId(), "Email & Mot de passe");
            } catch (Exception ex) {
                log.warn("Envoi email de bienvenue au login ignoré pour {}: {}", user.getEmail(), ex.getMessage());
            }
        }

        return LoginResponse.builder()
                .accessToken(token)
                .tokenType("Bearer")
                .build();
    }

    public boolean isPseudoAvailable(String rawPseudo) {
        if (rawPseudo == null) return false;
        String trimmed = rawPseudo.trim();
        if (trimmed.startsWith("@")) trimmed = trimmed.substring(1).trim();
        if (!trimmed.matches("^[a-zA-Z0-9_-]{3,30}$")) return false;
        if ("admin".equalsIgnoreCase(trimmed) || trimmed.toLowerCase().startsWith("admin_")) return false;
        return !userRepository.existsByPseudoIgnoreCase(trimmed);
    }
}
