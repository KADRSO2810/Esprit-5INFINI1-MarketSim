package com.marketsimulator.controller;

import com.marketsimulator.domain.MailOutbox;
import com.marketsimulator.domain.User;
import com.marketsimulator.exception.ResourceNotFoundException;
import com.marketsimulator.repository.UserRepository;
import com.marketsimulator.service.mail.MarketSimMailService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

@RestController
@RequiredArgsConstructor
@Tag(name = "MarketSim Mailer", description = "Consultation des emails officiels envoyés par MarketSim (Confirmation, Certificats, Rewards, Sécurité)")
@SecurityRequirement(name = "BearerAuth")
public class MailOutboxController {

    private final MarketSimMailService mailService;
    private final UserRepository userRepository;

    @Operation(summary = "Consulter mes emails MarketSim reçus (inscription, certifications, récompenses, sécurité)")
    @GetMapping("/api/mail/mine")
    public ResponseEntity<Map<String, Object>> getMyEmails(@AuthenticationPrincipal UserDetails userDetails) {
        User user = userRepository.findByEmail(userDetails.getUsername())
                .orElseThrow(() -> new ResourceNotFoundException("Utilisateur introuvable : " + userDetails.getUsername()));
        List<MailOutbox> emails = mailService.getEmailsForUser(user);
        return ResponseEntity.ok(Map.of(
                "smtpConfigured", mailService.isSmtpConfigured(),
                "emailVerified", Boolean.TRUE.equals(user.getEmailVerified()),
                "emails", emails
        ));
    }

    @Operation(summary = "Boîte d'envoi globale MarketSim Mailer (Admin)")
    @GetMapping("/api/admin/mail/outbox")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Map<String, Object>> getAdminOutbox() {
        List<MailOutbox> emails = mailService.getAllOutbox();
        return ResponseEntity.ok(Map.of(
                "smtpConfigured", mailService.isSmtpConfigured(),
                "totalCount", emails.size(),
                "emails", emails
        ));
    }
}
