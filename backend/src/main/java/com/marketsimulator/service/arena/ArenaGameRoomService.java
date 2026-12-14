package com.marketsimulator.service.arena;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.marketsimulator.domain.*;
import com.marketsimulator.dto.arena.*;
import com.marketsimulator.dto.arena.ArenaRoomStateDto.*;
import com.marketsimulator.repository.ArenaGameRoomRepository;
import com.marketsimulator.repository.ArenaRoomParticipantRepository;
import com.marketsimulator.repository.ArenaRunRepository;
import com.marketsimulator.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.security.SecureRandom;
import java.time.LocalDateTime;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;

@Service
@RequiredArgsConstructor
@Slf4j
public class ArenaGameRoomService {

    private static final double FEE_RATE = 0.0005;
    private static final String CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private static final SecureRandom RANDOM = new SecureRandom();

    private final ArenaGameRoomRepository roomRepository;
    private final ArenaRoomParticipantRepository participantRepository;
    private final ArenaRunRepository arenaRunRepository;
    private final UserRepository userRepository;
    private final HistoricalArenaDataService historicalDataService;
    private final ObjectMapper objectMapper;
    private final SimpMessagingTemplate messagingTemplate;

    // Cache timelines in memory by roomCode + ":" + sessionIndex + ":" + timeframe for fast stepping
    private final Map<String, HistoricalArenaDataService.TimelineGrid> timelineCache = new ConcurrentHashMap<>();
    private final AtomicBoolean autoPlayLikelyActive = new AtomicBoolean(false);
    private final AtomicLong lastIdleAutoPlayDbCheckMs = new AtomicLong(0L);
    private static final long IDLE_AUTO_PLAY_CHECK_INTERVAL_MS = 30_000L;

    public List<ArenaRoomSummaryDto> listRooms() {
        return roomRepository.findTop25ByOrderByCreatedAtDesc().stream()
                .map(room -> {
                    List<String> assets = readList(room.getAssetsJson(), new TypeReference<>() {});
                    int count = (int) participantRepository.countByRoomId(room.getId());
                    String gmName = userRepository.findById(room.getHostUserId())
                            .map(u -> shortEmailName(u.getEmail()))
                            .orElse("Meneur de Jeu");
                    return ArenaRoomSummaryDto.builder()
                            .id(room.getId())
                            .roomCode(room.getRoomCode())
                            .title(room.getTitle())
                            .presetId(room.getPresetId())
                            .sessionIndex(room.getSessionIndex())
                            .status(room.getStatus().name())
                            .startDate(room.getStartDate())
                            .endDate(room.getEndDate())
                            .activeTimeframe(room.getActiveTimeframe())
                            .currentStep(room.getCurrentStep())
                            .totalSteps(room.getTotalSteps())
                            .initialCapital(room.getInitialCapital().doubleValue())
                            .participantCount(count)
                            .futuresEnabled(room.getFuturesEnabled())
                            .ordersFrozen(room.getOrdersFrozen())
                            .hostUserId(room.getHostUserId())
                            .gameMasterName(gmName)
                            .assets(assets)
                            .createdAt(room.getCreatedAt())
                            .build();
                })
                .toList();
    }

    @Transactional
    public ArenaRoomStateDto createRoom(User hostUser, ArenaCreateRoomRequest req) {
        ArenaPresetSessionDto preset = historicalDataService.findPreset(req.getPresetId()).orElse(null);

        String startDate = nonBlank(req.getStartDate(), preset != null ? preset.getStartDate() : "2008-06-02");
        String endDate = nonBlank(req.getEndDate(), preset != null ? preset.getEndDate() : "2009-06-30");
        String tf = historicalDataService.normalizeTimeframe(
                nonBlank(req.getActiveTimeframe(), preset != null ? preset.getRecommendedTimeframe() : "1D")
        );
        List<String> assets = historicalDataService.sanitizeAssets(
                (req.getAssets() != null && !req.getAssets().isEmpty())
                        ? req.getAssets()
                        : (preset != null ? preset.getAssets() : List.of("^GSPC", "IBM", "XOM", "KO")),
                startDate
        );

        String title = nonBlank(req.getTitle(),
                preset != null ? preset.getName() : "Session Historique (" + startDate + " → " + endDate + ")");
        double capital = req.getInitialCapital() != null ? req.getInitialCapital() : 100000.0;
        int maxLev = req.getMaxLeverage() != null ? Math.max(1, Math.min(20, req.getMaxLeverage())) : 5;
        boolean bots = req.getIncludeAiBots() == null || req.getIncludeAiBots();
        boolean futuresOn = req.getFuturesEnabled() == null || req.getFuturesEnabled();

        HistoricalArenaDataService.TimelineGrid grid = historicalDataService.buildRoomTimeline(assets, startDate, endDate, tf);
        int initStep = Math.max(1, Math.min(grid.initialStep, grid.totalSteps - 1));
        long initEpoch = grid.spineEpochs.get(initStep);

        String roomCode = generateUniqueCode();
        List<RoomEventDto> initialEvents = new ArrayList<>();
        initialEvents.add(RoomEventDto.builder()
                .id(UUID.randomUUID().toString().substring(0, 8))
                .step(initStep)
                .historicalDate(historicalDataService.formatEpoch(initEpoch, historicalDataService.isIntraday(tf)))
                .type("GM_SESSION")
                .severity("INFO")
                .title("Salle ouverte par le Meneur de Jeu")
                .detail("Période réelle " + startDate + " → " + endDate + " (" + tf + ") sur " + assets.size() + " actifs.")
                .actor(shortEmailName(hostUser.getEmail()))
                .build());

        ArenaGameRoom room = ArenaGameRoom.builder()
                .roomCode(roomCode)
                .title(title)
                .presetId(preset != null ? preset.getId() : "CUSTOM")
                .sessionIndex(1)
                .hostUserId(hostUser.getId())
                .status(ArenaRoomStatus.LOBBY)
                .startDate(startDate)
                .endDate(endDate)
                .activeTimeframe(tf)
                .currentStep(initStep)
                .totalSteps(grid.totalSteps)
                .currentEpochSec(initEpoch)
                .initialCapital(bd2(capital))
                .maxLeverage(maxLev)
                .playbackSpeed(1)
                .autoPlay(false)
                .futuresEnabled(futuresOn)
                .ordersFrozen(false)
                .includeAiBots(bots)
                .assetsJson(writeJson(assets))
                .eventsLogJson(writeJson(initialEvents))
                .futuresCallsJson("[]")
                .updatedAt(LocalDateTime.now())
                .build();

        room = roomRepository.save(room);
        cacheTimeline(room, grid);

        // Register Host as Meneur de Jeu & participant
        participantRepository.save(buildFreshParticipant(
                room.getId(),
                "USER:" + hostUser.getId(),
                hostUser.getId(),
                shortEmailName(hostUser.getEmail()) + " (GM)",
                false,
                null,
                true,
                capital,
                initStep,
                initEpoch,
                grid
        ));

        if (bots) {
            seedAiBots(room.getId(), capital, initStep, initEpoch, grid);
        }

        return buildAndBroadcastState(room, grid);
    }

    @Transactional
    public ArenaRoomStateDto joinRoom(User user, String roomCode) {
        ArenaGameRoom room = getRoomOrThrow(roomCode);
        String key = "USER:" + user.getId();
        HistoricalArenaDataService.TimelineGrid grid = ensureTimeline(room);

        if (participantRepository.findByRoomIdAndParticipantKey(room.getId(), key).isEmpty()) {
            participantRepository.save(buildFreshParticipant(
                    room.getId(),
                    key,
                    user.getId(),
                    shortEmailName(user.getEmail()),
                    false,
                    null,
                    room.getHostUserId().equals(user.getId()),
                    room.getInitialCapital().doubleValue(),
                    room.getCurrentStep(),
                    room.getCurrentEpochSec(),
                    grid
            ));
            appendRoomEvent(room, "GM_MOMENT", "INFO", "Nouveau participant en salle",
                    shortEmailName(user.getEmail()) + " a rejoint la table de trading.", shortEmailName(user.getEmail()), grid);
            room.setUpdatedAt(LocalDateTime.now());
            roomRepository.save(room);
        }
        return buildAndBroadcastState(room, grid);
    }

    @Transactional
    public void deleteRoom(User actor, String roomCode) {
        ArenaGameRoom room = getRoomOrThrow(roomCode);
        boolean isAdmin = actor.getRole() == Role.ADMIN;
        boolean isHost = room.getHostUserId() != null && room.getHostUserId().equals(actor.getId());
        if (!isAdmin && !isHost) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN,
                    "Seul le Meneur de Jeu créateur ou un Administrateur peut supprimer cette salle."
            );
        }

        String code = room.getRoomCode();
        String prefix = code + ":";
        timelineCache.keySet().removeIf(k -> k.startsWith(prefix));
        participantRepository.deleteByRoomId(room.getId());
        roomRepository.delete(room);
        log.info("[ARENA] Salle {} supprimée par {}", code, actor.getEmail());

        if (messagingTemplate != null) {
            try {
                messagingTemplate.convertAndSend(
                        "/topic/arena-rooms/" + code,
                        Map.of("deleted", true, "roomCode", code)
                );
            } catch (Exception e) {
                log.debug("[ARENA] Notification suppression salle {} ignorée: {}", code, e.getMessage());
            }
        }
    }

    @Transactional(readOnly = true)
    public ArenaRoomStateDto getRoomState(String roomCode) {
        ArenaGameRoom room = getRoomOrThrow(roomCode);
        HistoricalArenaDataService.TimelineGrid grid = ensureTimeline(room);
        return toRoomStateDto(room, grid);
    }

    @Transactional(readOnly = true)
    public ArenaSeriesResponseDto getRoomCandles(String roomCode, String symbol, String timeframe) {
        ArenaGameRoom room = getRoomOrThrow(roomCode);
        HistoricalArenaDataService.TimelineGrid grid = ensureTimeline(room);
        String tf = timeframe == null || timeframe.isBlank()
                ? room.getActiveTimeframe()
                : historicalDataService.normalizeTimeframe(timeframe);

        List<String> roomAssets = readList(room.getAssetsJson(), new TypeReference<>() {});
        String chosenSymbol = (symbol == null || symbol.isBlank()) ? roomAssets.get(0) : symbol;
        double markClose = getPriceAtStep(grid, chosenSymbol, room.getCurrentStep());

        return historicalDataService.getVisibleSeriesForChart(
                chosenSymbol,
                room.getStartDate(),
                room.getEndDate(),
                tf,
                room.getCurrentEpochSec(),
                markClose
        );
    }

    @Transactional
    public ArenaRoomStateDto gmControlMoment(User actor, String roomCode, ArenaGmMomentRequest req) {
        ArenaGameRoom room = getRoomOrThrow(roomCode);
        assertGameMaster(room, actor);
        HistoricalArenaDataService.TimelineGrid grid = ensureTimeline(room);

        String action = req.getAction().trim().toUpperCase(Locale.ROOT);
        String actorName = shortEmailName(actor.getEmail());

        switch (action) {
            case "START" -> {
                if (room.getStatus() == ArenaRoomStatus.SETTLED) {
                    throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Session déjà clôturée. Passez à la session suivante.");
                }
                room.setStatus(ArenaRoomStatus.ACTIVE);
                room.setOrdersFrozen(false);
                if (req.getAutoPlay() != null) {
                    room.setAutoPlay(req.getAutoPlay());
                    if (Boolean.TRUE.equals(req.getAutoPlay())) {
                        autoPlayLikelyActive.set(true);
                    }
                }
                room.setLastTickAt(System.currentTimeMillis());
                appendRoomEvent(room, "GM_MOMENT", "INFO", "Coup d'envoi Meneur de Jeu",
                        "Séance ouverte au trading historique multi-actifs.", actorName, grid);
            }
            case "PAUSE" -> {
                room.setStatus(ArenaRoomStatus.PAUSED);
                room.setAutoPlay(false);
                appendRoomEvent(room, "GM_MOMENT", "WARNING", "Pause tactique décrétée",
                        "Le Meneur de Jeu met l'horloge en pause pour analyse.", actorName, grid);
            }
            case "RESUME" -> {
                room.setStatus(ArenaRoomStatus.ACTIVE);
                room.setOrdersFrozen(false);
                room.setLastTickAt(System.currentTimeMillis());
                appendRoomEvent(room, "GM_MOMENT", "INFO", "Reprise de la séance",
                        "Les échanges et le défilement reprennent.", actorName, grid);
            }
            case "FREEZE_ORDERS" -> {
                room.setOrdersFrozen(true);
                room.setStatus(ArenaRoomStatus.ORDERS_FROZEN);
                room.setAutoPlay(false);
                appendRoomEvent(room, "GM_MOMENT", "CRITICAL", "Suspension du carnet (Circuit Breaker)",
                        "Le Meneur de Jeu gèle temporairement les ordres Spot & Futures.", actorName, grid);
            }
            case "UNFREEZE_ORDERS" -> {
                room.setOrdersFrozen(false);
                room.setStatus(ArenaRoomStatus.ACTIVE);
                appendRoomEvent(room, "GM_MOMENT", "INFO", "Réouverture du carnet",
                        "Les traders peuvent à nouveau passer leurs ordres.", actorName, grid);
            }
            case "STEP" -> {
                int steps = req.getSteps() != null ? Math.max(1, Math.min(30, req.getSteps())) : 1;
                if (room.getStatus() == ArenaRoomStatus.LOBBY) {
                    room.setStatus(ArenaRoomStatus.ACTIVE);
                }
                advanceRoomSteps(room, grid, steps);
            }
            case "TOGGLE_AUTO_PLAY" -> {
                boolean nextAuto = req.getAutoPlay() != null ? req.getAutoPlay() : !Boolean.TRUE.equals(room.getAutoPlay());
                room.setAutoPlay(nextAuto);
                if (nextAuto) {
                    autoPlayLikelyActive.set(true);
                }
                if (nextAuto && room.getStatus() == ArenaRoomStatus.LOBBY) {
                    room.setStatus(ArenaRoomStatus.ACTIVE);
                } else if (nextAuto && room.getStatus() == ArenaRoomStatus.PAUSED) {
                    room.setStatus(ArenaRoomStatus.ACTIVE);
                }
                room.setLastTickAt(System.currentTimeMillis());
                appendRoomEvent(room, "GM_MOMENT", "INFO",
                        nextAuto ? "Lecture automatique activée (" + room.getPlaybackSpeed() + "x)" : "Lecture automatique arrêtée",
                        "Rythme piloté par le Meneur de Jeu.", actorName, grid);
            }
            case "SET_SPEED" -> {
                int speed = req.getPlaybackSpeed() != null ? Math.max(1, Math.min(10, req.getPlaybackSpeed())) : 1;
                room.setPlaybackSpeed(speed);
            }
            case "SET_TIMEFRAME" -> {
                String newTf = historicalDataService.normalizeTimeframe(req.getTimeframe());
                List<String> assets = readList(room.getAssetsJson(), new TypeReference<>() {});
                double ratio = room.getTotalSteps() > 1
                        ? (double) room.getCurrentStep() / (room.getTotalSteps() - 1)
                        : 0.2;
                HistoricalArenaDataService.TimelineGrid newGrid = historicalDataService.buildRoomTimeline(
                        assets, room.getStartDate(), room.getEndDate(), newTf
                );
                int mappedStep = Math.max(1, Math.min(newGrid.totalSteps - 1, (int) Math.round(ratio * (newGrid.totalSteps - 1))));
                room.setActiveTimeframe(newTf);
                room.setCurrentStep(mappedStep);
                room.setTotalSteps(newGrid.totalSteps);
                room.setCurrentEpochSec(newGrid.spineEpochs.get(mappedStep));
                cacheTimeline(room, newGrid);
                grid = newGrid;
                revalueAllParticipants(room, grid);
                appendRoomEvent(room, "GM_MOMENT", "INFO", "Unité de temps changée : " + newTf,
                        "Le Meneur de Jeu bascule l'horloge de la salle sur " + newTf + ".", actorName, grid);
            }
            case "INJECT_EVENT" -> {
                String headline = nonBlank(req.getHeadline(), "Alerte Flash Macro — Volatilité en hausse");
                String sev = nonBlank(req.getSeverity(), "CRITICAL");
                String detail = req.getAssetSymbol() != null && !req.getAssetSymbol().isBlank()
                        ? "Actif ciblé : " + req.getAssetSymbol() + (req.getShockPct() != null ? " (Impact " + req.getShockPct() + "%)" : "")
                        : "Directive globale Meneur de Jeu sur tous les actifs.";
                appendRoomEvent(room, "GM_NEWS", sev, headline, detail, actorName, grid);
            }
            case "TRANSFER_GM" -> {
                if (req.getTransferToUserId() == null) {
                    throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Identifiant du nouveau Meneur de Jeu requis.");
                }
                List<ArenaRoomParticipant> parts = participantRepository.findByRoomIdOrderByEquityDesc(room.getId());
                boolean foundTarget = false;
                for (ArenaRoomParticipant p : parts) {
                    if (p.getUserId() != null && p.getUserId().equals(req.getTransferToUserId()) && !Boolean.TRUE.equals(p.getIsAiBot())) {
                        p.setIsGameMaster(true);
                        foundTarget = true;
                    } else {
                        p.setIsGameMaster(false);
                    }
                }
                if (!foundTarget) {
                    throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Participant introuvable pour le transfert GM.");
                }
                room.setHostUserId(req.getTransferToUserId());
                participantRepository.saveAll(parts);
                appendRoomEvent(room, "GM_MOMENT", "WARNING", "Passation Meneur de Jeu",
                        "Nouveau Meneur de Jeu désigné en séance.", actorName, grid);
            }
            case "SETTLE" -> {
                settleEntireRoom(room, grid, actorName);
            }
            default -> throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Action Meneur de Jeu inconnue : " + action);
        }

        room.setUpdatedAt(LocalDateTime.now());
        roomRepository.save(room);
        return buildAndBroadcastState(room, grid);
    }

    @Transactional
    public ArenaRoomStateDto gmLaunchFuture(User actor, String roomCode, ArenaGmLaunchFutureRequest req) {
        ArenaGameRoom room = getRoomOrThrow(roomCode);
        assertGameMaster(room, actor);
        HistoricalArenaDataService.TimelineGrid grid = ensureTimeline(room);

        String mode = req.getMode().trim().toUpperCase(Locale.ROOT);
        String actorName = shortEmailName(actor.getEmail());

        if ("TOGGLE_FUTURES".equals(mode)) {
            boolean enabled = req.getEnabled() != null ? req.getEnabled() : !Boolean.TRUE.equals(room.getFuturesEnabled());
            room.setFuturesEnabled(enabled);
            appendRoomEvent(room, "GM_FUTURE", enabled ? "FUTURES" : "WARNING",
                    enabled ? "Marché Achats Futurs ouvert" : "Marché Futures suspendu",
                    enabled ? "Les traders peuvent lancer des contrats Futures & achats à terme." : "Nouveaux contrats Futures temporairement désactivés.",
                    actorName, grid);
            room.setUpdatedAt(LocalDateTime.now());
            roomRepository.save(room);
            return buildAndBroadcastState(room, grid);
        }

        if ("SETTLE_MATURED".equals(mode)) {
            List<ArenaRoomParticipant> parts = participantRepository.findByRoomIdOrderByEquityDesc(room.getId());
            int closedCount = 0;
            for (ArenaRoomParticipant p : parts) {
                closedCount += processFuturesForParticipant(p, room.getCurrentStep(), room.getCurrentEpochSec(), grid, true);
            }
            participantRepository.saveAll(parts);
            revalueAllParticipants(room, grid);
            appendRoomEvent(room, "GM_FUTURE", "INFO", "Dénouement Futures déclenché",
                    closedCount + " contrat(s) Futures dénoués par le Meneur de Jeu.", actorName, grid);
            room.setUpdatedAt(LocalDateTime.now());
            roomRepository.save(room);
            return buildAndBroadcastState(room, grid);
        }

        // Launch Futures campaign or collective scheduled/immediate purchase
        List<String> assets = readList(room.getAssetsJson(), new TypeReference<>() {});
        String symbol = nonBlank(req.getSymbol(), assets.get(0));
        if (!assets.contains(symbol)) {
            symbol = assets.get(0);
        }
        String direction = "SHORT".equalsIgnoreCase(req.getDirection()) ? "SHORT" : "LONG";
        int leverage = Math.max(1, Math.min(room.getMaxLeverage(), req.getLeverage() != null ? req.getLeverage() : 3));
        int delaySteps = req.getExecuteDelaySteps() != null ? Math.max(0, Math.min(30, req.getExecuteDelaySteps())) : 0;
        int maturitySteps = req.getMaturitySteps() != null ? Math.max(2, Math.min(60, req.getMaturitySteps())) : 10;
        double allocPct = req.getAllocationPct() != null ? Math.max(2.0, Math.min(40.0, req.getAllocationPct())) : 10.0;
        double refPrice = getPriceAtStep(grid, symbol, room.getCurrentStep());
        int executeStep = room.getCurrentStep() + delaySteps;
        int expiryStep = executeStep + maturitySteps;

        room.setFuturesEnabled(true);
        List<FutureCallDto> calls = readList(room.getFuturesCallsJson(), new TypeReference<>() {});
        FutureCallDto call = FutureCallDto.builder()
                .id("GMF-" + UUID.randomUUID().toString().substring(0, 6).toUpperCase(Locale.ROOT))
                .symbol(symbol)
                .direction(direction)
                .executionMode(mode)
                .leverage(leverage)
                .createdStep(room.getCurrentStep())
                .executeAtStep(executeStep)
                .expiryStep(expiryStep)
                .suggestedAllocationPct(allocPct)
                .referencePrice(refPrice)
                .launchedBy(actorName)
                .note(nonBlank(req.getNote(),
                        delaySteps > 0
                                ? "Achat Futur Programmé T+" + delaySteps + " · Échéance +" + maturitySteps
                                : "Contrat Future " + direction + " " + leverage + "x · Échéance +" + maturitySteps))
                .status("COLLECTIVE_EXECUTE".equals(mode) ? "EXECUTED" : "ACTIVE")
                .build();
        calls.add(0, call);
        if (calls.size() > 25) calls = calls.subList(0, 25);
        room.setFuturesCallsJson(writeJson(calls));

        if ("COLLECTIVE_EXECUTE".equals(mode)) {
            List<ArenaRoomParticipant> parts = participantRepository.findByRoomIdOrderByEquityDesc(room.getId());
            int placed = 0;
            for (ArenaRoomParticipant p : parts) {
                double cash = p.getCashBalance().doubleValue();
                double margin = req.getMarginAmount() != null && req.getMarginAmount() > 0
                        ? Math.min(req.getMarginAmount(), cash * 0.8)
                        : Math.min(cash * (allocPct / 100.0), cash * 0.5);
                if (margin < 250.0) continue;

                String cType = delaySteps > 0
                        ? ("SHORT".equals(direction) ? "SCHEDULED_SELL" : "SCHEDULED_BUY")
                        : ("SHORT".equals(direction) ? "SHORT_FUTURE" : "LONG_FUTURE");
                openParticipantFuture(p, symbol, cType, margin, leverage, room.getCurrentStep(),
                        executeStep, expiryStep, room.getCurrentEpochSec(), refPrice, call.getNote(), true);
                placed++;
            }
            participantRepository.saveAll(parts);
            revalueAllParticipants(room, grid);
            appendRoomEvent(room, "GM_FUTURE", "FUTURES",
                    "Achat Futur collectif lancé : " + direction + " " + symbol + " (" + leverage + "x)",
                    placed + " portefeuille(s) engagé(s) · " + call.getNote(), actorName, grid);
        } else {
            appendRoomEvent(room, "GM_FUTURE", "FUTURES",
                    "Signal Futures ouvert : " + direction + " " + symbol + " (" + leverage + "x)",
                    call.getNote() + " · Rejoignable en 1 clic depuis votre ticket Futures.", actorName, grid);
        }

        room.setUpdatedAt(LocalDateTime.now());
        roomRepository.save(room);
        return buildAndBroadcastState(room, grid);
    }

    @Transactional
    public ArenaRoomStateDto gmPassSession(User actor, String roomCode, ArenaGmPassSessionRequest req) {
        ArenaGameRoom room = getRoomOrThrow(roomCode);
        assertGameMaster(room, actor);
        HistoricalArenaDataService.TimelineGrid currentGrid = ensureTimeline(room);
        String actorName = shortEmailName(actor.getEmail());

        // 1. Settle any remaining open spots/futures on closing era before advancing
        List<ArenaRoomParticipant> parts = participantRepository.findByRoomIdOrderByEquityDesc(room.getId());
        for (ArenaRoomParticipant p : parts) {
            forceCloseAllSpotsAndFutures(p, currentGrid, room.getCurrentStep(), room.getCurrentEpochSec());
        }

        // 2. Resolve Next Predefined or Custom Era
        String fallbackNextId = historicalDataService.findPreset(room.getPresetId())
                .map(ArenaPresetSessionDto::getNextPresetId)
                .orElse("BLACK_MONDAY_1987");
        String targetPresetId = nonBlank(req.getNextPresetId(), fallbackNextId);
        ArenaPresetSessionDto nextPreset = historicalDataService.findPreset(targetPresetId).orElse(null);

        String nextStart = nonBlank(req.getCustomStartDate(), nextPreset != null ? nextPreset.getStartDate() : room.getStartDate());
        String nextEnd = nonBlank(req.getCustomEndDate(), nextPreset != null ? nextPreset.getEndDate() : room.getEndDate());
        String nextTf = historicalDataService.normalizeTimeframe(
                nonBlank(req.getCustomTimeframe(), nextPreset != null ? nextPreset.getRecommendedTimeframe() : room.getActiveTimeframe())
        );
        List<String> nextAssets = historicalDataService.sanitizeAssets(
                (req.getCustomAssets() != null && !req.getCustomAssets().isEmpty())
                        ? req.getCustomAssets()
                        : (nextPreset != null ? nextPreset.getAssets() : readList(room.getAssetsJson(), new TypeReference<>() {})),
                nextStart
        );

        HistoricalArenaDataService.TimelineGrid nextGrid = historicalDataService.buildRoomTimeline(
                nextAssets, nextStart, nextEnd, nextTf
        );
        int initStep = Math.max(1, Math.min(nextGrid.initialStep, nextGrid.totalSteps - 1));
        long initEpoch = nextGrid.spineEpochs.get(initStep);

        room.setSessionIndex(room.getSessionIndex() + 1);
        room.setPresetId(nextPreset != null ? nextPreset.getId() : "CUSTOM");
        room.setTitle(nonBlank(req.getCustomTitle(),
                nextPreset != null ? nextPreset.getName() : "Manche #" + room.getSessionIndex() + " (" + nextStart + ")"));
        room.setStartDate(nextStart);
        room.setEndDate(nextEnd);
        room.setActiveTimeframe(nextTf);
        room.setCurrentStep(initStep);
        room.setTotalSteps(nextGrid.totalSteps);
        room.setCurrentEpochSec(initEpoch);
        room.setAssetsJson(writeJson(nextAssets));
        room.setFuturesCallsJson("[]");
        room.setOrdersFrozen(false);
        room.setAutoPlay(false);
        if (room.getStatus() == ArenaRoomStatus.SETTLED || room.getStatus() == ArenaRoomStatus.ORDERS_FROZEN) {
            room.setStatus(ArenaRoomStatus.ACTIVE);
        }

        boolean carryOver = req.getCarryOverCapital() == null || req.getCarryOverCapital();
        double baseCap = room.getInitialCapital().doubleValue();
        for (ArenaRoomParticipant p : parts) {
            double nextCap = carryOver ? Math.max(baseCap * 0.25, p.getEquity().doubleValue()) : baseCap;
            p.setCashBalance(bd2(nextCap));
            p.setEquity(bd2(nextCap));
            p.setPeakEquity(bd2(nextCap));
            p.setMaxDrawdownPct(BigDecimal.ZERO);
            p.setPositionsJson("{}");
            p.setFuturesJson("[]");
            p.setTradesJson("[]");
            List<EquityPointDto> curve = new ArrayList<>();
            curve.add(EquityPointDto.builder()
                    .step(initStep)
                    .epochSec(initEpoch)
                    .dateLabel(historicalDataService.formatEpoch(initEpoch, historicalDataService.isIntraday(nextTf)))
                    .equity(round2(nextCap))
                    .build());
            p.setEquityCurveJson(writeJson(curve));
        }
        participantRepository.saveAll(parts);

        cacheTimeline(room, nextGrid);
        appendRoomEvent(room, "GM_SESSION", "INFO",
                "Passage à la Session #" + room.getSessionIndex() + " : " + room.getTitle(),
                "Nouvelle ère historique " + nextStart + " → " + nextEnd + " (" + nextAssets.size() + " actifs).",
                actorName, nextGrid);

        room.setUpdatedAt(LocalDateTime.now());
        roomRepository.save(room);
        return buildAndBroadcastState(room, nextGrid);
    }

    @Transactional
    public ArenaRoomStateDto submitSpotOrder(User trader, String roomCode, ArenaSpotOrderRequest req) {
        ArenaGameRoom room = getRoomOrThrow(roomCode);
        ensureTradingAllowed(room);
        HistoricalArenaDataService.TimelineGrid grid = ensureTimeline(room);
        ArenaRoomParticipant participant = findOrCreateHumanParticipant(room, trader, grid);

        List<String> roomAssets = readList(room.getAssetsJson(), new TypeReference<>() {});
        String symbol = req.getSymbol().trim();
        if (!roomAssets.contains(symbol)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Actif absent de cette room : " + symbol);
        }

        double price = getPriceAtStep(grid, symbol, room.getCurrentStep());
        String side = req.getSide().trim().toUpperCase(Locale.ROOT);

        Map<String, SpotPosState> positions = readMap(participant.getPositionsJson());
        SpotPosState pos = positions.getOrDefault(symbol, new SpotPosState(0.0, price));
        double cash = participant.getCashBalance().doubleValue();
        double qty;
        double realized = participant.getRealizedPnl().doubleValue();

        if ("BUY".equals(side)) {
            if (req.getQuantity() != null && req.getQuantity() > 0) {
                qty = req.getQuantity();
            } else if (req.getNotionalUsd() != null && req.getNotionalUsd() > 0) {
                qty = req.getNotionalUsd() / price;
            } else {
                qty = (cash * 0.25) / price;
            }
            double cost = qty * price * (1.0 + FEE_RATE);
            if (cost > cash) {
                qty = (cash * 0.995) / (price * (1.0 + FEE_RATE));
                cost = qty * price * (1.0 + FEE_RATE);
            }
            if (qty <= 0.0001 || cost > cash) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Liquidités insuffisantes pour cet achat Spot.");
            }
            double totalQty = pos.quantity + qty;
            double newAvg = ((pos.quantity * pos.avgEntryPrice) + (qty * price)) / totalQty;
            positions.put(symbol, new SpotPosState(totalQty, newAvg));
            participant.setCashBalance(bd2(cash - cost));
            recordParticipantTrade(participant, symbol, "BUY", qty, price, qty * price, 0.0,
                    room.getCurrentStep(), grid, "Achat Spot " + symbol);
        } else if ("SELL".equals(side) || "CLOSE".equals(side)) {
            if (pos.quantity <= 0.00001) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Aucune position Spot ouverte sur " + symbol);
            }
            if ("CLOSE".equals(side)) {
                qty = pos.quantity;
            } else if (req.getQuantity() != null && req.getQuantity() > 0) {
                qty = Math.min(pos.quantity, req.getQuantity());
            } else if (req.getNotionalUsd() != null && req.getNotionalUsd() > 0) {
                qty = Math.min(pos.quantity, req.getNotionalUsd() / price);
            } else {
                qty = pos.quantity;
            }
            double gross = qty * price;
            double fee = gross * FEE_RATE;
            double pnl = (price - pos.avgEntryPrice) * qty - fee;
            realized += pnl;
            double remQty = pos.quantity - qty;
            if (remQty <= 0.00001) {
                positions.remove(symbol);
            } else {
                positions.put(symbol, new SpotPosState(remQty, pos.avgEntryPrice));
            }
            participant.setCashBalance(bd2(cash + gross - fee));
            participant.setRealizedPnl(bd2(realized));
            recordParticipantTrade(participant, symbol, "SELL", qty, price, gross, pnl,
                    room.getCurrentStep(), grid, "Vente Spot " + symbol);
        } else {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Sens Spot non supporté : " + side);
        }

        participant.setPositionsJson(writeJson(positions));
        participant.setActionsCount(participant.getActionsCount() + 1);
        participantRepository.save(participant);

        revalueAllParticipants(room, grid);
        return buildAndBroadcastState(room, grid);
    }

    @Transactional
    public ArenaRoomStateDto submitFutureOrder(User trader, String roomCode, ArenaFutureOrderRequest req) {
        ArenaGameRoom room = getRoomOrThrow(roomCode);
        ensureTradingAllowed(room);
        if (!Boolean.TRUE.equals(room.getFuturesEnabled())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Le Meneur de Jeu a suspendu les contrats Futures.");
        }
        HistoricalArenaDataService.TimelineGrid grid = ensureTimeline(room);
        ArenaRoomParticipant participant = findOrCreateHumanParticipant(room, trader, grid);

        String side = req.getSide().trim().toUpperCase(Locale.ROOT);
        if ("CLOSE".equals(side) && req.getCloseContractId() != null) {
            closeSpecificFutureContract(participant, req.getCloseContractId(), room.getCurrentStep(), room.getCurrentEpochSec(), grid);
            participantRepository.save(participant);
            revalueAllParticipants(room, grid);
            return buildAndBroadcastState(room, grid);
        }

        List<String> roomAssets = readList(room.getAssetsJson(), new TypeReference<>() {});
        String symbol = nonBlank(req.getSymbol(), roomAssets.get(0));
        if (!roomAssets.contains(symbol)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Actif absent de cette room : " + symbol);
        }

        int lev = Math.max(1, Math.min(room.getMaxLeverage(), req.getLeverage() != null ? req.getLeverage() : 3));
        double cash = participant.getCashBalance().doubleValue();
        double margin = req.getMarginAmount() != null && req.getMarginAmount() > 0 ? req.getMarginAmount() : cash * 0.15;
        if (margin > cash || margin < 100.0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Marge insuffisante (min $100, dispo $" + round2(cash) + ").");
        }

        int delay = 0;
        if ("SCHEDULED_BUY".equals(side) || "SCHEDULED_SELL".equals(side)) {
            delay = req.getScheduledDelaySteps() != null ? Math.max(1, Math.min(30, req.getScheduledDelaySteps())) : 3;
        } else if (req.getScheduledDelaySteps() != null && req.getScheduledDelaySteps() > 0) {
            delay = Math.min(30, req.getScheduledDelaySteps());
            side = side.startsWith("SHORT") ? "SCHEDULED_SELL" : "SCHEDULED_BUY";
        }
        int expiryDur = req.getExpirySteps() != null ? Math.max(2, Math.min(60, req.getExpirySteps())) : 10;
        int execStep = room.getCurrentStep() + delay;
        int expiryStep = execStep + expiryDur;
        double price = getPriceAtStep(grid, symbol, room.getCurrentStep());

        String normalizedType = switch (side) {
            case "SHORT_FUTURE", "SHORT" -> "SHORT_FUTURE";
            case "SCHEDULED_BUY" -> "SCHEDULED_BUY";
            case "SCHEDULED_SELL" -> "SCHEDULED_SELL";
            default -> "LONG_FUTURE";
        };
        String note = req.getDirectiveId() != null
                ? "Souscription Signal GM (" + req.getDirectiveId() + ")"
                : (delay > 0 ? "Achat Futur Programmé T+" + delay : "Contrat Future " + lev + "x");

        openParticipantFuture(participant, symbol, normalizedType, margin, lev,
                room.getCurrentStep(), execStep, expiryStep, room.getCurrentEpochSec(), price, note, false);
        participantRepository.save(participant);
        revalueAllParticipants(room, grid);
        return buildAndBroadcastState(room, grid);
    }

    @Scheduled(fixedDelay = 1400)
    public void autoPlayScheduler() {
        long now = System.currentTimeMillis();
        if (!autoPlayLikelyActive.get()) {
            long lastCheck = lastIdleAutoPlayDbCheckMs.get();
            if ((now - lastCheck) < IDLE_AUTO_PLAY_CHECK_INTERVAL_MS) {
                return; // Zéro requête TiDB quand aucune salle Arena n'est en auto-play
            }
            if (!lastIdleAutoPlayDbCheckMs.compareAndSet(lastCheck, now)) {
                return;
            }
        }

        List<ArenaGameRoom> autoRooms;
        try {
            autoRooms = roomRepository.findByStatusAndAutoPlayTrue(ArenaRoomStatus.ACTIVE);
        } catch (Exception ex) {
            return;
        }
        if (autoRooms.isEmpty()) {
            autoPlayLikelyActive.set(false);
            lastIdleAutoPlayDbCheckMs.set(now);
            return;
        }
        autoPlayLikelyActive.set(true);

        for (ArenaGameRoom room : autoRooms) {
            try {
                long intervalMs = switch (room.getPlaybackSpeed()) {
                    case 2 -> 1800L;
                    case 5, 10 -> 1400L;
                    default -> 2800L;
                };
                if (room.getLastTickAt() != null && (now - room.getLastTickAt()) < intervalMs) {
                    continue;
                }
                int stepDelta = room.getPlaybackSpeed() >= 10 ? 4 : (room.getPlaybackSpeed() >= 5 ? 2 : 1);
                advanceAutoTickTransactional(room.getRoomCode(), stepDelta);
            } catch (Exception ex) {
                log.debug("AutoPlay tick error for room {}: {}", room.getRoomCode(), ex.getMessage());
            }
        }
    }

    @Transactional
    public void advanceAutoTickTransactional(String roomCode, int stepDelta) {
        ArenaGameRoom room = getRoomOrThrow(roomCode);
        if (room.getStatus() != ArenaRoomStatus.ACTIVE || !Boolean.TRUE.equals(room.getAutoPlay())) return;
        HistoricalArenaDataService.TimelineGrid grid = ensureTimeline(room);
        advanceRoomSteps(room, grid, stepDelta);
        room.setLastTickAt(System.currentTimeMillis());
        room.setUpdatedAt(LocalDateTime.now());
        roomRepository.save(room);
        buildAndBroadcastState(room, grid);
    }

    private void advanceRoomSteps(ArenaGameRoom room, HistoricalArenaDataService.TimelineGrid grid, int steps) {
        int nextStep = Math.min(grid.totalSteps - 1, room.getCurrentStep() + steps);
        room.setCurrentStep(nextStep);
        room.setCurrentEpochSec(grid.spineEpochs.get(nextStep));

        List<ArenaRoomParticipant> parts = participantRepository.findByRoomIdOrderByEquityDesc(room.getId());
        for (ArenaRoomParticipant p : parts) {
            processFuturesForParticipant(p, nextStep, room.getCurrentEpochSec(), grid, false);
            if (Boolean.TRUE.equals(p.getIsAiBot())) {
                evaluateAiBotDecision(p, room, grid, nextStep);
            }
        }
        participantRepository.saveAll(parts);
        revalueAllParticipants(room, grid);

        // Mark executed GM future directives when step arrives
        List<FutureCallDto> calls = readList(room.getFuturesCallsJson(), new TypeReference<>() {});
        boolean callChanged = false;
        for (FutureCallDto c : calls) {
            if ("ACTIVE".equals(c.getStatus()) && c.getExpiryStep() != null && nextStep >= c.getExpiryStep()) {
                c.setStatus("EXPIRED");
                callChanged = true;
            }
        }
        if (callChanged) room.setFuturesCallsJson(writeJson(calls));

        if (nextStep >= grid.totalSteps - 1) {
            settleEntireRoom(room, grid, "Horloge Historique");
        }
    }

    private void settleEntireRoom(ArenaGameRoom room, HistoricalArenaDataService.TimelineGrid grid, String actorName) {
        List<ArenaRoomParticipant> parts = participantRepository.findByRoomIdOrderByEquityDesc(room.getId());
        for (ArenaRoomParticipant p : parts) {
            forceCloseAllSpotsAndFutures(p, grid, room.getCurrentStep(), room.getCurrentEpochSec());
        }
        participantRepository.saveAll(parts);
        revalueAllParticipants(room, grid);

        // Save finished human player scores into ArenaRun table for Global Leaderboard integration
        parts = participantRepository.findByRoomIdOrderByEquityDesc(room.getId());
        for (ArenaRoomParticipant p : parts) {
            if (!Boolean.TRUE.equals(p.getIsAiBot()) && p.getUserId() != null) {
                userRepository.findById(p.getUserId()).ifPresent(u -> {
                    double initCap = room.getInitialCapital().doubleValue();
                    double finalEq = p.getEquity().doubleValue();
                    double pnl = finalEq - initCap;
                    double retPct = initCap > 0 ? (pnl / initCap) * 100.0 : 0.0;
                    arenaRunRepository.save(ArenaRun.builder()
                            .user(u)
                            .bossId(nonBlank(room.getPresetId(), "CUSTOM"))
                            .initialEquity(bd2(initCap))
                            .finalEquity(bd2(finalEq))
                            .netPnl(bd2(pnl))
                            .returnPct(bd4(retPct))
                            .maxDrawdownPct(p.getMaxDrawdownPct())
                            .survivalSeconds(room.getCurrentStep() * 5)
                            .survived(finalEq > initCap * 0.70)
                            .rankGrade(computeRankGrade(retPct, p.getMaxDrawdownPct().doubleValue()))
                            .score(p.getScore())
                            .actionsTaken(p.getActionsCount())
                            .hedgesCount(p.getFuturesCount())
                            .build());
                });
            }
        }

        room.setStatus(ArenaRoomStatus.SETTLED);
        room.setAutoPlay(false);
        room.setOrdersFrozen(true);
        appendRoomEvent(room, "SETTLEMENT", "INFO", "Clôture officielle de la Session",
                "Toutes les positions Spot & Futures ont été dénouées au dernier prix historique.", actorName, grid);
    }

    private void revalueAllParticipants(ArenaGameRoom room, HistoricalArenaDataService.TimelineGrid grid) {
        List<ArenaRoomParticipant> parts = participantRepository.findByRoomIdOrderByEquityDesc(room.getId());
        double initCap = room.getInitialCapital().doubleValue();
        int step = room.getCurrentStep();
        long epoch = room.getCurrentEpochSec();
        boolean intraday = historicalDataService.isIntraday(room.getActiveTimeframe());

        for (ArenaRoomParticipant p : parts) {
            Map<String, SpotPosState> spots = readMap(p.getPositionsJson());
            List<FutureContractDto> futures = readList(p.getFuturesJson(), new TypeReference<>() {});

            double spotVal = 0.0;
            for (Map.Entry<String, SpotPosState> e : spots.entrySet()) {
                double mkt = getPriceAtStep(grid, e.getKey(), step);
                spotVal += e.getValue().quantity * mkt;
            }

            double futuresEquity = 0.0;
            for (FutureContractDto fc : futures) {
                double mkt = getPriceAtStep(grid, fc.getSymbol(), step);
                fc.setMarkPrice(mkt);
                if ("OPEN".equals(fc.getStatus())) {
                    double upnl = computeFutureUnrealized(fc, mkt);
                    fc.setUnrealizedPnl(round2(upnl));
                    futuresEquity += Math.max(0.0, fc.getMargin() + upnl);
                } else if ("SCHEDULED".equals(fc.getStatus())) {
                    fc.setUnrealizedPnl(0.0);
                    futuresEquity += fc.getMargin();
                }
            }

            double totalEq = Math.max(0.0, p.getCashBalance().doubleValue() + spotVal + futuresEquity);
            double peak = Math.max(p.getPeakEquity().doubleValue(), totalEq);
            double dd = peak > 0 ? Math.min(0.0, ((totalEq - peak) / peak) * 100.0) : 0.0;
            double worstDd = Math.min(p.getMaxDrawdownPct().doubleValue(), dd);

            double retPct = initCap > 0 ? ((totalEq - initCap) / initCap) * 100.0 : 0.0;
            int score = (int) Math.max(0, Math.round(
                    1000.0 + (retPct * 32.0) + (worstDd * 12.0) + Math.min(250, p.getActionsCount() * 12.0) + (p.getFuturesCount() * 18.0)
            ));

            p.setEquity(bd2(totalEq));
            p.setPeakEquity(bd2(peak));
            p.setMaxDrawdownPct(bd4(worstDd));
            p.setScore(score);
            p.setFuturesJson(writeJson(futures));

            List<EquityPointDto> curve = readList(p.getEquityCurveJson(), new TypeReference<>() {});
            if (curve.isEmpty() || !Objects.equals(curve.get(curve.size() - 1).getStep(), step)) {
                curve.add(EquityPointDto.builder()
                        .step(step)
                        .epochSec(epoch)
                        .dateLabel(historicalDataService.formatEpoch(epoch, intraday))
                        .equity(round2(totalEq))
                        .build());
                if (curve.size() > 300) curve = new ArrayList<>(curve.subList(curve.size() - 300, curve.size()));
            } else {
                curve.get(curve.size() - 1).setEquity(round2(totalEq));
            }
            p.setEquityCurveJson(writeJson(curve));
        }

        participantRepository.saveAll(parts);
    }

    private int processFuturesForParticipant(
            ArenaRoomParticipant p,
            int currentStep,
            long currentEpoch,
            HistoricalArenaDataService.TimelineGrid grid,
            boolean forceSettleAllOpen
    ) {
        List<FutureContractDto> futures = readList(p.getFuturesJson(), new TypeReference<>() {});
        boolean changed = false;
        int settledCount = 0;

        for (FutureContractDto fc : futures) {
            double mkt = getPriceAtStep(grid, fc.getSymbol(), currentStep);
            fc.setMarkPrice(mkt);

            // 1. Activate scheduled Future purchases at executeAtStep
            if ("SCHEDULED".equals(fc.getStatus()) && currentStep >= fc.getExecuteAtStep()) {
                fc.setStatus("OPEN");
                fc.setContractType("SCHEDULED_SELL".equals(fc.getContractType()) ? "SHORT_FUTURE" : "LONG_FUTURE");
                fc.setEntryPrice(mkt);
                changed = true;
                recordParticipantTrade(p, fc.getSymbol(), fc.getContractType(),
                        round4(fc.getNotional() / Math.max(0.0001, mkt)), mkt, fc.getNotional(), 0.0,
                        currentStep, grid, "Exécution Achat Futur Programmé");
            }

            // 2. Check liquidation or expiry on OPEN contracts
            if ("OPEN".equals(fc.getStatus())) {
                double upnl = computeFutureUnrealized(fc, mkt);
                if (upnl <= -0.90 * fc.getMargin()) {
                    double fee = fc.getNotional() * FEE_RATE;
                    double realizedLoss = -fc.getMargin();
                    fc.setStatus("LIQUIDATED");
                    fc.setExitPrice(mkt);
                    fc.setUnrealizedPnl(0.0);
                    fc.setRealizedPnl(round2(realizedLoss));
                    p.setRealizedPnl(bd2(p.getRealizedPnl().doubleValue() + realizedLoss - fee));
                    changed = true;
                    settledCount++;
                    recordParticipantTrade(p, fc.getSymbol(), "LIQUIDATION",
                            round4(fc.getNotional() / Math.max(0.0001, mkt)), mkt, fc.getNotional(), realizedLoss,
                            currentStep, grid, "Liquidation Marge Future");
                } else if (forceSettleAllOpen || (fc.getExpiryStep() != null && currentStep >= fc.getExpiryStep())) {
                    double fee = fc.getNotional() * FEE_RATE;
                    double netPnl = Math.max(-fc.getMargin(), upnl - fee);
                    double payout = Math.max(0.0, fc.getMargin() + netPnl);
                    fc.setStatus("SETTLED");
                    fc.setExitPrice(mkt);
                    fc.setUnrealizedPnl(0.0);
                    fc.setRealizedPnl(round2(netPnl));
                    p.setCashBalance(bd2(p.getCashBalance().doubleValue() + payout));
                    p.setRealizedPnl(bd2(p.getRealizedPnl().doubleValue() + netPnl));
                    changed = true;
                    settledCount++;
                    recordParticipantTrade(p, fc.getSymbol(), "SETTLE_FUTURE",
                            round4(fc.getNotional() / Math.max(0.0001, mkt)), mkt, fc.getNotional(), netPnl,
                            currentStep, grid, "Dénouement contrat Future");
                }
            }
        }

        if (changed) {
            p.setFuturesJson(writeJson(futures));
        }
        return settledCount;
    }

    private void closeSpecificFutureContract(
            ArenaRoomParticipant p, String contractId, int step, long epoch, HistoricalArenaDataService.TimelineGrid grid
    ) {
        List<FutureContractDto> futures = readList(p.getFuturesJson(), new TypeReference<>() {});
        FutureContractDto target = futures.stream()
                .filter(f -> contractId.equals(f.getId()))
                .findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Contrat Future introuvable."));

        if ("OPEN".equals(target.getStatus())) {
            double mkt = getPriceAtStep(grid, target.getSymbol(), step);
            double upnl = computeFutureUnrealized(target, mkt);
            double fee = target.getNotional() * FEE_RATE;
            double netPnl = Math.max(-target.getMargin(), upnl - fee);
            double payout = Math.max(0.0, target.getMargin() + netPnl);
            target.setStatus("SETTLED");
            target.setExitPrice(mkt);
            target.setUnrealizedPnl(0.0);
            target.setRealizedPnl(round2(netPnl));
            p.setCashBalance(bd2(p.getCashBalance().doubleValue() + payout));
            p.setRealizedPnl(bd2(p.getRealizedPnl().doubleValue() + netPnl));
            recordParticipantTrade(p, target.getSymbol(), "CLOSE_FUTURE",
                    round4(target.getNotional() / Math.max(0.0001, mkt)), mkt, target.getNotional(), netPnl,
                    step, grid, "Clôture anticipée Future");
        } else if ("SCHEDULED".equals(target.getStatus())) {
            target.setStatus("CANCELLED");
            p.setCashBalance(bd2(p.getCashBalance().doubleValue() + target.getMargin()));
        } else {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Ce contrat est déjà dénoué.");
        }

        p.setFuturesJson(writeJson(futures));
        p.setActionsCount(p.getActionsCount() + 1);
    }

    private void openParticipantFuture(
            ArenaRoomParticipant p,
            String symbol,
            String contractType,
            double margin,
            int leverage,
            int createdStep,
            int executeAtStep,
            int expiryStep,
            long epochSec,
            double currentPrice,
            String note,
            boolean launchedByGm
    ) {
        List<FutureContractDto> futures = readList(p.getFuturesJson(), new TypeReference<>() {});
        boolean scheduled = executeAtStep > createdStep;

        FutureContractDto fc = FutureContractDto.builder()
                .id("FUT-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase(Locale.ROOT))
                .symbol(symbol)
                .contractType(contractType)
                .status(scheduled ? "SCHEDULED" : "OPEN")
                .margin(round2(margin))
                .leverage(leverage)
                .notional(round2(margin * leverage))
                .entryPrice(scheduled ? 0.0 : currentPrice)
                .markPrice(currentPrice)
                .unrealizedPnl(0.0)
                .realizedPnl(0.0)
                .createdStep(createdStep)
                .executeAtStep(executeAtStep)
                .expiryStep(expiryStep)
                .createdEpochSec(epochSec)
                .note(note)
                .launchedByGm(launchedByGm)
                .build();

        futures.add(0, fc);
        p.setFuturesJson(writeJson(futures));
        p.setCashBalance(bd2(p.getCashBalance().doubleValue() - margin));
        p.setActionsCount(p.getActionsCount() + 1);
        p.setFuturesCount(p.getFuturesCount() + 1);
    }

    private void forceCloseAllSpotsAndFutures(
            ArenaRoomParticipant p, HistoricalArenaDataService.TimelineGrid grid, int step, long epoch
    ) {
        processFuturesForParticipant(p, step, epoch, grid, true);
        Map<String, SpotPosState> spots = readMap(p.getPositionsJson());
        if (!spots.isEmpty()) {
            double cash = p.getCashBalance().doubleValue();
            double realized = p.getRealizedPnl().doubleValue();
            for (Map.Entry<String, SpotPosState> e : spots.entrySet()) {
                double mkt = getPriceAtStep(grid, e.getKey(), step);
                double gross = e.getValue().quantity * mkt;
                double fee = gross * FEE_RATE;
                double pnl = (mkt - e.getValue().avgEntryPrice) * e.getValue().quantity - fee;
                cash += gross - fee;
                realized += pnl;
            }
            p.setCashBalance(bd2(cash));
            p.setRealizedPnl(bd2(realized));
            p.setPositionsJson("{}");
        }
    }

    private void evaluateAiBotDecision(
            ArenaRoomParticipant bot, ArenaGameRoom room, HistoricalArenaDataService.TimelineGrid grid, int step
    ) {
        if (step % 4 != 0 || Boolean.TRUE.equals(room.getOrdersFrozen())) return;
        List<String> assets = readList(room.getAssetsJson(), new TypeReference<>() {});
        if (assets.isEmpty()) return;

        String sym = assets.get((step / 4 + Math.abs(bot.getDisplayName().hashCode())) % assets.size());
        double nowP = getPriceAtStep(grid, sym, step);
        double prevP = getPriceAtStep(grid, sym, Math.max(0, step - 4));
        double mom = prevP > 0 ? (nowP - prevP) / prevP : 0.0;
        double cash = bot.getCashBalance().doubleValue();

        String style = bot.getBotStyle() != null ? bot.getBotStyle() : "TREND_FOLLOWER";
        if ("TREND_FOLLOWER".equals(style) && cash > 1500.0 && Math.abs(mom) > 0.012 && Boolean.TRUE.equals(room.getFuturesEnabled())) {
            String fType = mom > 0 ? "LONG_FUTURE" : "SHORT_FUTURE";
            openParticipantFuture(bot, sym, fType, cash * 0.14, Math.min(3, room.getMaxLeverage()),
                    step, step, step + 8, room.getCurrentEpochSec(), nowP, "Bot Momentum " + sym, false);
        } else if ("CONTRARIAN".equals(style) && cash > 1500.0 && mom < -0.02) {
            double alloc = cash * 0.18;
            double qty = alloc / nowP;
            Map<String, SpotPosState> spots = readMap(bot.getPositionsJson());
            SpotPosState cur = spots.getOrDefault(sym, new SpotPosState(0.0, nowP));
            double newQty = cur.quantity + qty;
            spots.put(sym, new SpotPosState(newQty, ((cur.quantity * cur.avgEntryPrice) + alloc) / newQty));
            bot.setPositionsJson(writeJson(spots));
            bot.setCashBalance(bd2(cash - alloc * (1 + FEE_RATE)));
            bot.setActionsCount(bot.getActionsCount() + 1);
        }
    }

    private void seedAiBots(Long roomId, double capital, int initStep, long initEpoch, HistoricalArenaDataService.TimelineGrid grid) {
        participantRepository.save(buildFreshParticipant(
                roomId, "BOT:ALPHA_TREND", null, "AlphaTrend AI", true, "TREND_FOLLOWER",
                false, capital, initStep, initEpoch, grid
        ));
        participantRepository.save(buildFreshParticipant(
                roomId, "BOT:CONTRARIAN_VALUE", null, "DeepValue AI", true, "CONTRARIAN",
                false, capital, initStep, initEpoch, grid
        ));
    }

    private ArenaRoomParticipant buildFreshParticipant(
            Long roomId, String key, Long userId, String displayName,
            boolean isBot, String botStyle, boolean isGm, double capital,
            int step, long epoch, HistoricalArenaDataService.TimelineGrid grid
    ) {
        List<EquityPointDto> curve = List.of(EquityPointDto.builder()
                .step(step)
                .epochSec(epoch)
                .dateLabel(historicalDataService.formatEpoch(epoch, historicalDataService.isIntraday(grid.timeframe)))
                .equity(round2(capital))
                .build());
        return ArenaRoomParticipant.builder()
                .roomId(roomId)
                .participantKey(key)
                .userId(userId)
                .displayName(displayName)
                .isAiBot(isBot)
                .botStyle(botStyle)
                .isGameMaster(isGm)
                .cashBalance(bd2(capital))
                .equity(bd2(capital))
                .peakEquity(bd2(capital))
                .realizedPnl(BigDecimal.ZERO)
                .maxDrawdownPct(BigDecimal.ZERO)
                .actionsCount(0)
                .futuresCount(0)
                .score(1000)
                .positionsJson("{}")
                .futuresJson("[]")
                .tradesJson("[]")
                .equityCurveJson(writeJson(curve))
                .build();
    }

    private ArenaRoomStateDto buildAndBroadcastState(ArenaGameRoom room, HistoricalArenaDataService.TimelineGrid grid) {
        ArenaRoomStateDto state = toRoomStateDto(room, grid);
        try {
            messagingTemplate.convertAndSend("/topic/arena-rooms/" + room.getRoomCode(), state);
        } catch (Exception ex) {
            log.debug("STOMP broadcast skipped for room {}: {}", room.getRoomCode(), ex.getMessage());
        }
        return state;
    }

    private ArenaRoomStateDto toRoomStateDto(ArenaGameRoom room, HistoricalArenaDataService.TimelineGrid grid) {
        List<String> assetSymbols = readList(room.getAssetsJson(), new TypeReference<>() {});
        List<ArenaAssetMetaDto> assetMetas = assetSymbols.stream()
                .map(s -> historicalDataService.findAssetMeta(s)
                        .orElse(ArenaAssetMetaDto.builder().symbol(s).name(s).category("ACTION").color("#38bdf8").build()))
                .toList();

        int step = Math.max(0, Math.min(grid.totalSteps - 1, room.getCurrentStep()));
        int prevStep = Math.max(0, step - 1);

        Map<String, ArenaAssetQuoteDto> quotes = new LinkedHashMap<>();
        Set<String> srcTypes = new LinkedHashSet<>();
        for (ArenaAssetMetaDto meta : assetMetas) {
            List<HistoricalArenaDataService.RawBar> bars = grid.barsBySymbol.get(meta.getSymbol());
            double price = (bars != null && step < bars.size()) ? bars.get(step).close : getPriceAtStep(grid, meta.getSymbol(), step);
            double prevP = (bars != null && prevStep < bars.size()) ? bars.get(prevStep).close : price;
            double high = (bars != null && step < bars.size()) ? bars.get(step).high : price;
            double low = (bars != null && step < bars.size()) ? bars.get(step).low : price;
            double chgPct = prevP > 0 ? ((price - prevP) / prevP) * 100.0 : 0.0;
            String srcType = grid.sourcesBySymbol.getOrDefault(meta.getSymbol(), "YAHOO_REAL");
            srcTypes.add(srcType);

            quotes.put(meta.getSymbol(), ArenaAssetQuoteDto.builder()
                    .symbol(meta.getSymbol())
                    .name(meta.getName())
                    .category(meta.getCategory())
                    .color(meta.getColor())
                    .price(price)
                    .prevPrice(prevP)
                    .changePct(round2(chgPct))
                    .dayHigh(high)
                    .dayLow(low)
                    .sourceType(srcType)
                    .build());
        }

        List<ArenaRoomParticipant> rawParts = participantRepository.findByRoomIdOrderByEquityDesc(room.getId());
        double initCap = room.getInitialCapital().doubleValue();
        List<ParticipantDto> participants = rawParts.stream()
                .sorted(Comparator.comparing(ArenaRoomParticipant::getEquity).reversed())
                .map(p -> {
                    Map<String, SpotPosState> spotMap = readMap(p.getPositionsJson());
                    List<SpotPositionDto> spotDtos = spotMap.entrySet().stream()
                            .filter(e -> e.getValue().quantity > 0.00001)
                            .map(e -> {
                                double mkt = getPriceAtStep(grid, e.getKey(), step);
                                double val = e.getValue().quantity * mkt;
                                double upnl = (mkt - e.getValue().avgEntryPrice) * e.getValue().quantity;
                                double rPct = e.getValue().avgEntryPrice > 0
                                        ? ((mkt - e.getValue().avgEntryPrice) / e.getValue().avgEntryPrice) * 100.0 : 0.0;
                                return SpotPositionDto.builder()
                                        .symbol(e.getKey())
                                        .quantity(round4(e.getValue().quantity))
                                        .avgEntryPrice(round2(e.getValue().avgEntryPrice))
                                        .marketPrice(round2(mkt))
                                        .marketValue(round2(val))
                                        .unrealizedPnl(round2(upnl))
                                        .returnPct(round2(rPct))
                                        .build();
                            })
                            .toList();
                    List<FutureContractDto> futureDtos = readList(p.getFuturesJson(), new TypeReference<>() {});
                    double openUpnl = futureDtos.stream()
                            .filter(f -> "OPEN".equals(f.getStatus()))
                            .mapToDouble(f -> f.getUnrealizedPnl() != null ? f.getUnrealizedPnl() : 0.0)
                            .sum()
                            + spotDtos.stream().mapToDouble(SpotPositionDto::getUnrealizedPnl).sum();

                    double eq = p.getEquity().doubleValue();
                    double retPct = initCap > 0 ? ((eq - initCap) / initCap) * 100.0 : 0.0;

                    return ParticipantDto.builder()
                            .participantKey(p.getParticipantKey())
                            .userId(p.getUserId())
                            .displayName(p.getDisplayName())
                            .isAiBot(p.getIsAiBot())
                            .botStyle(p.getBotStyle())
                            .isGameMaster(p.getIsGameMaster())
                            .cashBalance(round2(p.getCashBalance().doubleValue()))
                            .equity(round2(eq))
                            .returnPct(round2(retPct))
                            .realizedPnl(round2(p.getRealizedPnl().doubleValue()))
                            .unrealizedPnl(round2(openUpnl))
                            .maxDrawdownPct(round2(p.getMaxDrawdownPct().doubleValue()))
                            .actionsCount(p.getActionsCount())
                            .futuresCount(p.getFuturesCount())
                            .score(p.getScore())
                            .rankGrade(computeRankGrade(retPct, p.getMaxDrawdownPct().doubleValue()))
                            .positions(spotDtos)
                            .futures(futureDtos)
                            .trades(readList(p.getTradesJson(), new TypeReference<>() {}))
                            .equityCurve(readList(p.getEquityCurveJson(), new TypeReference<>() {}))
                            .build();
                })
                .toList();

        String hostName = userRepository.findById(room.getHostUserId())
                .map(u -> shortEmailName(u.getEmail()))
                .orElse("Meneur de Jeu");

        String nextPresetId = historicalDataService.findPreset(room.getPresetId())
                .map(ArenaPresetSessionDto::getNextPresetId)
                .orElse("BLACK_MONDAY_1987");

        return ArenaRoomStateDto.builder()
                .id(room.getId())
                .roomCode(room.getRoomCode())
                .title(room.getTitle())
                .presetId(room.getPresetId())
                .nextPresetId(nextPresetId)
                .sessionIndex(room.getSessionIndex())
                .hostUserId(room.getHostUserId())
                .hostName(hostName)
                .status(room.getStatus().name())
                .startDate(room.getStartDate())
                .endDate(room.getEndDate())
                .activeTimeframe(room.getActiveTimeframe())
                .currentStep(step)
                .totalSteps(grid.totalSteps)
                .currentEpochSec(room.getCurrentEpochSec())
                .currentDateLabel(historicalDataService.formatEpoch(room.getCurrentEpochSec(),
                        historicalDataService.isIntraday(room.getActiveTimeframe())))
                .initialCapital(round2(initCap))
                .maxLeverage(room.getMaxLeverage())
                .playbackSpeed(room.getPlaybackSpeed())
                .autoPlay(room.getAutoPlay())
                .futuresEnabled(room.getFuturesEnabled())
                .ordersFrozen(room.getOrdersFrozen())
                .includeAiBots(room.getIncludeAiBots())
                .dataSourceSummary(String.join(" + ", srcTypes))
                .assets(assetMetas)
                .assetQuotes(quotes)
                .participants(participants)
                .futuresCalls(readList(room.getFuturesCallsJson(), new TypeReference<>() {}))
                .eventsLog(readList(room.getEventsLogJson(), new TypeReference<>() {}))
                .createdAt(room.getCreatedAt())
                .build();
    }

    private HistoricalArenaDataService.TimelineGrid ensureTimeline(ArenaGameRoom room) {
        String key = room.getRoomCode() + ":" + room.getSessionIndex() + ":" + room.getActiveTimeframe();
        return timelineCache.computeIfAbsent(key, k -> {
            List<String> assets = readList(room.getAssetsJson(), new TypeReference<>() {});
            return historicalDataService.buildRoomTimeline(assets, room.getStartDate(), room.getEndDate(), room.getActiveTimeframe());
        });
    }

    private void cacheTimeline(ArenaGameRoom room, HistoricalArenaDataService.TimelineGrid grid) {
        String key = room.getRoomCode() + ":" + room.getSessionIndex() + ":" + room.getActiveTimeframe();
        timelineCache.put(key, grid);
    }

    private ArenaGameRoom getRoomOrThrow(String roomCode) {
        return roomRepository.findByRoomCodeIgnoreCase(roomCode.trim())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Room Arena introuvable : " + roomCode));
    }

    private void assertGameMaster(ArenaGameRoom room, User user) {
        if (!room.getHostUserId().equals(user.getId())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN,
                    "Action réservée au Meneur de Jeu (Game Master) de cette session.");
        }
    }

    private void ensureTradingAllowed(ArenaGameRoom room) {
        if (room.getStatus() == ArenaRoomStatus.SETTLED) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Session terminée.");
        }
        if (Boolean.TRUE.equals(room.getOrdersFrozen()) || room.getStatus() == ArenaRoomStatus.ORDERS_FROZEN) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Le carnet d'ordres est gelé par le Meneur de Jeu.");
        }
    }

    private ArenaRoomParticipant findOrCreateHumanParticipant(
            ArenaGameRoom room, User user, HistoricalArenaDataService.TimelineGrid grid
    ) {
        String key = "USER:" + user.getId();
        return participantRepository.findByRoomIdAndParticipantKey(room.getId(), key)
                .orElseGet(() -> participantRepository.save(buildFreshParticipant(
                        room.getId(), key, user.getId(), shortEmailName(user.getEmail()),
                        false, null, room.getHostUserId().equals(user.getId()),
                        room.getInitialCapital().doubleValue(), room.getCurrentStep(), room.getCurrentEpochSec(), grid
                )));
    }

    private double getPriceAtStep(HistoricalArenaDataService.TimelineGrid grid, String symbol, int step) {
        List<HistoricalArenaDataService.RawBar> bars = grid.barsBySymbol.get(symbol);
        if (bars == null || bars.isEmpty()) return 100.0;
        int idx = Math.max(0, Math.min(bars.size() - 1, step));
        return bars.get(idx).close;
    }

    private double computeFutureUnrealized(FutureContractDto fc, double mkt) {
        if (fc.getEntryPrice() == null || fc.getEntryPrice() <= 0) return 0.0;
        double dir = "SHORT_FUTURE".equals(fc.getContractType()) ? -1.0 : 1.0;
        return dir * ((mkt - fc.getEntryPrice()) / fc.getEntryPrice()) * fc.getNotional();
    }

    private void appendRoomEvent(
            ArenaGameRoom room, String type, String severity, String title, String detail, String actor,
            HistoricalArenaDataService.TimelineGrid grid
    ) {
        List<RoomEventDto> logList = readList(room.getEventsLogJson(), new TypeReference<>() {});
        logList.add(0, RoomEventDto.builder()
                .id(UUID.randomUUID().toString().substring(0, 8))
                .step(room.getCurrentStep())
                .historicalDate(historicalDataService.formatEpoch(room.getCurrentEpochSec(),
                        historicalDataService.isIntraday(grid.timeframe)))
                .type(type)
                .severity(severity)
                .title(title)
                .detail(detail)
                .actor(actor)
                .build());
        if (logList.size() > 40) logList = logList.subList(0, 40);
        room.setEventsLogJson(writeJson(logList));
    }

    private void recordParticipantTrade(
            ArenaRoomParticipant p, String symbol, String side, double qty, double price, double notional,
            double realizedPnl, int step, HistoricalArenaDataService.TimelineGrid grid, String note
    ) {
        List<TradeRecordDto> trades = readList(p.getTradesJson(), new TypeReference<>() {});
        long epoch = grid.spineEpochs.get(Math.max(0, Math.min(grid.spineEpochs.size() - 1, step)));
        trades.add(0, TradeRecordDto.builder()
                .id("TRD-" + UUID.randomUUID().toString().substring(0, 6).toUpperCase(Locale.ROOT))
                .symbol(symbol)
                .side(side)
                .quantity(round4(qty))
                .price(round2(price))
                .notional(round2(notional))
                .realizedPnl(round2(realizedPnl))
                .step(step)
                .historicalDate(historicalDataService.formatEpoch(epoch, historicalDataService.isIntraday(grid.timeframe)))
                .note(note)
                .build());
        if (trades.size() > 60) trades = trades.subList(0, 60);
        p.setTradesJson(writeJson(trades));
    }

    private String computeRankGrade(double retPct, double ddPct) {
        if (retPct >= 25 && ddPct >= -12) return "SSS";
        if (retPct >= 12) return "S";
        if (retPct >= 4) return "A";
        if (retPct >= 0) return "B";
        if (retPct >= -15) return "C";
        return "F";
    }

    private String generateUniqueCode() {
        for (int attempt = 0; attempt < 15; attempt++) {
            StringBuilder sb = new StringBuilder("ARENA-");
            for (int i = 0; i < 4; i++) {
                sb.append(CODE_CHARS.charAt(RANDOM.nextInt(CODE_CHARS.length())));
            }
            String candidate = sb.toString();
            if (roomRepository.findByRoomCodeIgnoreCase(candidate).isEmpty()) {
                return candidate;
            }
        }
        return "ARENA-" + UUID.randomUUID().toString().substring(0, 4).toUpperCase(Locale.ROOT);
    }

    private String shortEmailName(String email) {
        if (email == null || !email.contains("@")) return email != null ? email : "Trader";
        return email.substring(0, email.indexOf('@'));
    }

    private String nonBlank(String val, String fallback) {
        return (val != null && !val.isBlank()) ? val.trim() : fallback;
    }

    private <T> List<T> readList(String json, TypeReference<List<T>> ref) {
        if (json == null || json.isBlank()) return new ArrayList<>();
        try {
            return new ArrayList<>(objectMapper.readValue(json, ref));
        } catch (Exception e) {
            return new ArrayList<>();
        }
    }

    private Map<String, SpotPosState> readMap(String json) {
        if (json == null || json.isBlank()) return new LinkedHashMap<>();
        try {
            return new LinkedHashMap<>(objectMapper.readValue(json, new TypeReference<>() {}));
        } catch (Exception e) {
            return new LinkedHashMap<>();
        }
    }

    private String writeJson(Object obj) {
        try {
            return objectMapper.writeValueAsString(obj);
        } catch (Exception e) {
            return "[]";
        }
    }

    private BigDecimal bd2(double v) {
        return BigDecimal.valueOf(Double.isFinite(v) ? v : 0.0).setScale(2, RoundingMode.HALF_UP);
    }

    private BigDecimal bd4(double v) {
        return BigDecimal.valueOf(Double.isFinite(v) ? v : 0.0).setScale(4, RoundingMode.HALF_UP);
    }

    private double round2(double v) {
        return Math.round(v * 100.0) / 100.0;
    }

    private double round4(double v) {
        return Math.round(v * 10000.0) / 10000.0;
    }

    @lombok.Data
    @lombok.NoArgsConstructor
    @lombok.AllArgsConstructor
    public static class SpotPosState {
        private double quantity;
        private double avgEntryPrice;
    }
}
