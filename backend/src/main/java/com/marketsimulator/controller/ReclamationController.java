package com.marketsimulator.controller;

import com.marketsimulator.domain.User;
import com.marketsimulator.dto.reclamation.ReclamationDtos.*;
import com.marketsimulator.exception.ResourceNotFoundException;
import com.marketsimulator.repository.UserRepository;
import com.marketsimulator.service.reclamation.ReclamationService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequiredArgsConstructor
@Tag(name = "Réclamations & Plaintes", description = "Soumission de réclamations par les traders, fils de discussion et bulles de notification bidirectionnelles avec l'administrateur")
@SecurityRequirement(name = "BearerAuth")
public class ReclamationController {

    private final ReclamationService reclamationService;
    private final UserRepository userRepository;

    @Operation(summary = "Soumettre une nouvelle réclamation ou plainte à l'administrateur")
    @PostMapping("/api/reclamations")
    public ResponseEntity<ReclamationDto> submitReclamation(
            @AuthenticationPrincipal UserDetails userDetails,
            @RequestBody CreateReclamationRequest request) {
        User user = resolveUser(userDetails);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(reclamationService.submitReclamation(user, request));
    }

    @Operation(summary = "Envoyer un message de suivi dans la conversation d'une réclamation (Trader)")
    @PostMapping("/api/reclamations/{id}/reply")
    public ResponseEntity<ReclamationDto> addTraderReply(
            @AuthenticationPrincipal UserDetails userDetails,
            @PathVariable Long id,
            @RequestBody ReplyReclamationRequest request) {
        User user = resolveUser(userDetails);
        return ResponseEntity.ok(reclamationService.addTraderReply(user, id, request != null ? request.getContent() : null));
    }

    @Operation(summary = "Consulter l'historique et le statut de mes réclamations")
    @GetMapping("/api/reclamations/mine")
    public ResponseEntity<List<ReclamationDto>> getMyReclamations(
            @AuthenticationPrincipal UserDetails userDetails) {
        return ResponseEntity.ok(reclamationService.getMyReclamations(resolveUser(userDetails)));
    }

    @Operation(summary = "Récupérer les réponses Admin non lues pour la bulle de notification du trader")
    @GetMapping("/api/reclamations/unread-replies")
    public ResponseEntity<List<ReclamationDto>> getUnreadRepliesForTrader(
            @AuthenticationPrincipal UserDetails userDetails) {
        return ResponseEntity.ok(reclamationService.getUnreadRepliesForTrader(resolveUser(userDetails)));
    }

    @Operation(summary = "Marquer la réponse Admin d'une réclamation comme lue par le trader")
    @PostMapping("/api/reclamations/{id}/mark-reply-read")
    public ResponseEntity<Map<String, Object>> markReplyRead(
            @AuthenticationPrincipal UserDetails userDetails,
            @PathVariable Long id) {
        reclamationService.markReplyReadByTrader(resolveUser(userDetails), id);
        return ResponseEntity.ok(Map.of("ok", true));
    }

    @Operation(summary = "Tableau de bord Admin de toutes les réclamations reçues")
    @GetMapping("/api/admin/reclamations")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<AdminReclamationsDashboardDto> getAdminReclamations() {
        return ResponseEntity.ok(reclamationService.getAdminDashboard());
    }

    @Operation(summary = "Récupérer les réclamations non lues pour la bulle de notification Admin")
    @GetMapping("/api/admin/reclamations/unread")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<List<ReclamationDto>> getUnreadForAdmin() {
        return ResponseEntity.ok(reclamationService.getUnreadForAdmin());
    }

    @Operation(summary = "Marquer une réclamation comme lue par l'Admin")
    @PostMapping("/api/admin/reclamations/{id}/mark-read")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Map<String, Object>> markReadByAdmin(@PathVariable Long id) {
        reclamationService.markReadByAdmin(id);
        return ResponseEntity.ok(Map.of("ok", true));
    }

    @Operation(summary = "Répondre à une réclamation et mettre à jour son statut (Admin)")
    @PutMapping("/api/admin/reclamations/{id}/respond")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ReclamationDto> respondToReclamation(
            @AuthenticationPrincipal UserDetails adminDetails,
            @PathVariable Long id,
            @RequestBody RespondReclamationRequest request) {
        User admin = resolveUser(adminDetails);
        return ResponseEntity.ok(reclamationService.respondToReclamation(admin, id, request));
    }

    private User resolveUser(UserDetails userDetails) {
        return userRepository.findByEmail(userDetails.getUsername())
                .orElseThrow(() -> new ResourceNotFoundException("Utilisateur introuvable : " + userDetails.getUsername()));
    }
}
