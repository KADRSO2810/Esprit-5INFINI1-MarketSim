package com.marketsimulator.controller;

import com.marketsimulator.domain.User;
import com.marketsimulator.dto.arena.*;
import com.marketsimulator.repository.UserRepository;
import com.marketsimulator.service.arena.ArenaGameRoomService;
import com.marketsimulator.service.arena.FlashCrashArenaService;
import com.marketsimulator.service.arena.HistoricalArenaDataService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;

@RestController
@RequestMapping("/api/arena")
@Tag(name = "Flash Crash Arena", description = "Salles de trading historiques 1970-2023, multi-actifs, chandeliers 1m-1M, Futures & Meneur de Jeu")
@SecurityRequirement(name = "BearerAuth")
@RequiredArgsConstructor
public class ArenaController {

    private final FlashCrashArenaService arenaService;
    private final HistoricalArenaDataService historicalDataService;
    private final ArenaGameRoomService gameRoomService;
    private final UserRepository userRepository;

    // ─── Historical Catalog & Predefined Sessions (1970-2023) ────────────────

    @GetMapping("/presets")
    @Operation(summary = "Lister les sessions historiques prédéfinies (1970–2023)")
    public ResponseEntity<List<ArenaPresetSessionDto>> getPresetSessions() {
        return ResponseEntity.ok(historicalDataService.getPresetSessions());
    }

    @GetMapping("/assets")
    @Operation(summary = "Lister les actifs historiques réels disponibles (1970–2023)")
    public ResponseEntity<List<ArenaAssetMetaDto>> getHistoricalAssets() {
        return ResponseEntity.ok(historicalDataService.getAssetCatalog());
    }

    // ─── Multi-Asset Historical Rooms ────────────────────────────────────────

    @GetMapping("/rooms")
    @Operation(summary = "Lister les salles de jeu historiques actives et récentes")
    public ResponseEntity<List<ArenaRoomSummaryDto>> listRooms() {
        return ResponseEntity.ok(gameRoomService.listRooms());
    }

    @PostMapping("/rooms")
    @Operation(summary = "Créer une salle historique (session prédéfinie ou 1970-2023 personnalisée) en tant que Meneur de Jeu")
    public ResponseEntity<ArenaRoomStateDto> createRoom(
            @AuthenticationPrincipal UserDetails userDetails,
            @Valid @RequestBody ArenaCreateRoomRequest request
    ) {
        User host = resolveUser(userDetails);
        return ResponseEntity.ok(gameRoomService.createRoom(host, request));
    }

    @GetMapping("/rooms/{roomCode}")
    @Operation(summary = "Lire l'état complet d'une salle Arena (horloge, actifs, joueurs, Futures, log GM)")
    public ResponseEntity<ArenaRoomStateDto> getRoomState(@PathVariable String roomCode) {
        return ResponseEntity.ok(gameRoomService.getRoomState(roomCode));
    }

    @PostMapping("/rooms/{roomCode}/join")
    @Operation(summary = "Rejoindre une salle Arena via son code (ARENA-XXXX)")
    public ResponseEntity<ArenaRoomStateDto> joinRoom(
            @AuthenticationPrincipal UserDetails userDetails,
            @PathVariable String roomCode
    ) {
        User trader = resolveUser(userDetails);
        return ResponseEntity.ok(gameRoomService.joinRoom(trader, roomCode));
    }

    @DeleteMapping("/rooms/{roomCode}")
    @Operation(summary = "Supprimer une salle Arena (Meneur de Jeu créateur ou Administrateur)")
    public ResponseEntity<java.util.Map<String, Object>> deleteRoom(
            @AuthenticationPrincipal UserDetails userDetails,
            @PathVariable String roomCode
    ) {
        User actor = resolveUser(userDetails);
        gameRoomService.deleteRoom(actor, roomCode);
        return ResponseEntity.ok(java.util.Map.of("deleted", true, "roomCode", roomCode.trim().toUpperCase()));
    }

    @GetMapping("/rooms/{roomCode}/candles")
    @Operation(summary = "Chandeliers historiques OHLCV d'un actif de la salle (1m à 1M) strictement arrêtés au curseur de jeu")
    public ResponseEntity<ArenaSeriesResponseDto> getRoomCandles(
            @PathVariable String roomCode,
            @RequestParam(required = false) String symbol,
            @RequestParam(required = false) String timeframe
    ) {
        return ResponseEntity.ok(gameRoomService.getRoomCandles(roomCode, symbol, timeframe));
    }

    // ─── Meneur de Jeu (Game Master) Controls ────────────────────────────────

    @PostMapping("/rooms/{roomCode}/gm/moment")
    @Operation(summary = "Meneur de Jeu : piloter le moment de jeu (Start, Pause, Gel, Avance, Vitesse, Unité, News, Clôture)")
    public ResponseEntity<ArenaRoomStateDto> gmControlMoment(
            @AuthenticationPrincipal UserDetails userDetails,
            @PathVariable String roomCode,
            @Valid @RequestBody ArenaGmMomentRequest request
    ) {
        User gm = resolveUser(userDetails);
        return ResponseEntity.ok(gameRoomService.gmControlMoment(gm, roomCode, request));
    }

    @PostMapping("/rooms/{roomCode}/gm/futures")
    @Operation(summary = "Meneur de Jeu : lancer des achats/contrats futurs (signal ouvert ou exécution collective)")
    public ResponseEntity<ArenaRoomStateDto> gmLaunchFuture(
            @AuthenticationPrincipal UserDetails userDetails,
            @PathVariable String roomCode,
            @Valid @RequestBody ArenaGmLaunchFutureRequest request
    ) {
        User gm = resolveUser(userDetails);
        return ResponseEntity.ok(gameRoomService.gmLaunchFuture(gm, roomCode, request));
    }

    @PostMapping("/rooms/{roomCode}/gm/pass-session")
    @Operation(summary = "Meneur de Jeu : passer à la session historique suivante (ou personnalisée)")
    public ResponseEntity<ArenaRoomStateDto> gmPassSession(
            @AuthenticationPrincipal UserDetails userDetails,
            @PathVariable String roomCode,
            @RequestBody(required = false) ArenaGmPassSessionRequest request
    ) {
        User gm = resolveUser(userDetails);
        return ResponseEntity.ok(gameRoomService.gmPassSession(gm, roomCode,
                request != null ? request : new ArenaGmPassSessionRequest()));
    }

    // ─── Trader Spot & Futures Orders ────────────────────────────────────────

    @PostMapping("/rooms/{roomCode}/orders/spot")
    @Operation(summary = "Passer un ordre Spot (BUY, SELL, CLOSE) sur un actif de la room au prix historique courant")
    public ResponseEntity<ArenaRoomStateDto> submitSpotOrder(
            @AuthenticationPrincipal UserDetails userDetails,
            @PathVariable String roomCode,
            @Valid @RequestBody ArenaSpotOrderRequest request
    ) {
        User trader = resolveUser(userDetails);
        return ResponseEntity.ok(gameRoomService.submitSpotOrder(trader, roomCode, request));
    }

    @PostMapping("/rooms/{roomCode}/orders/future")
    @Operation(summary = "Placer ou clôturer un contrat Future / Achat Futur Programmé")
    public ResponseEntity<ArenaRoomStateDto> submitFutureOrder(
            @AuthenticationPrincipal UserDetails userDetails,
            @PathVariable String roomCode,
            @Valid @RequestBody ArenaFutureOrderRequest request
    ) {
        User trader = resolveUser(userDetails);
        return ResponseEntity.ok(gameRoomService.submitFutureOrder(trader, roomCode, request));
    }

    // ─── Hall of Fame & Legacy Boss Endpoints (Preserved Compatibility) ───────

    @GetMapping("/bosses")
    @Operation(summary = "Lister les scénarios historiques Arena")
    public ResponseEntity<List<ArenaBossDto>> getAllBosses() {
        return ResponseEntity.ok(arenaService.getBosses());
    }

    @GetMapping("/bosses/{bossId}")
    @Operation(summary = "Récupérer un scénario Arena spécifique")
    public ResponseEntity<ArenaBossDto> getBossById(@PathVariable String bossId) {
        return arenaService.getBossById(bossId)
                .map(ResponseEntity::ok)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Boss introuvable."));
    }

    @PostMapping("/runs")
    @Operation(summary = "Enregistrer un score historique Arena")
    public ResponseEntity<ArenaRunResponse> submitRun(
            @AuthenticationPrincipal UserDetails userDetails,
            @Valid @RequestBody ArenaRunRequest request
    ) {
        User user = resolveUser(userDetails);
        return ResponseEntity.ok(arenaService.recordArenaRun(user, request));
    }

    @GetMapping("/leaderboard")
    @Operation(summary = "Récupérer le classement mondial Flash Crash Arena")
    public ResponseEntity<List<ArenaLeaderboardEntryDto>> getLeaderboard() {
        return ResponseEntity.ok(arenaService.getLeaderboard());
    }

    @GetMapping("/my-history")
    @Operation(summary = "Récupérer l'historique personnel du trader")
    public ResponseEntity<List<ArenaRunResponse>> getMyHistory(
            @AuthenticationPrincipal UserDetails userDetails
    ) {
        User user = resolveUser(userDetails);
        return ResponseEntity.ok(arenaService.getUserHistory(user));
    }

    private User resolveUser(UserDetails userDetails) {
        if (userDetails == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Authentification requise.");
        }
        return userRepository.findByEmail(userDetails.getUsername())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Utilisateur introuvable."));
    }
}
