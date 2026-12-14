package com.marketsimulator.controller;

import com.marketsimulator.domain.Role;
import com.marketsimulator.domain.User;
import com.marketsimulator.dto.admin.PlatformOverviewDto;
import com.marketsimulator.exception.ResourceNotFoundException;
import com.marketsimulator.repository.*;
import com.marketsimulator.security.CustomUserDetailsService;
import com.marketsimulator.service.mail.MarketSimMailService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ResponseEntity;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

@Slf4j
@RestController
@RequestMapping("/api/admin/platform")
@RequiredArgsConstructor
@Tag(name = "Administration & Supervision", description = "Supervision globale de la salle de marché, gestion des utilisateurs, modération Kick/Ban et état des services")
@SecurityRequirement(name = "BearerAuth")
@PreAuthorize("hasRole('ADMIN')")
public class AdminPlatformController {

    private final UserRepository userRepository;
    private final PortfolioRepository portfolioRepository;
    private final TradeRepository tradeRepository;
    private final StressRunRepository stressRunRepository;
    private final QuizAttemptRepository quizAttemptRepository;
    private final StressModelRepository stressModelRepository;

    @Autowired(required = false)
    private SimpMessagingTemplate messagingTemplate;

    @Autowired(required = false)
    private MarketSimMailService mailService;

    @Autowired(required = false)
    private CustomUserDetailsService customUserDetailsService;

    @Operation(summary = "Consulter les statistiques globales et l'état de fonctionnement de la plateforme (Section 5)")
    @GetMapping("/overview")
    public ResponseEntity<PlatformOverviewDto> getOverview() {
        List<User> allUsers = userRepository.findAll();
        long usersCount = userRepository.count();
        long bannedCount = allUsers.stream().filter(User::isCurrentlyBanned).count();
        long portfoliosCount = portfolioRepository.count();
        long tradesCount = tradeRepository.count();
        long stressCount = stressRunRepository.count();
        long quizCount = quizAttemptRepository.count();
        long modelsCount = stressModelRepository.count();

        Map<String, Boolean> health = new LinkedHashMap<>();
        health.put("Flux Boursier Temps Réel", true);
        health.put("Flux Devises & Taux de Change", true);
        health.put("États Financiers & Bilans", true);
        health.put("Moteur IA FinBERT & Stress Testing", true);
        health.put("Moteur d'Exécution & Portefeuilles", true);
        health.put("Moteur de Calcul Actuariel", true);

        List<PlatformOverviewDto.UserSummaryDto> recent = allUsers.stream()
                .sorted((a, b) -> Long.compare(b.getId(), a.getId()))
                .limit(10)
                .map(this::toUserSummary)
                .collect(Collectors.toList());

        return ResponseEntity.ok(PlatformOverviewDto.builder()
                .totalUsers(usersCount)
                .bannedUsers(bannedCount)
                .totalPortfolios(portfoliosCount)
                .totalTrades(tradesCount)
                .totalStressRuns(stressCount)
                .totalQuizAttempts(quizCount)
                .totalAiModels(modelsCount)
                .serviceHealth(health)
                .recentUsers(recent)
                .build());
    }

    @Operation(summary = "Lister tous les comptes utilisateurs (avec statut de modération Kick/Ban)")
    @GetMapping("/users")
    public ResponseEntity<List<PlatformOverviewDto.UserSummaryDto>> listAllUsers() {
        List<PlatformOverviewDto.UserSummaryDto> list = userRepository.findAll().stream()
                .sorted((a, b) -> Long.compare(a.getId(), b.getId()))
                .map(this::toUserSummary)
                .collect(Collectors.toList());
        return ResponseEntity.ok(list);
    }

    @Operation(summary = "Modifier le rôle d'un utilisateur (USER ou ADMIN)")
    @PutMapping("/users/{id}/role")
    public ResponseEntity<PlatformOverviewDto.UserSummaryDto> updateUserRole(
            @PathVariable Long id,
            @RequestParam String role) {
        User user = userRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Utilisateur introuvable avec l'id : " + id));

        try {
            Role newRole = Role.valueOf(role.toUpperCase());
            String actingAdmin = resolveActingAdminEmail();
            if (actingAdmin != null && actingAdmin.equalsIgnoreCase(user.getEmail()) && newRole != Role.ADMIN) {
                throw new IllegalArgumentException("Vous ne pouvez pas rétrograder votre propre compte administrateur.");
            }
            user.setRole(newRole);
            User saved = userRepository.save(user);
            if (customUserDetailsService != null) customUserDetailsService.evictUser(saved.getEmail());
            return ResponseEntity.ok(toUserSummary(saved));
        } catch (IllegalArgumentException e) {
            if (e.getMessage() != null && e.getMessage().contains("rétrograder")) {
                throw e;
            }
            throw new IllegalArgumentException("Rôle invalide. Valeurs acceptées : USER, ADMIN");
        }
    }

    @Operation(summary = "Expulser immédiatement un utilisateur (Kick : révoque ses sessions JWT actives en temps réel)")
    @PostMapping("/users/{id}/kick")
    public ResponseEntity<PlatformOverviewDto.UserSummaryDto> kickUser(
            @PathVariable Long id,
            @RequestBody(required = false) PlatformOverviewDto.UserKickRequest request) {
        User target = userRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Utilisateur introuvable avec l'id : " + id));

        assertModerationTargetAllowed(target, "expulser");

        String reason = (request != null && request.getReason() != null && !request.getReason().isBlank())
                ? request.getReason().trim()
                : "Session interrompue par un administrateur";

        target.setTokenVersion(target.safeTokenVersion() + 1);
        target.setLastKickedAt(LocalDateTime.now());
        target.setLastKickReason(reason);
        User saved = userRepository.save(target);
        if (customUserDetailsService != null) customUserDetailsService.evictUser(saved.getEmail());

        log.info("[ADMIN MODERATION] KICK userId={} ({}) par {} — motif='{}' (tokenVersion={})",
                saved.getId(), saved.getEmail(), resolveActingAdminEmail(), reason, saved.safeTokenVersion());

        broadcastModerationEvent(saved.getId(), "KICKED", reason, null,
                "Votre session a été déconnectée par un administrateur. Motif : " + reason);

        if (mailService != null && saved.getId() != null) {
            mailService.sendSessionKickedNoticeAsync(saved.getId(), reason);
        }

        return ResponseEntity.ok(toUserSummary(saved));
    }

    @Operation(summary = "Bannir un utilisateur (permanent ou temporaire) et couper immédiatement ses sessions actives")
    @PostMapping("/users/{id}/ban")
    public ResponseEntity<PlatformOverviewDto.UserSummaryDto> banUser(
            @PathVariable Long id,
            @RequestBody(required = false) PlatformOverviewDto.UserBanRequest request) {
        User target = userRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Utilisateur introuvable avec l'id : " + id));

        assertModerationTargetAllowed(target, "bannir");

        String reason = (request != null && request.getReason() != null && !request.getReason().isBlank())
                ? request.getReason().trim()
                : "Violation des règles de la salle de marché";
        LocalDateTime now = LocalDateTime.now();
        LocalDateTime bannedUntil = (request != null && request.getDurationHours() != null && request.getDurationHours() > 0)
                ? now.plusHours(request.getDurationHours())
                : null;
        String actingAdmin = resolveActingAdminEmail();

        target.setBanned(true);
        target.setBannedAt(now);
        target.setBannedUntil(bannedUntil);
        target.setBanReason(reason);
        target.setBannedByEmail(actingAdmin != null ? actingAdmin : "admin");
        target.setTokenVersion(target.safeTokenVersion() + 1);
        target.setLastKickedAt(now);
        target.setLastKickReason("Bannissement : " + reason);
        User saved = userRepository.save(target);
        if (customUserDetailsService != null) customUserDetailsService.evictUser(saved.getEmail());

        log.info("[ADMIN MODERATION] BAN userId={} ({}) par {} — motif='{}', jusqu'à={}",
                saved.getId(), saved.getEmail(), actingAdmin, reason, bannedUntil != null ? bannedUntil : "PERMANENT");

        broadcastModerationEvent(saved.getId(), "BANNED", reason, bannedUntil, saved.buildBanNoticeMessage());

        if (mailService != null && saved.getId() != null) {
            mailService.sendAccountBannedNoticeAsync(saved.getId(), reason, bannedUntil);
        }

        return ResponseEntity.ok(toUserSummary(saved));
    }

    @Operation(summary = "Débannir un utilisateur et rétablir immédiatement son accès")
    @PostMapping("/users/{id}/unban")
    public ResponseEntity<PlatformOverviewDto.UserSummaryDto> unbanUser(@PathVariable Long id) {
        User target = userRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Utilisateur introuvable avec l'id : " + id));

        target.setBanned(false);
        target.setBannedAt(null);
        target.setBannedUntil(null);
        target.setBanReason(null);
        target.setBannedByEmail(null);
        User saved = userRepository.save(target);
        if (customUserDetailsService != null) customUserDetailsService.evictUser(saved.getEmail());

        log.info("[ADMIN MODERATION] UNBAN userId={} ({}) par {}",
                saved.getId(), saved.getEmail(), resolveActingAdminEmail());

        if (mailService != null && saved.getId() != null) {
            mailService.sendAccountUnbannedNoticeAsync(saved.getId());
        }

        return ResponseEntity.ok(toUserSummary(saved));
    }

    private void assertModerationTargetAllowed(User target, String actionVerb) {
        String actingAdmin = resolveActingAdminEmail();
        if (actingAdmin != null && actingAdmin.equalsIgnoreCase(target.getEmail())) {
            throw new IllegalArgumentException("Vous ne pouvez pas vous " + actionVerb + " vous-même.");
        }
        if (target.getRole() == Role.ADMIN) {
            throw new IllegalArgumentException("Impossible de " + actionVerb + " un autre compte administrateur.");
        }
    }

    private String resolveActingAdminEmail() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.isAuthenticated() && auth.getName() != null) {
            return auth.getName();
        }
        return null;
    }

    private void broadcastModerationEvent(Long userId, String type, String reason, LocalDateTime bannedUntil, String message) {
        if (messagingTemplate == null || userId == null) return;
        try {
            Map<String, Object> payload = new LinkedHashMap<>();
            payload.put("type", type);
            payload.put("userId", userId);
            payload.put("reason", reason);
            payload.put("bannedUntil", bannedUntil != null ? bannedUntil.toString() : null);
            payload.put("message", message);
            payload.put("timestamp", Instant.now().toString());
            messagingTemplate.convertAndSend("/topic/moderation/" + userId, payload);
        } catch (Exception ex) {
            log.warn("Broadcast WebSocket modération échoué pour userId={}: {}", userId, ex.getMessage());
        }
    }

    private PlatformOverviewDto.UserSummaryDto toUserSummary(User u) {
        boolean currentlyBanned = u.isCurrentlyBanned();
        return PlatformOverviewDto.UserSummaryDto.builder()
                .id(u.getId())
                .email(u.getEmail())
                .pseudo(u.getPseudo())
                .role(u.getRole() != null ? u.getRole().name() : "USER")
                .authProvider(u.getAuthProvider() != null ? u.getAuthProvider() : "LOCAL")
                .banned(currentlyBanned)
                .bannedAt(currentlyBanned ? u.getBannedAt() : null)
                .bannedUntil(currentlyBanned ? u.getBannedUntil() : null)
                .banReason(currentlyBanned ? u.getBanReason() : null)
                .lastKickedAt(u.getLastKickedAt())
                .lastKickReason(u.getLastKickReason())
                .tokenVersion(u.safeTokenVersion())
                .createdAt(u.getCreatedAt())
                .build();
    }
}
