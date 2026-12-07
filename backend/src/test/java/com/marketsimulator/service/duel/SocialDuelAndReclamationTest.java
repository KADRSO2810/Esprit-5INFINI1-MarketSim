package com.marketsimulator.service.duel;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.marketsimulator.domain.*;
import com.marketsimulator.dto.duel.DuelPricePointDto;
import com.marketsimulator.dto.duel.DuelScenarioDto;
import com.marketsimulator.dto.reclamation.ReclamationDtos.*;
import com.marketsimulator.dto.social.SocialDtos.*;
import com.marketsimulator.repository.*;
import com.marketsimulator.service.reclamation.ReclamationService;
import com.marketsimulator.service.social.SocialMessagingService;
import org.junit.jupiter.api.Test;

import java.lang.reflect.Proxy;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDateTime;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;

class SocialDuelAndReclamationTest {

    @Test
    void allThreeAiDifficultyLevelsAreStrictlyCausalWithZeroFutureLookAhead() {
        List<DuelPricePointDto> crashFuture = new ArrayList<>();
        List<DuelPricePointDto> surgeFuture = new ArrayList<>();
        double p1 = 100.0;
        double p2 = 100.0;

        for (int i = 0; i < 100; i++) {
            if (i < 55) {
                double delta = (i % 7 < 4) ? 0.008 : -0.004;
                p1 *= (1.0 + delta);
                p2 = p1;
            } else {
                // Divergent futures after candle 55 (Admin shock crash vs parabolic surge)
                p1 *= 0.985;
                p2 *= 1.022;
            }
            crashFuture.add(point(i + 1, p1));
            surgeFuture.add(point(i + 1, p2));
        }

        DuelScenarioDto scenarioCrash = DuelScenarioDto.builder()
                .id("CUSTOM_CAUSAL_TEST")
                .codeName("Actif X")
                .initialCapital(new BigDecimal("50000.00"))
                .priceTrajectory(crashFuture)
                .build();

        DuelScenarioDto scenarioSurge = DuelScenarioDto.builder()
                .id("CUSTOM_CAUSAL_TEST")
                .codeName("Actif X")
                .initialCapital(new BigDecimal("50000.00"))
                .priceTrajectory(surgeFuture)
                .build();

        DuelService duelService = new DuelService(null, null, null, new ObjectMapper());

        for (DuelBotProfile level : List.of(
                DuelBotProfile.AI_DEBUTANT,
                DuelBotProfile.AI_MOYEN,
                DuelBotProfile.AI_INTERMEDIAIRE
        )) {
            DuelService.AiBotSimulationResult rCrash = duelService.simulateBotTrading(scenarioCrash, level);
            DuelService.AiBotSimulationResult rSurge = duelService.simulateBotTrading(scenarioSurge, level);

            assertEquals(100, rCrash.equityCurve().size());
            assertEquals(100, rSurge.equityCurve().size());

            // Preuve mathématique de causalité stricte : aucune connaissance du futur sur les bougies 0..54
            for (int step = 0; step < 55; step++) {
                assertEquals(
                        rCrash.equityCurve().get(step),
                        rSurge.equityCurve().get(step),
                        "Le niveau " + level + " ne doit jamais anticiper les bougies futures au pas " + step
                );
            }
            // Les résultats finaux doivent diverger après le choc de l'Admin
            assertNotEquals(rCrash.finalPnl(), rSurge.finalPnl(),
                    "Le résultat final doit refléter l'évolution réelle post-choc pour " + level);
        }
    }

    @Test
    void deleteDuelAllowsParticipantOrAdminAndRejectsStrangers() {
        User alice = User.builder().id(10L).email("alice@test.local").pseudo("alice_fx").role(Role.USER).build();
        User bob = User.builder().id(20L).email("bob@test.local").pseudo("bob_quant").role(Role.USER).build();
        User stranger = User.builder().id(30L).email("stranger@test.local").pseudo("intruder").role(Role.USER).build();

        DuelMatch match = DuelMatch.builder()
                .id(77L)
                .challenger(alice)
                .opponent(bob)
                .opponentType(DuelOpponentType.HUMAN)
                .scenarioId("CUSTOM_1")
                .scenarioTitle("Actif X")
                .inviteToken("tok77")
                .build();

        Map<Long, DuelMatch> store = new HashMap<>();
        store.put(77L, match);

        DuelMatchRepository repo = (DuelMatchRepository) Proxy.newProxyInstance(
                DuelMatchRepository.class.getClassLoader(),
                new Class<?>[]{DuelMatchRepository.class},
                (proxy, method, args) -> switch (method.getName()) {
                    case "findById" -> Optional.ofNullable(store.get(args[0]));
                    case "delete" -> {
                        DuelMatch m = (DuelMatch) args[0];
                        store.remove(m.getId());
                        yield null;
                    }
                    default -> null;
                }
        );

        DuelService service = new DuelService(repo, null, null, new ObjectMapper());

        assertThrows(IllegalArgumentException.class, () -> service.deleteDuel(stranger, 77L));
        assertTrue(store.containsKey(77L));

        service.deleteDuel(alice, 77L);
        assertFalse(store.containsKey(77L), "Le duel doit être supprimé définitivement par son propriétaire");
    }

    @Test
    void friendsAndInternalMessagingSupportPseudoTextEmojisVoiceAndUnreadCounts() {
        User alice = User.builder().id(1L).email("alice@esprit.tn").pseudo("alice_pro").role(Role.USER).build();
        User bob = User.builder().id(2L).email("bob@esprit.tn").pseudo("bob_trader").role(Role.USER).build();

        Map<Long, User> users = Map.of(1L, alice, 2L, bob);
        List<Friendship> friendships = new ArrayList<>();
        List<DirectMessage> messages = new ArrayList<>();

        UserRepository userRepo = (UserRepository) Proxy.newProxyInstance(
                UserRepository.class.getClassLoader(),
                new Class<?>[]{UserRepository.class},
                (proxy, method, args) -> switch (method.getName()) {
                    case "findById" -> Optional.ofNullable(users.get(args[0]));
                    case "findByPseudoIgnoreCase" -> users.values().stream()
                            .filter(u -> u.getPseudo().equalsIgnoreCase((String) args[0]))
                            .findFirst();
                    default -> Optional.empty();
                }
        );

        FriendshipRepository friendshipRepo = (FriendshipRepository) Proxy.newProxyInstance(
                FriendshipRepository.class.getClassLoader(),
                new Class<?>[]{FriendshipRepository.class},
                (proxy, method, args) -> switch (method.getName()) {
                    case "findBetweenUsers" -> friendships.stream()
                            .filter(f -> (f.getRequester().getId().equals(args[0]) && f.getAddressee().getId().equals(args[1]))
                                    || (f.getRequester().getId().equals(args[1]) && f.getAddressee().getId().equals(args[0])))
                            .findFirst();
                    case "findById" -> friendships.stream().filter(f -> f.getId().equals(args[0])).findFirst();
                    case "findByAddresseeIdAndStatusOrderByCreatedAtDesc" -> friendships.stream()
                            .filter(f -> f.getAddressee().getId().equals(args[0]) && f.getStatus().equals(args[1]))
                            .toList();
                    case "findByRequesterIdAndStatusOrderByCreatedAtDesc" -> friendships.stream()
                            .filter(f -> f.getRequester().getId().equals(args[0]) && f.getStatus().equals(args[1]))
                            .toList();
                    case "findAcceptedForUser" -> friendships.stream()
                            .filter(f -> "ACCEPTED".equals(f.getStatus())
                                    && (f.getRequester().getId().equals(args[0]) || f.getAddressee().getId().equals(args[0])))
                            .toList();
                    case "save" -> {
                        Friendship f = (Friendship) args[0];
                        if (f.getId() == null) {
                            f.setId((long) (friendships.size() + 1));
                            f.setCreatedAt(LocalDateTime.now());
                            friendships.add(f);
                        }
                        yield f;
                    }
                    default -> null;
                }
        );

        DirectMessageRepository msgRepo = (DirectMessageRepository) Proxy.newProxyInstance(
                DirectMessageRepository.class.getClassLoader(),
                new Class<?>[]{DirectMessageRepository.class},
                (proxy, method, args) -> switch (method.getName()) {
                    case "save" -> {
                        DirectMessage m = (DirectMessage) args[0];
                        m.setId((long) (messages.size() + 1));
                        m.setCreatedAt(LocalDateTime.now());
                        messages.add(m);
                        yield m;
                    }
                    case "findConversation" -> messages.stream()
                            .filter(m -> (m.getSender().getId().equals(args[0]) && m.getRecipient().getId().equals(args[1]))
                                    || (m.getSender().getId().equals(args[1]) && m.getRecipient().getId().equals(args[0])))
                            .toList();
                    case "findByRecipientIdAndReadFalseOrderByCreatedAtDesc" -> {
                        List<DirectMessage> unread = new ArrayList<>(messages.stream()
                                .filter(m -> m.getRecipient().getId().equals(args[0]) && !Boolean.TRUE.equals(m.getRead()))
                                .toList());
                        Collections.reverse(unread);
                        yield unread;
                    }
                    case "markConversationAsRead" -> {
                        int count = 0;
                        for (DirectMessage m : messages) {
                            if (m.getSender().getId().equals(args[0]) && m.getRecipient().getId().equals(args[1]) && !Boolean.TRUE.equals(m.getRead())) {
                                m.setRead(true);
                                count++;
                            }
                        }
                        yield count;
                    }
                    case "countByRecipientIdAndReadFalse" -> messages.stream()
                            .filter(m -> m.getRecipient().getId().equals(args[0]) && !Boolean.TRUE.equals(m.getRead()))
                            .count();
                    case "countBySenderIdAndRecipientIdAndReadFalse" -> messages.stream()
                            .filter(m -> m.getSender().getId().equals(args[0]) && m.getRecipient().getId().equals(args[1]) && !Boolean.TRUE.equals(m.getRead()))
                            .count();
                    default -> null;
                }
        );

        SocialMessagingService social = new SocialMessagingService(userRepo, friendshipRepo, msgRepo);

        // 1. Demande d'amitié par @pseudo
        FriendRequestDto req = social.sendFriendRequest(alice, "@bob_trader");
        assertEquals("PENDING", req.getStatus());

        // 2. Envoi impossible avant acceptation
        assertThrows(IllegalArgumentException.class, () -> social.sendMessage(alice,
                SendMessagePayload.builder().recipientId(2L).messageType("TEXT").content("Salut !").build()));

        // 3. Bob accepte la demande
        FriendRequestDto accepted = social.respondToFriendRequest(bob, req.getFriendshipId(), true);
        assertEquals("ACCEPTED", accepted.getStatus());

        // 4. Alice envoie un message texte avec émojis + un message vocal
        DirectMessageDto textMsg = social.sendMessage(alice, SendMessagePayload.builder()
                .recipientId(2L)
                .messageType("TEXT")
                .content("Prêt pour le duel 1v1 ? 🚀🔥")
                .build());
        assertEquals("TEXT", textMsg.getMessageType());
        assertEquals("alice_pro", textMsg.getSenderPseudo());

        DirectMessageDto voiceMsg = social.sendMessage(alice, SendMessagePayload.builder()
                .recipientId(2L)
                .messageType("VOICE")
                .audioData("data:audio/webm;base64,GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQRChYECGFOAZwH/////////")
                .audioMime("audio/webm")
                .audioDurationSec(6)
                .build());
        assertEquals("VOICE", voiceMsg.getMessageType());
        assertEquals(6, voiceMsg.getAudioDurationSec());

        // 5. Au login de Bob : 2 messages non lus détectés
        SocialNotificationSummaryDto summaryBefore = social.getNotificationSummary(bob);
        assertEquals(2, summaryBefore.getTotalUnreadMessages());
        assertEquals(1, summaryBefore.getUnreadSenders().size());
        assertTrue(summaryBefore.getUnreadSenders().get(0).getLatestPreview().contains("Message vocal (6s)"));

        // 6. Bob ouvre la conversation -> marqués comme lus
        List<DirectMessageDto> conv = social.getConversation(bob, 1L);
        assertEquals(2, conv.size());
        assertEquals(0, social.getNotificationSummary(bob).getTotalUnreadMessages());
    }

    @Test
    void reclamationWorkflowFromTraderToAdminResolution() {
        User trader = User.builder().id(5L).email("trader@esprit.tn").pseudo("aziz_quant").role(Role.USER).build();
        User admin = User.builder().id(1L).email("admin@marketsimulator.com").pseudo("admin").role(Role.ADMIN).build();

        List<Reclamation> store = new ArrayList<>();
        ReclamationRepository repo = (ReclamationRepository) Proxy.newProxyInstance(
                ReclamationRepository.class.getClassLoader(),
                new Class<?>[]{ReclamationRepository.class},
                (proxy, method, args) -> switch (method.getName()) {
                    case "save" -> {
                        Reclamation r = (Reclamation) args[0];
                        if (r.getId() == null) {
                            r.setId((long) (store.size() + 1));
                            r.setCreatedAt(LocalDateTime.now());
                            store.add(r);
                        }
                        yield r;
                    }
                    case "findById" -> store.stream().filter(r -> r.getId().equals(args[0])).findFirst();
                    case "findByUserIdOrderByCreatedAtDesc" -> store.stream()
                            .filter(r -> r.getUser().getId().equals(args[0]))
                            .toList();
                    case "findAllByOrderByCreatedAtDesc" -> new ArrayList<>(store);
                    default -> null;
                }
        );

        ReclamationService service = new ReclamationService(repo);

        ReclamationDto submitted = service.submitReclamation(trader, CreateReclamationRequest.builder()
                .category("DUEL_EQUITE")
                .priority("HIGH")
                .subject("Problème de latence sur un duel")
                .description("Mon ordre sur Actif X a pris du retard pendant le choc de la minute 5.")
                .build());

        assertEquals("OPEN", submitted.getStatus());
        assertEquals("aziz_quant", submitted.getUserPseudo());

        AdminReclamationsDashboardDto before = service.getAdminDashboard();
        assertEquals(1, before.getTotalCount());
        assertEquals(1, before.getOpenCount());

        ReclamationDto resolved = service.respondToReclamation(admin, submitted.getId(), RespondReclamationRequest.builder()
                .status("RESOLVED")
                .adminResponse("Merci @aziz_quant, l'incident a été vérifié et corrigé.")
                .build());

        assertEquals("RESOLVED", resolved.getStatus());
        assertNotNull(resolved.getResolvedAt());
        assertEquals(0, service.getAdminDashboard().getOpenCount());
        assertEquals(1, service.getAdminDashboard().getResolvedCount());
    }

    private static DuelPricePointDto point(int step, double price) {
        BigDecimal p = BigDecimal.valueOf(price).setScale(2, RoundingMode.HALF_UP);
        return DuelPricePointDto.builder()
                .step(step)
                .open(p)
                .high(p)
                .low(p)
                .close(p)
                .volume(25000L)
                .build();
    }
}
