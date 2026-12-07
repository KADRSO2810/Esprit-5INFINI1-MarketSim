package com.marketsimulator.controller;

import com.marketsimulator.domain.User;
import com.marketsimulator.dto.learning.CertificationRewardDtos.*;
import com.marketsimulator.exception.ResourceNotFoundException;
import com.marketsimulator.repository.UserRepository;
import com.marketsimulator.service.learning.CertificationRewardService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/admin/certifications")
@RequiredArgsConstructor
@Tag(name = "Administration — Certifications & Rewards", description = "Suivi des certifications obtenues par les utilisateurs et attribution de récompenses réelles")
@SecurityRequirement(name = "BearerAuth")
@PreAuthorize("hasRole('ADMIN')")
public class AdminCertificationController {

    private final CertificationRewardService certificationRewardService;
    private final UserRepository userRepository;

    @Operation(summary = "Tableau de bord Admin des utilisateurs certifiés et récompenses en attente ou attribuées")
    @GetMapping
    public ResponseEntity<AdminCertificationsDashboardDto> getCertificationsDashboard() {
        return ResponseEntity.ok(certificationRewardService.getAdminDashboard());
    }

    @Operation(summary = "Lister le catalogue des Packs de Récompenses recommandés par certification")
    @GetMapping("/presets")
    public ResponseEntity<List<RewardPresetDto>> getRewardPresets() {
        return ResponseEntity.ok(certificationRewardService.getAllPresets());
    }

    @Operation(summary = "Attribuer une récompense réelle (Cash Portefeuille, XP Leaderboard, Mention PDF, Statut VIP) à un utilisateur certifié")
    @PostMapping("/grant")
    public ResponseEntity<CertificationRewardDto> grantCertificationReward(
            @AuthenticationPrincipal UserDetails adminDetails,
            @RequestBody GrantCertificationRewardRequest request) {
        User adminUser = userRepository.findByEmail(adminDetails.getUsername())
                .orElseThrow(() -> new ResourceNotFoundException("Administrateur introuvable : " + adminDetails.getUsername()));
        CertificationRewardDto granted = certificationRewardService.grantReward(adminUser, request);
        return ResponseEntity.ok(granted);
    }
}
