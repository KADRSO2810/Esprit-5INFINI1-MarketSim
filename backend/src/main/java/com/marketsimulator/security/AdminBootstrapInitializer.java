package com.marketsimulator.security;

import com.marketsimulator.domain.Role;
import com.marketsimulator.domain.User;
import com.marketsimulator.repository.UserRepository;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Initialise le compte administrateur dédié au démarrage afin que l'inscription publique
 * reste strictement réservée aux comptes traders (Role.USER).
 */
@Slf4j
@Component
public class AdminBootstrapInitializer implements ApplicationRunner {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final String adminEmail;
    private final String adminPassword;
    private final boolean bootstrapEnabled;

    public AdminBootstrapInitializer(
            UserRepository userRepository,
            PasswordEncoder passwordEncoder,
            @Value("${app.admin.email:admin@marketsimulator.com}") String adminEmail,
            @Value("${app.admin.password:Admin@MarketSim2026!}") String adminPassword,
            @Value("${app.admin.bootstrap-enabled:true}") boolean bootstrapEnabled) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.adminEmail = adminEmail;
        this.adminPassword = adminPassword;
        this.bootstrapEnabled = bootstrapEnabled;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        ensureAdminAccount();
    }

    public void ensureAdminAccount() {
        if (!bootstrapEnabled) {
            return;
        }
        String normalizedEmail = adminEmail == null ? "" : adminEmail.trim().toLowerCase();
        if (normalizedEmail.isEmpty() || adminPassword == null || adminPassword.isBlank()) {
            log.warn("Bootstrap administrateur ignoré : email ou mot de passe manquant.");
            return;
        }

        userRepository.findByEmail(normalizedEmail).ifPresentOrElse(existing -> {
            boolean dirty = false;
            if (existing.getRole() != Role.ADMIN) {
                existing.setRole(Role.ADMIN);
                dirty = true;
                log.info("Rôle ADMIN restauré pour le compte administrateur dédié : {}", normalizedEmail);
            }
            if (existing.getPseudo() == null || existing.getPseudo().isBlank()) {
                existing.setPseudo(resolveUniqueAdminPseudo());
                dirty = true;
            }
            if (dirty) {
                userRepository.save(existing);
            }
        }, () -> {
            String adminPseudo = resolveUniqueAdminPseudo();
            User admin = User.builder()
                    .email(normalizedEmail)
                    .pseudo(adminPseudo)
                    .passwordHash(passwordEncoder.encode(adminPassword))
                    .role(Role.ADMIN)
                    .build();
            userRepository.save(admin);
            log.info("Compte administrateur dédié initialisé : {} (pseudo=@{})", normalizedEmail, adminPseudo);
        });
    }

    private String resolveUniqueAdminPseudo() {
        if (!userRepository.existsByPseudoIgnoreCase("admin")) {
            return "admin";
        }
        int suffix = 2;
        while (userRepository.existsByPseudoIgnoreCase("admin_" + suffix)) {
            suffix++;
        }
        return "admin_" + suffix;
    }
}
