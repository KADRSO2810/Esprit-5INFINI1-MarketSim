package com.marketsimulator.controller;

import com.marketsimulator.domain.User;
import com.marketsimulator.dto.social.SocialDtos.*;
import com.marketsimulator.exception.ResourceNotFoundException;
import com.marketsimulator.repository.UserRepository;
import com.marketsimulator.service.social.SocialMessagingService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/social")
@RequiredArgsConstructor
@Tag(name = "Amis & Messagerie Interne", description = "Ajout d'amis par pseudo unique, messagerie texte/émojis/vocaux et notifications temps réel")
@SecurityRequirement(name = "BearerAuth")
public class SocialController {

    private final SocialMessagingService socialService;
    private final UserRepository userRepository;

    @Operation(summary = "Rechercher des traders par pseudo unique")
    @GetMapping("/users/search")
    public ResponseEntity<List<UserSearchDto>> searchUsers(
            @AuthenticationPrincipal UserDetails userDetails,
            @RequestParam("q") String query) {
        return ResponseEntity.ok(socialService.searchUsersByPseudo(resolveUser(userDetails), query));
    }

    @Operation(summary = "Récupérer mes amis, demandes reçues et demandes envoyées")
    @GetMapping("/friends")
    public ResponseEntity<FriendsOverviewDto> getFriendsOverview(
            @AuthenticationPrincipal UserDetails userDetails) {
        return ResponseEntity.ok(socialService.getFriendsOverview(resolveUser(userDetails)));
    }

    @Operation(summary = "Envoyer une demande d'amitié via le pseudo unique")
    @PostMapping("/friends/request")
    public ResponseEntity<FriendRequestDto> sendFriendRequest(
            @AuthenticationPrincipal UserDetails userDetails,
            @RequestBody SendFriendRequestPayload payload) {
        return ResponseEntity.ok(socialService.sendFriendRequest(resolveUser(userDetails), payload.getPseudo()));
    }

    @Operation(summary = "Accepter ou refuser une demande d'amitié reçue")
    @PostMapping("/friends/{friendshipId}/respond")
    public ResponseEntity<FriendRequestDto> respondFriendRequest(
            @AuthenticationPrincipal UserDetails userDetails,
            @PathVariable Long friendshipId,
            @RequestBody RespondFriendRequestPayload payload) {
        return ResponseEntity.ok(
                socialService.respondToFriendRequest(resolveUser(userDetails), friendshipId, payload.isAccept()));
    }

    @Operation(summary = "Supprimer un ami ou annuler une demande d'amitié")
    @DeleteMapping("/friends/{friendshipId}")
    public ResponseEntity<Void> removeFriend(
            @AuthenticationPrincipal UserDetails userDetails,
            @PathVariable Long friendshipId) {
        socialService.removeFriendship(resolveUser(userDetails), friendshipId);
        return ResponseEntity.noContent().build();
    }

    @Operation(summary = "Charger une conversation avec un ami et marquer ses messages comme lus")
    @GetMapping("/messages/{friendUserId}")
    public ResponseEntity<List<DirectMessageDto>> getConversation(
            @AuthenticationPrincipal UserDetails userDetails,
            @PathVariable Long friendUserId) {
        return ResponseEntity.ok(socialService.getConversation(resolveUser(userDetails), friendUserId));
    }

    @Operation(summary = "Marquer les messages d'un ami comme lus")
    @PostMapping("/messages/{friendUserId}/read")
    public ResponseEntity<Void> markRead(
            @AuthenticationPrincipal UserDetails userDetails,
            @PathVariable Long friendUserId) {
        socialService.markConversationRead(resolveUser(userDetails), friendUserId);
        return ResponseEntity.ok().build();
    }

    @Operation(summary = "Envoyer un message texte/émoji ou message vocal à un ami")
    @PostMapping("/messages")
    public ResponseEntity<DirectMessageDto> sendMessage(
            @AuthenticationPrincipal UserDetails userDetails,
            @RequestBody SendMessagePayload payload) {
        return ResponseEntity.ok(socialService.sendMessage(resolveUser(userDetails), payload));
    }

    @Operation(summary = "Résumé des messages non lus et demandes d'amis en attente (notifications login & bulle)")
    @GetMapping("/notifications/summary")
    public ResponseEntity<SocialNotificationSummaryDto> getNotificationSummary(
            @AuthenticationPrincipal UserDetails userDetails) {
        return ResponseEntity.ok(socialService.getNotificationSummary(resolveUser(userDetails)));
    }

    private User resolveUser(UserDetails userDetails) {
        return userRepository.findByEmail(userDetails.getUsername())
                .orElseThrow(() -> new ResourceNotFoundException("Utilisateur introuvable : " + userDetails.getUsername()));
    }
}
