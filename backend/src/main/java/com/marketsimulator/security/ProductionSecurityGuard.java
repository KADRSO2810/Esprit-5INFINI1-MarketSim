package com.marketsimulator.security;

import jakarta.annotation.PostConstruct;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Set;

/**
 * Garde-fou de démarrage actif uniquement sous le profil {@code prod}.
 * Empêche le serveur de démarrer si un secret critique est absent, faible ou issu
 * des valeurs de développement, ou si une option dangereuse est activée.
 */
@Slf4j
@Component
@Profile("prod")
public class ProductionSecurityGuard {

    private static final int MIN_JWT_SECRET_BYTES = 32;
    private static final int MIN_ADMIN_PASSWORD_LENGTH = 12;

    private static final Set<String> FORBIDDEN_DEV_PASSWORDS = Set.of(
            "admin@marketsim2026!",
            "changeme",
            "changemedevadmin2026!",
            "password",
            "admin123",
            "12345678"
    );

    private final String jwtSecret;
    private final boolean googleDevFallbackEnabled;
    private final String corsAllowedOrigins;
    private final boolean adminBootstrapEnabled;
    private final String adminEmail;
    private final String adminPassword;

    public ProductionSecurityGuard(
            @Value("${app.jwt.secret:}") String jwtSecret,
            @Value("${app.google.dev-fallback-enabled:false}") boolean googleDevFallbackEnabled,
            @Value("${app.cors.allowed-origins:}") String corsAllowedOrigins,
            @Value("${app.admin.bootstrap-enabled:false}") boolean adminBootstrapEnabled,
            @Value("${app.admin.email:}") String adminEmail,
            @Value("${app.admin.password:}") String adminPassword
    ) {
        this.jwtSecret = jwtSecret;
        this.googleDevFallbackEnabled = googleDevFallbackEnabled;
        this.corsAllowedOrigins = corsAllowedOrigins;
        this.adminBootstrapEnabled = adminBootstrapEnabled;
        this.adminEmail = adminEmail;
        this.adminPassword = adminPassword;
    }

    @PostConstruct
    public void validate() {
        List<String> errors = new ArrayList<>();

        // 1. JWT_SECRET obligatoire, >= 32 octets, différent des clés de dev
        String cleanJwt = jwtSecret == null ? "" : jwtSecret.trim();
        if (cleanJwt.isEmpty()) {
            errors.add("JWT_SECRET est obligatoire en profil prod.");
        } else if (cleanJwt.getBytes(StandardCharsets.UTF_8).length < MIN_JWT_SECRET_BYTES) {
            errors.add("JWT_SECRET doit contenir au minimum 32 octets (ex: openssl rand -hex 32).");
        } else if (cleanJwt.toLowerCase().contains("dev-only")
                || cleanJwt.toLowerCase().startsWith("4c69b2d8")) {
            errors.add("JWT_SECRET utilise une valeur de développement interdite en production.");
        }

        // 2. Google OAuth dev fallback strictement interdit en prod
        if (googleDevFallbackEnabled) {
            errors.add("GOOGLE_DEV_FALLBACK_ENABLED doit être false en production.");
        }

        // 3. CORS strict sans wildcard '*'
        String cleanCors = corsAllowedOrigins == null ? "" : corsAllowedOrigins.trim();
        if (cleanCors.isEmpty()) {
            errors.add("CORS_ALLOWED_ORIGINS doit spécifier au moins une origine HTTPS explicite en production.");
        } else {
            boolean hasWildcard = Arrays.stream(cleanCors.split(","))
                    .map(String::trim)
                    .anyMatch(o -> o.equals("*") || o.contains("*"));
            if (hasWildcard) {
                errors.add("CORS_ALLOWED_ORIGINS ne doit pas contenir '*' en production.");
            }
        }

        // 4. Si bootstrap admin activé en prod, mot de passe fort obligatoire
        if (adminBootstrapEnabled) {
            String cleanEmail = adminEmail == null ? "" : adminEmail.trim();
            String cleanPwd = adminPassword == null ? "" : adminPassword.trim();
            if (cleanEmail.isEmpty()) {
                errors.add("ADMIN_EMAIL est requis lorsque ADMIN_BOOTSTRAP_ENABLED=true en production.");
            }
            if (cleanPwd.length() < MIN_ADMIN_PASSWORD_LENGTH) {
                errors.add("ADMIN_PASSWORD doit contenir au moins 12 caractères lorsque ADMIN_BOOTSTRAP_ENABLED=true en production.");
            } else if (FORBIDDEN_DEV_PASSWORDS.contains(cleanPwd.toLowerCase())) {
                errors.add("ADMIN_PASSWORD ne peut pas utiliser un mot de passe de développement en production.");
            }
        }

        if (!errors.isEmpty()) {
            String summary = String.join(" | ", errors);
            log.error("[PROD SECURITY GUARD] Démarrage refusé : {}", summary);
            throw new IllegalStateException("Configuration production non sécurisée : " + summary);
        }

        log.info("[PROD SECURITY GUARD] Vérifications sécurité production validées (JWT >= 32o, CORS strict, Google dev-fallback OFF).");
    }
}
