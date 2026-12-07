package com.marketsimulator.service.challenge;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.marketsimulator.domain.CustomChallenge;
import com.marketsimulator.domain.Role;
import com.marketsimulator.domain.User;
import com.marketsimulator.dto.challenge.ChallengePhaseDto;
import com.marketsimulator.dto.challenge.CreateCustomChallengeRequest;
import com.marketsimulator.dto.challenge.CustomChallengeDto;
import com.marketsimulator.dto.duel.DuelPricePointDto;
import com.marketsimulator.repository.CustomChallengeRepository;
import com.marketsimulator.repository.CustomChallengeRunRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.lang.reflect.Proxy;
import java.math.BigDecimal;
import java.util.*;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;

import static org.junit.jupiter.api.Assertions.*;

class CustomChallengeServiceTest {

    private Map<Long, CustomChallenge> challengesById;
    private AtomicBoolean deletedChildRuns;
    private AtomicLong seq;
    private CustomChallengeService service;
    private User admin;

    @BeforeEach
    void setUp() {
        challengesById = new LinkedHashMap<>();
        deletedChildRuns = new AtomicBoolean(false);
        seq = new AtomicLong(10);

        admin = User.builder().id(1L).email("admin@marketsim.com").pseudo("admin").role(Role.ADMIN).build();

        CustomChallengeRepository challengeRepo = createProxy(CustomChallengeRepository.class, (method, args) -> switch (method) {
            case "save" -> {
                CustomChallenge c = (CustomChallenge) args[0];
                if (c.getId() == null) c.setId(seq.incrementAndGet());
                challengesById.put(c.getId(), c);
                yield c;
            }
            case "findById" -> Optional.ofNullable(challengesById.get(args[0]));
            case "findByStatusOrderByCreatedAtDesc" -> challengesById.values().stream()
                    .filter(c -> Objects.equals(args[0], c.getStatus()))
                    .toList();
            case "delete" -> {
                CustomChallenge c = (CustomChallenge) args[0];
                challengesById.remove(c.getId());
                yield null;
            }
            default -> throw new UnsupportedOperationException("CustomChallengeRepository." + method);
        });

        CustomChallengeRunRepository runRepo = createProxy(CustomChallengeRunRepository.class, (method, args) -> switch (method) {
            case "deleteByChallengeId" -> {
                deletedChildRuns.set(true);
                yield null;
            }
            default -> throw new UnsupportedOperationException("CustomChallengeRunRepository." + method);
        });

        service = new CustomChallengeService(challengeRepo, runRepo, new ObjectMapper());
    }

    @Test
    void activeListIsEmptyWithoutPhantomChallengeAndDeleteRemovesChallengeAndRuns() {
        assertTrue(service.getActiveChallenges().isEmpty(), "No phantom unpersisted challenge when DB is empty");

        CreateCustomChallengeRequest req = CreateCustomChallengeRequest.builder()
                .assetName("Actif X : Test Crash")
                .assetSymbol("TSTX")
                .category("Test")
                .description("Test challenge with crash phase")
                .durationMinutes(15)
                .initialPrice(new BigDecimal("100.00"))
                .initialCapital(new BigDecimal("50000.00"))
                .maxLeverage(5)
                .phases(List.of(
                        ChallengePhaseDto.builder().phaseOrder(1).name("Pump").startMinute(0).endMinute(5)
                                .trendType("BULLISH").targetPriceChangePct(20.0).volatilityLevel("MEDIUM").build(),
                        ChallengePhaseDto.builder().phaseOrder(2).name("Crash").startMinute(5).endMinute(10)
                                .trendType("PARABOLIC_CRASH").targetPriceChangePct(-35.0).volatilityLevel("HIGH").build(),
                        ChallengePhaseDto.builder().phaseOrder(3).name("Rebound").startMinute(10).endMinute(15)
                                .trendType("RECOVERY_SQUEEZE").targetPriceChangePct(25.0).volatilityLevel("MEDIUM").build()
                ))
                .build();

        CustomChallengeDto created = service.createChallenge(admin, req);
        assertEquals(1, service.getActiveChallenges().size());

        // Verify authentic red (close < open) AND green (close > open) candlesticks exist
        long redCandles = created.getTrajectory().stream()
                .filter(p -> p.getClose().compareTo(p.getOpen()) < 0)
                .count();
        long greenCandles = created.getTrajectory().stream()
                .filter(p -> p.getClose().compareTo(p.getOpen()) > 0)
                .count();

        assertTrue(redCandles > 20, "Expected many red candlesticks during crash phase, got " + redCandles);
        assertTrue(greenCandles > 20, "Expected many green candlesticks during rallies, got " + greenCandles);

        // Verify OHLC continuity: open[i] == close[i-1] and low <= min(open, close) <= max(open, close) <= high
        for (int i = 1; i < created.getTrajectory().size(); i++) {
            DuelPricePointDto prev = created.getTrajectory().get(i - 1);
            DuelPricePointDto curr = created.getTrajectory().get(i);
            assertEquals(prev.getClose(), curr.getOpen(), "Candle open must match previous close");
            assertTrue(curr.getHigh().compareTo(curr.getOpen().max(curr.getClose())) >= 0);
            assertTrue(curr.getLow().compareTo(curr.getOpen().min(curr.getClose())) <= 0);
        }

        // Delete works cleanly without 404 and clears child runs
        service.deleteChallenge(created.getId(), admin);
        assertTrue(deletedChildRuns.get());
        assertTrue(service.getActiveChallenges().isEmpty());
    }

    @Test
    void normalizerRepairsLegacyAllGreenCandlesIntoRedOnDrops() {
        List<DuelPricePointDto> brokenAllGreen = List.of(
                DuelPricePointDto.builder().step(1).open(new BigDecimal("99.50")).close(new BigDecimal("100.00")).high(new BigDecimal("101.00")).low(new BigDecimal("99.00")).build(),
                DuelPricePointDto.builder().step(2).open(new BigDecimal("89.55")).close(new BigDecimal("90.00")).high(new BigDecimal("91.00")).low(new BigDecimal("89.00")).build(),
                DuelPricePointDto.builder().step(3).open(new BigDecimal("79.60")).close(new BigDecimal("80.00")).high(new BigDecimal("81.00")).low(new BigDecimal("79.00")).build(),
                DuelPricePointDto.builder().step(4).open(new BigDecimal("94.50")).close(new BigDecimal("95.00")).high(new BigDecimal("96.00")).low(new BigDecimal("94.00")).build()
        );

        List<DuelPricePointDto> repaired = CustomChallengeService.normalizeCandlestickContinuity(
                brokenAllGreen, new BigDecimal("100.00"));

        // Step 2 dropped 100 -> 90 => MUST be RED (close < open)
        assertEquals(new BigDecimal("100.00"), repaired.get(1).getOpen());
        assertEquals(new BigDecimal("90.00"), repaired.get(1).getClose());
        assertTrue(repaired.get(1).getClose().compareTo(repaired.get(1).getOpen()) < 0);

        // Step 3 dropped 90 -> 80 => MUST be RED (close < open)
        assertEquals(new BigDecimal("90.00"), repaired.get(2).getOpen());
        assertEquals(new BigDecimal("80.00"), repaired.get(2).getClose());
        assertTrue(repaired.get(2).getClose().compareTo(repaired.get(2).getOpen()) < 0);

        // Step 4 rose 80 -> 95 => MUST be GREEN (close > open)
        assertEquals(new BigDecimal("80.00"), repaired.get(3).getOpen());
        assertEquals(new BigDecimal("95.00"), repaired.get(3).getClose());
        assertTrue(repaired.get(3).getClose().compareTo(repaired.get(3).getOpen()) > 0);
    }

    @FunctionalInterface
    private interface Handler {
        Object invoke(String method, Object[] args);
    }

    @SuppressWarnings("unchecked")
    private static <T> T createProxy(Class<T> iface, Handler handler) {
        return (T) Proxy.newProxyInstance(
                iface.getClassLoader(),
                new Class<?>[]{iface},
                (proxy, method, args) -> {
                    if ("toString".equals(method.getName())) return iface.getSimpleName() + "Stub";
                    if ("hashCode".equals(method.getName())) return System.identityHashCode(proxy);
                    if ("equals".equals(method.getName())) return proxy == args[0];
                    return handler.invoke(method.getName(), args == null ? new Object[0] : args);
                }
        );
    }
}
