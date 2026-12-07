package com.marketsimulator.service.arena;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.marketsimulator.domain.*;
import com.marketsimulator.dto.arena.*;
import com.marketsimulator.repository.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class ArenaGameRoomServiceTest {

    @Mock
    private ArenaGameRoomRepository roomRepository;
    @Mock
    private ArenaRoomParticipantRepository participantRepository;
    @Mock
    private ArenaRunRepository arenaRunRepository;
    @Mock
    private UserRepository userRepository;
    @Mock
    private ArenaHistoricalCandleRepository candleRepository;
    @Mock
    private SimpMessagingTemplate messagingTemplate;

    private HistoricalArenaDataService historicalDataService;
    private ArenaGameRoomService roomService;

    private User gmUser;
    private User playerUser;
    private final Map<String, ArenaGameRoom> roomStore = new HashMap<>();
    private final List<ArenaRoomParticipant> participantStore = new ArrayList<>();

    @BeforeEach
    void setUp() {
        ObjectMapper mapper = new ObjectMapper();
        historicalDataService = new HistoricalArenaDataService(candleRepository, mapper, false);
        roomService = new ArenaGameRoomService(
                roomRepository,
                participantRepository,
                arenaRunRepository,
                userRepository,
                historicalDataService,
                mapper,
                messagingTemplate
        );

        gmUser = User.builder().id(10L).email("gm@arena.com").role(Role.USER).passwordHash("x").build();
        playerUser = User.builder().id(20L).email("trader@arena.com").role(Role.USER).passwordHash("x").build();

        lenient().when(roomRepository.save(any(ArenaGameRoom.class))).thenAnswer(inv -> {
            ArenaGameRoom r = inv.getArgument(0);
            if (r.getId() == null) r.setId(1L);
            roomStore.put(r.getRoomCode().toUpperCase(), r);
            return r;
        });
        lenient().when(roomRepository.findByRoomCodeIgnoreCase(anyString())).thenAnswer(inv ->
                Optional.ofNullable(roomStore.get(((String) inv.getArgument(0)).toUpperCase()))
        );
        lenient().when(participantRepository.save(any(ArenaRoomParticipant.class))).thenAnswer(inv -> {
            ArenaRoomParticipant p = inv.getArgument(0);
            if (p.getId() == null) {
                p.setId((long) (participantStore.size() + 1));
                participantStore.add(p);
            }
            return p;
        });
        lenient().when(participantRepository.saveAll(anyList())).thenAnswer(inv -> inv.getArgument(0));
        lenient().when(participantRepository.findByRoomIdOrderByEquityDesc(anyLong())).thenAnswer(inv -> {
            Long rid = inv.getArgument(0);
            return participantStore.stream().filter(p -> rid.equals(p.getRoomId())).toList();
        });
        lenient().when(participantRepository.findByRoomIdAndParticipantKey(anyLong(), anyString())).thenAnswer(inv -> {
            Long rid = inv.getArgument(0);
            String key = inv.getArgument(1);
            return participantStore.stream()
                    .filter(p -> rid.equals(p.getRoomId()) && key.equals(p.getParticipantKey()))
                    .findFirst();
        });
        lenient().when(userRepository.findById(10L)).thenReturn(Optional.of(gmUser));
        lenient().when(userRepository.findById(20L)).thenReturn(Optional.of(playerUser));
    }

    @Test
    void gmCreateLaunchFuturesFreezeAdvanceAndPassSessionWorkflow() {
        // 1. Create predefined 1973 room as GM
        ArenaRoomStateDto created = roomService.createRoom(gmUser, ArenaCreateRoomRequest.builder()
                .presetId("STAGFLATION_1973")
                .initialCapital(100000.0)
                .maxLeverage(5)
                .includeAiBots(true)
                .build());

        assertNotNull(created.getRoomCode());
        assertEquals("STAGFLATION_1973", created.getPresetId());
        assertEquals("LOBBY", created.getStatus());
        assertEquals(3, created.getParticipants().size()); // GM + 2 AI bots
        String code = created.getRoomCode();

        // 2. Trader joins room
        ArenaRoomStateDto joined = roomService.joinRoom(playerUser, code);
        assertEquals(4, joined.getParticipants().size());

        // 3. Non-GM cannot execute GM actions
        assertThrows(ResponseStatusException.class, () ->
                roomService.gmControlMoment(playerUser, code, ArenaGmMomentRequest.builder().action("START").build()));
        assertThrows(ResponseStatusException.class, () ->
                roomService.gmLaunchFuture(playerUser, code, ArenaGmLaunchFutureRequest.builder().mode("OPEN_CALL").build()));

        // 4. GM Starts moment -> Trader buys Spot -> verify Equity invariance (~fees)
        ArenaRoomStateDto started = roomService.gmControlMoment(gmUser, code, ArenaGmMomentRequest.builder().action("START").build());
        assertEquals("ACTIVE", started.getStatus());

        ArenaRoomStateDto afterSpot = roomService.submitSpotOrder(playerUser, code, ArenaSpotOrderRequest.builder()
                .symbol("IBM")
                .side("BUY")
                .notionalUsd(20000.0)
                .build());
        ArenaRoomStateDto.ParticipantDto traderState = afterSpot.getParticipants().stream()
                .filter(p -> Long.valueOf(20L).equals(p.getUserId()))
                .findFirst().orElseThrow();
        assertTrue(traderState.getCashBalance() < 80005.0);
        assertEquals(1, traderState.getPositions().size());

        // 5. GM freezes orders -> trader blocked
        roomService.gmControlMoment(gmUser, code, ArenaGmMomentRequest.builder().action("FREEZE_ORDERS").build());
        assertThrows(ResponseStatusException.class, () ->
                roomService.submitSpotOrder(playerUser, code, ArenaSpotOrderRequest.builder()
                        .symbol("XOM").side("BUY").notionalUsd(5000.0).build()));

        // 6. GM unfreezes & launches collective Scheduled Future Purchase at T+2 maturing in +3 steps
        roomService.gmControlMoment(gmUser, code, ArenaGmMomentRequest.builder().action("UNFREEZE_ORDERS").build());
        ArenaRoomStateDto futureLaunched = roomService.gmLaunchFuture(gmUser, code, ArenaGmLaunchFutureRequest.builder()
                .mode("COLLECTIVE_EXECUTE")
                .symbol("XOM")
                .direction("LONG")
                .leverage(3)
                .executeDelaySteps(2)
                .maturitySteps(3)
                .allocationPct(10.0)
                .note("Achat Futur Pétrole 1973")
                .build());

        ArenaRoomStateDto.ParticipantDto afterFutureLaunch = futureLaunched.getParticipants().stream()
                .filter(p -> Long.valueOf(20L).equals(p.getUserId()))
                .findFirst().orElseThrow();
        assertEquals("SCHEDULED", afterFutureLaunch.getFutures().get(0).getStatus());

        // Advance +2 steps -> Scheduled Future activates into OPEN
        ArenaRoomStateDto atTPlus2 = roomService.gmControlMoment(gmUser, code,
                ArenaGmMomentRequest.builder().action("STEP").steps(2).build());
        ArenaRoomStateDto.ParticipantDto traderAtT2 = atTPlus2.getParticipants().stream()
                .filter(p -> Long.valueOf(20L).equals(p.getUserId()))
                .findFirst().orElseThrow();
        assertEquals("OPEN", traderAtT2.getFutures().get(0).getStatus());

        // Advance +4 steps -> Future expires & settles automatically
        ArenaRoomStateDto settledFutures = roomService.gmControlMoment(gmUser, code,
                ArenaGmMomentRequest.builder().action("STEP").steps(4).build());
        ArenaRoomStateDto.ParticipantDto traderSettled = settledFutures.getParticipants().stream()
                .filter(p -> Long.valueOf(20L).equals(p.getUserId()))
                .findFirst().orElseThrow();
        assertTrue(List.of("SETTLED", "LIQUIDATED").contains(traderSettled.getFutures().get(0).getStatus()));

        // 7. GM passes to next predefined historical session (1973 -> Black Monday 1987)
        ArenaRoomStateDto passed = roomService.gmPassSession(gmUser, code, ArenaGmPassSessionRequest.builder()
                .carryOverCapital(true)
                .build());
        assertEquals("BLACK_MONDAY_1987", passed.getPresetId());
        assertEquals(2, passed.getSessionIndex());
        assertEquals("1987-07-01", passed.getStartDate());
    }

    @Test
    void gmAndAdminCanDeleteRoomWhileOtherTraderIsForbidden() {
        User adminUser = User.builder().id(99L).email("admin@marketsim.com").role(Role.ADMIN).passwordHash("x").build();
        ArenaRoomStateDto created = roomService.createRoom(gmUser, ArenaCreateRoomRequest.builder()
                .presetId("STAGFLATION_1973")
                .initialCapital(100000.0)
                .build());
        String code = created.getRoomCode();

        // Another normal trader cannot delete the room
        assertThrows(ResponseStatusException.class, () -> roomService.deleteRoom(playerUser, code));

        // Room host GM can delete the room
        roomService.deleteRoom(gmUser, code);
        verify(participantRepository).deleteByRoomId(created.getId());
        verify(roomRepository).delete(any(ArenaGameRoom.class));

        // Admin can delete any user's room too
        ArenaRoomStateDto created2 = roomService.createRoom(gmUser, ArenaCreateRoomRequest.builder()
                .presetId("BLACK_MONDAY_1987")
                .initialCapital(100000.0)
                .build());
        roomService.deleteRoom(adminUser, created2.getRoomCode());
        verify(roomRepository, times(2)).delete(any(ArenaGameRoom.class));
    }
}
