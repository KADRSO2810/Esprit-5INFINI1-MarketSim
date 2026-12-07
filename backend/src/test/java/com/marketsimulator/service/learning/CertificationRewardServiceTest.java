package com.marketsimulator.service.learning;

import com.marketsimulator.domain.*;
import com.marketsimulator.dto.PortfolioSummaryDto;
import com.marketsimulator.dto.learning.CertificationRewardDtos.*;
import com.marketsimulator.dto.learning.LearningLessonDto;
import com.marketsimulator.dto.learning.LearningModuleDto;
import com.marketsimulator.repository.CertificationRewardRepository;
import com.marketsimulator.repository.QuizAttemptRepository;
import com.marketsimulator.repository.UserBadgeRepository;
import com.marketsimulator.repository.UserRepository;
import com.marketsimulator.service.PortfolioService;
import org.junit.jupiter.api.Test;

import java.lang.reflect.Proxy;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.*;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.*;

class CertificationRewardServiceTest {

    @Test
    void catalogProvidesSixHyperCompleteModulesWithTwelveVerifiedVideos() {
        Map<String, LearningModuleDto> modules = AcademyCourseCatalog.buildModules();
        assertEquals(6, modules.size(), "All 6 certification modules must be present");

        int totalLessons = 0;
        Set<String> seenVideoIds = new HashSet<>();

        for (LearningModuleDto mod : modules.values()) {
            assertNotNull(mod.getCertificationBadgeCode());
            assertFalse(mod.getCertificationBadgeCode().isBlank());
            assertNotNull(mod.getCertificationTitle());
            assertNotNull(mod.getRewardPreviewSummary());
            assertEquals(2, mod.getLessons().size(), "Each module must have 2 comprehensive chapters");

            for (LearningLessonDto les : mod.getLessons()) {
                totalLessons++;
                assertNotNull(les.getContentMarkdown());
                assertTrue(les.getContentMarkdown().length() >= 2000,
                        "Lesson " + les.getId() + " should have hyper-complete content (>=2000 chars), got " + les.getContentMarkdown().length());
                assertNotNull(les.getCaseStudy());
                assertTrue(les.getCaseStudy().length() >= 300, "Lesson " + les.getId() + " must include detailed worked case study");
                assertNotNull(les.getKeyFormulas());
                assertTrue(les.getKeyFormulas().size() >= 3, "Lesson " + les.getId() + " must list key formulas");
                assertNotNull(les.getGlossaryTerms());
                assertTrue(les.getGlossaryTerms().size() >= 4, "Lesson " + les.getId() + " must include institutional glossary");
                assertNotNull(les.getPracticalChecklist());
                assertTrue(les.getPracticalChecklist().size() >= 4, "Lesson " + les.getId() + " must include practical checklist");
                assertNotNull(les.getKeyTakeaways());
                assertTrue(les.getKeyTakeaways().size() >= 4, "Lesson " + les.getId() + " must include exam takeaways");

                assertNotNull(les.getVideoId());
                assertEquals(11, les.getVideoId().length(), "Valid YouTube video ID length for " + les.getId());
                assertTrue(seenVideoIds.add(les.getVideoId()), "Every lesson must have a distinct video ID");
                assertTrue(les.getVideoUrl().startsWith("https://www.youtube.com/watch?v=" + les.getVideoId()));
                assertTrue(les.getVideoEmbedUrl().startsWith("https://www.youtube.com/embed/" + les.getVideoId()));
                assertTrue("FR".equals(les.getVideoLanguage()) || "EN".equals(les.getVideoLanguage()));
            }
        }

        assertEquals(12, totalLessons, "Total lessons across 6 modules must be 12");
    }

    @Test
    void grantRewardInjectsRealCashPersistsRewardAndUpdatesAdminDashboard() {
        User student = User.builder().id(42L).email("sarah.benali@esprit.tn").role(Role.USER).build();
        User admin = User.builder().id(1L).email("admin@marketsim.local").role(Role.ADMIN).build();

        UserBadge unlocked = UserBadge.builder()
                .id(101L)
                .user(student)
                .badgeCode("BADGE_CHARTIST")
                .title("Analyste Technique & Quant")
                .description("Validation complète")
                .category("QUANTITATIVE")
                .unlockedAt(LocalDateTime.now().minusMinutes(5))
                .build();

        QuizAttempt bestAttempt = QuizAttempt.builder()
                .id(501L)
                .user(student)
                .quizId("QUIZ_TECHNICAL")
                .score(18)
                .totalQuestions(20)
                .percentage(new BigDecimal("90.00"))
                .passed(true)
                .build();

        List<CertificationReward> savedRewards = new ArrayList<>();
        StubPortfolioService portfolioService = new StubPortfolioService(new BigDecimal("100000.00"));

        CertificationRewardService service = buildService(
                List.of(unlocked),
                savedRewards,
                Optional.of(bestAttempt),
                Map.of(student.getId(), student),
                portfolioService
        );

        // 1. Before grant: pending count = 1
        AdminCertificationsDashboardDto before = service.getAdminDashboard();
        assertEquals(1, before.getTotalCertifications());
        assertEquals(1, before.getPendingRewardsCount());
        assertEquals(0, before.getRewardedCount());
        assertEquals(new BigDecimal("90.00"), before.getCertifications().get(0).getQuizScorePct());
        assertFalse(before.getCertifications().get(0).isRewarded());

        // 2. Grant recommended Pack Complet
        CertificationRewardDto granted = service.grantReward(admin, GrantCertificationRewardRequest.builder()
                .userId(student.getId())
                .badgeCode("BADGE_CHARTIST")
                .rewardType("PACK_COMPLET")
                .adminNote("Excellent score 90% !")
                .build());

        assertEquals(new BigDecimal("10000.00"), granted.getCashBonusAmount());
        assertEquals(500, granted.getXpBonusPoints());
        assertEquals("Lauréat Analyse Technique & Quantitative", granted.getHonorsTitle());
        assertNotNull(granted.getVipPrivilegeLabel());
        assertEquals("admin@marketsim.local", granted.getGrantedByEmail());

        // Real cash was injected once
        assertEquals(1, portfolioService.injectCalls.get());
        assertEquals(new BigDecimal("110000.00"), portfolioService.cashBalance);

        // 3. After grant: dashboard updated
        AdminCertificationsDashboardDto after = service.getAdminDashboard();
        assertEquals(1, after.getTotalCertifications());
        assertEquals(0, after.getPendingRewardsCount());
        assertEquals(1, after.getRewardedCount());
        assertEquals(new BigDecimal("10000.00"), after.getTotalCashBonusDistributed());
        assertEquals(500, after.getTotalXpBonusDistributed());
        assertTrue(after.getCertifications().get(0).isRewarded());
        assertEquals(new BigDecimal("110000.00"), after.getCertifications().get(0).getCurrentPortfolioCash());

        // 4. Duplicate grant must fail without double-crediting cash
        assertThrows(IllegalStateException.class, () -> service.grantReward(admin,
                GrantCertificationRewardRequest.builder()
                        .userId(student.getId())
                        .badgeCode("BADGE_CHARTIST")
                        .rewardType("PACK_COMPLET")
                        .build()));
        assertEquals(1, portfolioService.injectCalls.get(), "Cash must never be double-credited on duplicate grant");
    }

    @Test
    void grantRewardRejectsUncertifiedUserWithoutInjectingCash() {
        User student = User.builder().id(77L).email("novice@esprit.tn").role(Role.USER).build();
        User admin = User.builder().id(1L).email("admin@marketsim.local").role(Role.ADMIN).build();
        StubPortfolioService portfolioService = new StubPortfolioService(new BigDecimal("100000.00"));

        CertificationRewardService service = buildService(
                Collections.emptyList(),
                new ArrayList<>(),
                Optional.empty(),
                Map.of(student.getId(), student),
                portfolioService
        );

        assertThrows(IllegalArgumentException.class, () -> service.grantReward(admin,
                GrantCertificationRewardRequest.builder()
                        .userId(student.getId())
                        .badgeCode("BADGE_ACTUARY")
                        .rewardType("PACK_COMPLET")
                        .build()));

        assertEquals(0, portfolioService.injectCalls.get());
        assertEquals(new BigDecimal("100000.00"), portfolioService.cashBalance);
    }

    private static CertificationRewardService buildService(
            List<UserBadge> badges,
            List<CertificationReward> rewards,
            Optional<QuizAttempt> bestAttempt,
            Map<Long, User> users,
            PortfolioService portfolioService
    ) {
        UserBadgeRepository badgeRepo = (UserBadgeRepository) Proxy.newProxyInstance(
                UserBadgeRepository.class.getClassLoader(),
                new Class<?>[]{UserBadgeRepository.class},
                (proxy, method, args) -> switch (method.getName()) {
                    case "findAllByOrderByUnlockedAtDesc" -> new ArrayList<>(badges);
                    case "findByUserIdAndBadgeCode" -> badges.stream()
                            .filter(b -> b.getUser().getId().equals(args[0]) && b.getBadgeCode().equals(args[1]))
                            .findFirst();
                    default -> null;
                }
        );

        CertificationRewardRepository rewardRepo = (CertificationRewardRepository) Proxy.newProxyInstance(
                CertificationRewardRepository.class.getClassLoader(),
                new Class<?>[]{CertificationRewardRepository.class},
                (proxy, method, args) -> switch (method.getName()) {
                    case "findAllByOrderByGrantedAtDesc" -> new ArrayList<>(rewards);
                    case "findByUserIdOrderByGrantedAtDesc" -> rewards.stream()
                            .filter(r -> r.getUser().getId().equals(args[0]))
                            .toList();
                    case "existsByUserIdAndBadgeCode" -> rewards.stream()
                            .anyMatch(r -> r.getUser().getId().equals(args[0]) && r.getBadgeCode().equals(args[1]));
                    case "save" -> {
                        CertificationReward r = (CertificationReward) args[0];
                        r.setId((long) (rewards.size() + 1));
                        if (r.getGrantedAt() == null) r.setGrantedAt(LocalDateTime.now());
                        rewards.add(r);
                        yield r;
                    }
                    default -> null;
                }
        );

        QuizAttemptRepository quizRepo = (QuizAttemptRepository) Proxy.newProxyInstance(
                QuizAttemptRepository.class.getClassLoader(),
                new Class<?>[]{QuizAttemptRepository.class},
                (proxy, method, args) -> switch (method.getName()) {
                    case "findFirstByUserIdAndQuizIdOrderByPercentageDesc" -> bestAttempt;
                    default -> null;
                }
        );

        UserRepository userRepo = (UserRepository) Proxy.newProxyInstance(
                UserRepository.class.getClassLoader(),
                new Class<?>[]{UserRepository.class},
                (proxy, method, args) -> switch (method.getName()) {
                    case "findById" -> Optional.ofNullable(users.get(args[0]));
                    default -> Optional.empty();
                }
        );

        return new CertificationRewardService(badgeRepo, rewardRepo, quizRepo, userRepo, portfolioService);
    }

    private static class StubPortfolioService extends PortfolioService {
        BigDecimal cashBalance;
        final AtomicInteger injectCalls = new AtomicInteger(0);

        StubPortfolioService(BigDecimal initialCash) {
            super(null, null, null, null, null, null);
            this.cashBalance = initialCash;
        }

        @Override
        public PortfolioSummaryDto injectCash(Long userId, Long sessionId, BigDecimal amount, String reason) {
            injectCalls.incrementAndGet();
            this.cashBalance = this.cashBalance.add(amount);
            return getSummary(userId, sessionId);
        }

        @Override
        public PortfolioSummaryDto getSummary(Long userId, Long sessionId) {
            return PortfolioSummaryDto.builder()
                    .cash(cashBalance)
                    .equity(cashBalance)
                    .unrealizedPnl(BigDecimal.ZERO)
                    .realizedPnl(BigDecimal.ZERO)
                    .positionsCount(0)
                    .updatedAt(Instant.now())
                    .build();
        }
    }
}
