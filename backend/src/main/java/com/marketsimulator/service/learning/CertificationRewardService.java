package com.marketsimulator.service.learning;

import com.marketsimulator.domain.CertificationReward;
import com.marketsimulator.domain.QuizAttempt;
import com.marketsimulator.domain.User;
import com.marketsimulator.domain.UserBadge;
import com.marketsimulator.dto.PortfolioSummaryDto;
import com.marketsimulator.dto.learning.CertificationRewardDtos.*;
import com.marketsimulator.exception.ResourceNotFoundException;
import com.marketsimulator.repository.CertificationRewardRepository;
import com.marketsimulator.repository.QuizAttemptRepository;
import com.marketsimulator.repository.UserBadgeRepository;
import com.marketsimulator.repository.UserRepository;
import com.marketsimulator.service.PortfolioService;
import com.marketsimulator.service.mail.MarketSimMailService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.*;
import java.util.stream.Collectors;

/**
 * Supervision Admin des certifications de l'Académie Financière & moteur d'attribution
 * de récompenses réelles (Bonus Cash injecté en portefeuille, Points XP Leaderboard,
 * Mention Honorifique gravée sur le certificat PDF et Privilèges VIP Desk).
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class CertificationRewardService {

    private static final BigDecimal MAX_CASH_BONUS = new BigDecimal("100000.00");
    private static final int MAX_XP_BONUS = 10000;

    private final UserBadgeRepository userBadgeRepository;
    private final CertificationRewardRepository rewardRepository;
    private final QuizAttemptRepository quizAttemptRepository;
    private final UserRepository userRepository;
    private final PortfolioService portfolioService;

    @Autowired(required = false)
    private MarketSimMailService marketSimMailService;

    private static final Map<String, RewardPresetDto> PRESETS = buildPresets();

    private static Map<String, RewardPresetDto> buildPresets() {
        Map<String, RewardPresetDto> map = new LinkedHashMap<>();

        map.put("BADGE_BASICS", RewardPresetDto.builder()
                .badgeCode("BADGE_BASICS")
                .certificateTitle("Opérateur de Bourse Qualifié")
                .rewardType("PACK_COMPLET")
                .rewardTitle("Pack Opérateur de Bourse Qualifié")
                .cashBonusAmount(new BigDecimal("5000.00"))
                .xpBonusPoints(300)
                .honorsTitle("Mention Bien · Opérateur de Bourse Qualifié")
                .vipPrivilegeLabel("Pass Desk Standard — Capital Bonus +$5 000")
                .description("Pack d'entrée en salle de marché : +$5 000 de capital réel crédités, +300 XP Leaderboard, Mention Bien sur certificat et Pass Desk Standard.")
                .build());

        map.put("BADGE_CHARTIST", RewardPresetDto.builder()
                .badgeCode("BADGE_CHARTIST")
                .certificateTitle("Analyste Technique & Quant")
                .rewardType("PACK_COMPLET")
                .rewardTitle("Pack Lauréat Analyse Quantitative")
                .cashBonusAmount(new BigDecimal("10000.00"))
                .xpBonusPoints(500)
                .honorsTitle("Lauréat Analyse Technique & Quantitative")
                .vipPrivilegeLabel("Accès Desk Quant — Stratégies Multi-Facteurs")
                .description("Récompense la maîtrise des indicateurs et du backtesting : +$10 000 de capital, +500 XP, Mention Lauréat Quant et statut Desk Quant.")
                .build());

        map.put("BADGE_MULTI_ASSET", RewardPresetDto.builder()
                .badgeCode("BADGE_MULTI_ASSET")
                .certificateTitle("Stratège Multi-Actifs")
                .rewardType("PACK_COMPLET")
                .rewardTitle("Pack Stratège Multi-Actifs Prop-Desk")
                .cashBonusAmount(new BigDecimal("10000.00"))
                .xpBonusPoints(500)
                .honorsTitle("Stratège Multi-Actifs Certifié (FX · Taux · Or)")
                .vipPrivilegeLabel("Pass Multi-Actifs Prop-Desk (Forex / Bonds / Or)")
                .description("Valorise l'allocation inter-classes d'actifs : +$10 000 de capital, +500 XP, Mention officielle Multi-Actifs et Pass Prop-Desk.")
                .build());

        map.put("BADGE_CFA_ANALYST", RewardPresetDto.builder()
                .badgeCode("BADGE_CFA_ANALYST")
                .certificateTitle("Analyste Financier Certifié")
                .rewardType("PACK_COMPLET")
                .rewardTitle("Pack Analyste Financier Institutionnel")
                .cashBonusAmount(new BigDecimal("10000.00"))
                .xpBonusPoints(550)
                .honorsTitle("Analyste Financier — Mention Très Bien")
                .vipPrivilegeLabel("Accès Recherche Institutionnelle SEC 10-K")
                .description("Distinction analyse fondamentale et valorisation DCF : +$10 000 de capital, +550 XP, Mention Très Bien et badge Recherche Institutionnelle.")
                .build());

        map.put("BADGE_RISK_MANAGER", RewardPresetDto.builder()
                .badgeCode("BADGE_RISK_MANAGER")
                .certificateTitle("Risk Manager Bâle III & XAI")
                .rewardType("PACK_COMPLET")
                .rewardTitle("Pack Risk Manager Bâle III & XAI")
                .cashBonusAmount(new BigDecimal("15000.00"))
                .xpBonusPoints(750)
                .honorsTitle("Expert Risk Manager Bâle III & XAI")
                .vipPrivilegeLabel("Statut Risk Officer — Plafond Exposition Élargi")
                .description("Certification avancée VaR/CVaR, stress testing et SHAP : +$15 000 de capital, +750 XP, Titre Expert Risk et Statut Risk Officer.")
                .build());

        map.put("BADGE_ACTUARY", RewardPresetDto.builder()
                .badgeCode("BADGE_ACTUARY")
                .certificateTitle("Actuaire & Modélisateur Agréé")
                .rewardType("PACK_COMPLET")
                .rewardTitle("Pack Actuaire & Solvabilité II")
                .cashBonusAmount(new BigDecimal("15000.00"))
                .xpBonusPoints(750)
                .honorsTitle("Actuaire Modélisateur — Mention Très Bien")
                .vipPrivilegeLabel("Accès Privilégié Desk Actuariat & Solvabilité II")
                .description("Certification actuariat GLM & Chain-Ladder IBNR : +$15 000 de capital, +750 XP, Mention Très Bien et accès Privilégié Desk Actuariat.")
                .build());

        map.put("BADGE_MASTER_MARKETS", RewardPresetDto.builder()
                .badgeCode("BADGE_MASTER_MARKETS")
                .certificateTitle("Master de Salle de Marché")
                .rewardType("PACK_COMPLET")
                .rewardTitle("Grand Prix Master de Salle de Marché")
                .cashBonusAmount(new BigDecimal("25000.00"))
                .xpBonusPoints(1500)
                .honorsTitle("Major de Promotion · Managing Director")
                .vipPrivilegeLabel("Statut VIP Prop-Desk Suprême (+$25 000 Capital)")
                .description("Distinction suprême pour l'obtention des 6 certifications : +$25 000 de capital, +1 500 XP, Mention Major de Promotion et Statut VIP Suprême.")
                .build());

        return Collections.unmodifiableMap(map);
    }

    public List<RewardPresetDto> getAllPresets() {
        return new ArrayList<>(PRESETS.values());
    }

    public RewardPresetDto getRecommendedPreset(String badgeCode, String fallbackTitle) {
        RewardPresetDto preset = PRESETS.get(badgeCode);
        if (preset != null) {
            return preset;
        }
        String title = fallbackTitle != null && !fallbackTitle.isBlank() ? fallbackTitle : badgeCode;
        return RewardPresetDto.builder()
                .badgeCode(badgeCode)
                .certificateTitle(title)
                .rewardType("PACK_COMPLET")
                .rewardTitle("Pack Certification " + title)
                .cashBonusAmount(new BigDecimal("5000.00"))
                .xpBonusPoints(300)
                .honorsTitle("Lauréat Certifié · " + title)
                .vipPrivilegeLabel("Statut Trader Certifié MarketSim")
                .description("Récompense complète personnalisable pour cette certification.")
                .build();
    }

    @Transactional(readOnly = true)
    public AdminCertificationsDashboardDto getAdminDashboard() {
        List<UserBadge> allBadges = userBadgeRepository.findAllByOrderByUnlockedAtDesc();
        List<CertificationReward> allRewards = rewardRepository.findAllByOrderByGrantedAtDesc();

        Map<String, CertificationRewardDto> rewardByKey = new HashMap<>();
        for (CertificationReward r : allRewards) {
            if (r.getUser() != null) {
                rewardByKey.put(r.getUser().getId() + "::" + r.getBadgeCode(), LearningService.toRewardDto(r));
            }
        }

        Map<Long, PortfolioSummaryDto> portfolioCache = new HashMap<>();
        List<AdminUserCertificationDto> rows = new ArrayList<>();

        for (UserBadge badge : allBadges) {
            User user = badge.getUser();
            if (user == null) continue;

            Long uid = user.getId();
            String key = uid + "::" + badge.getBadgeCode();
            CertificationRewardDto existingReward = rewardByKey.get(key);

            PortfolioSummaryDto summary = portfolioCache.computeIfAbsent(uid, id -> {
                if (portfolioService == null) return null;
                try {
                    return portfolioService.getSummary(id, 0L);
                } catch (Exception ex) {
                    log.debug("Impossible de lire le portefeuille de l'utilisateur {}: {}", id, ex.getMessage());
                    return null;
                }
            });

            BigDecimal quizScore = resolveQuizScore(uid, badge.getBadgeCode());
            RewardPresetDto preset = getRecommendedPreset(badge.getBadgeCode(), badge.getTitle());

            rows.add(AdminUserCertificationDto.builder()
                    .badgeId(badge.getId())
                    .userId(uid)
                    .userEmail(user.getEmail())
                    .userName(formatDisplayName(user.getEmail()))
                    .badgeCode(badge.getBadgeCode())
                    .certificateTitle(badge.getTitle())
                    .category(badge.getCategory())
                    .certificateId(LearningService.buildCertificateId(uid, badge.getBadgeCode()))
                    .quizScorePct(quizScore)
                    .unlockedAt(badge.getUnlockedAt())
                    .currentPortfolioCash(summary != null ? summary.getCash() : BigDecimal.ZERO)
                    .currentPortfolioEquity(summary != null ? summary.getEquity() : BigDecimal.ZERO)
                    .rewarded(existingReward != null)
                    .reward(existingReward)
                    .recommendedPreset(preset)
                    .build());
        }

        int rewardedCount = (int) rows.stream().filter(AdminUserCertificationDto::isRewarded).count();
        int pendingCount = rows.size() - rewardedCount;

        BigDecimal totalCashDistributed = allRewards.stream()
                .map(r -> r.getCashBonusAmount() != null ? r.getCashBonusAmount() : BigDecimal.ZERO)
                .reduce(BigDecimal.ZERO, BigDecimal::add)
                .setScale(2, RoundingMode.HALF_UP);

        int totalXpDistributed = allRewards.stream()
                .mapToInt(r -> r.getXpBonusPoints() != null ? r.getXpBonusPoints() : 0)
                .sum();

        return AdminCertificationsDashboardDto.builder()
                .totalCertifications(rows.size())
                .pendingRewardsCount(pendingCount)
                .rewardedCount(rewardedCount)
                .totalCashBonusDistributed(totalCashDistributed)
                .totalXpBonusDistributed(totalXpDistributed)
                .certifications(rows)
                .rewardPresets(getAllPresets())
                .build();
    }

    @Transactional
    public CertificationRewardDto grantReward(User adminUser, GrantCertificationRewardRequest req) {
        if (req == null || req.getUserId() == null || req.getBadgeCode() == null || req.getBadgeCode().isBlank()) {
            throw new IllegalArgumentException("userId et badgeCode sont obligatoires pour attribuer une récompense.");
        }

        String badgeCode = req.getBadgeCode().trim();
        User targetUser = userRepository.findById(req.getUserId())
                .orElseThrow(() -> new ResourceNotFoundException("Utilisateur introuvable : " + req.getUserId()));

        UserBadge badge = userBadgeRepository.findByUserIdAndBadgeCode(targetUser.getId(), badgeCode)
                .orElseThrow(() -> new IllegalArgumentException(
                        "Cet utilisateur n'a pas encore obtenu la certification " + badgeCode + "."));

        if (rewardRepository.existsByUserIdAndBadgeCode(targetUser.getId(), badgeCode)) {
            throw new IllegalStateException("Une récompense a déjà été attribuée à cet utilisateur pour cette certification.");
        }

        RewardPresetDto preset = getRecommendedPreset(badgeCode, badge.getTitle());

        String rewardType = (req.getRewardType() != null && !req.getRewardType().isBlank())
                ? req.getRewardType().trim().toUpperCase(Locale.ROOT)
                : "PACK_COMPLET";

        String rewardTitle = (req.getRewardTitle() != null && !req.getRewardTitle().isBlank())
                ? req.getRewardTitle().trim()
                : preset.getRewardTitle();

        BigDecimal cashBonus = req.getCashBonusAmount() != null
                ? req.getCashBonusAmount().setScale(2, RoundingMode.HALF_UP)
                : ("PACK_COMPLET".equals(rewardType) || "CAPITAL_BONUS".equals(rewardType)
                        ? preset.getCashBonusAmount()
                        : BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP));

        if (cashBonus.compareTo(BigDecimal.ZERO) < 0 || cashBonus.compareTo(MAX_CASH_BONUS) > 0) {
            throw new IllegalArgumentException("Le bonus cash doit être compris entre 0 $ et 100 000 $.");
        }

        int xpBonus = req.getXpBonusPoints() != null
                ? req.getXpBonusPoints()
                : ("PACK_COMPLET".equals(rewardType) || "LEADERBOARD_XP_BOOST".equals(rewardType)
                        ? preset.getXpBonusPoints()
                        : 0);

        if (xpBonus < 0 || xpBonus > MAX_XP_BONUS) {
            throw new IllegalArgumentException("Le bonus XP doit être compris entre 0 et 10 000 points.");
        }

        String honorsTitle = req.getHonorsTitle() != null
                ? blankToNull(req.getHonorsTitle())
                : ("PACK_COMPLET".equals(rewardType) || "DISTINCTION_TITLE".equals(rewardType)
                        ? preset.getHonorsTitle()
                        : null);

        String vipPrivilege = req.getVipPrivilegeLabel() != null
                ? blankToNull(req.getVipPrivilegeLabel())
                : ("PACK_COMPLET".equals(rewardType) || "VIP_DESK_PRIVILEGE".equals(rewardType)
                        ? preset.getVipPrivilegeLabel()
                        : null);

        if (cashBonus.compareTo(BigDecimal.ZERO) == 0 && xpBonus == 0 && honorsTitle == null && vipPrivilege == null) {
            throw new IllegalArgumentException("Veuillez sélectionner au moins un avantage (Cash, XP, Mention ou Privilège VIP).");
        }

        // Effet réel #1 : Crédit direct du bonus cash sur le portefeuille Paper Trading de l'étudiant
        if (cashBonus.compareTo(BigDecimal.ZERO) > 0 && portfolioService != null) {
            portfolioService.injectCash(
                    targetUser.getId(),
                    0L,
                    cashBonus,
                    "Récompense Certification Académie : " + badge.getTitle()
            );
            log.info("Bonus cash +${} crédité au portefeuille de {} pour certification {}",
                    cashBonus, targetUser.getEmail(), badgeCode);
        }

        CertificationReward entity = CertificationReward.builder()
                .user(targetUser)
                .badgeCode(badgeCode)
                .certificateTitle(badge.getTitle())
                .rewardType(rewardType)
                .rewardTitle(rewardTitle)
                .cashBonusAmount(cashBonus)
                .xpBonusPoints(xpBonus)
                .honorsTitle(honorsTitle)
                .vipPrivilegeLabel(vipPrivilege)
                .adminNote(blankToNull(req.getAdminNote()))
                .grantedByEmail(adminUser != null ? adminUser.getEmail() : "admin@marketsim.local")
                .build();

        CertificationReward saved = rewardRepository.save(entity);
        if (marketSimMailService != null) {
            try {
                marketSimMailService.sendCertificationRewardGranted(targetUser, saved);
            } catch (Exception ex) {
                log.warn("Notification email reward ignorée pour {}: {}", targetUser.getEmail(), ex.getMessage());
            }
        }
        return LearningService.toRewardDto(saved);
    }

    @Transactional(readOnly = true)
    public List<CertificationRewardDto> listUserRewards(Long userId) {
        return rewardRepository.findByUserIdOrderByGrantedAtDesc(userId).stream()
                .map(LearningService::toRewardDto)
                .collect(Collectors.toList());
    }

    private BigDecimal resolveQuizScore(Long userId, String badgeCode) {
        String quizId = AcademyCourseCatalog.quizIdForBadge(badgeCode);
        if (quizId == null) {
            return new BigDecimal("100.00");
        }
        Optional<QuizAttempt> best = quizAttemptRepository.findFirstByUserIdAndQuizIdOrderByPercentageDesc(userId, quizId);
        return best.map(QuizAttempt::getPercentage).orElse(new BigDecimal("100.00"));
    }

    private static String formatDisplayName(String email) {
        if (email == null || email.isBlank()) return "Trader";
        String local = email.contains("@") ? email.substring(0, email.indexOf('@')) : email;
        return Arrays.stream(local.split("[._\\-]+"))
                .filter(s -> !s.isBlank())
                .map(s -> s.substring(0, 1).toUpperCase(Locale.ROOT) + s.substring(1).toLowerCase(Locale.ROOT))
                .collect(Collectors.joining(" "));
    }

    private static String blankToNull(String value) {
        if (value == null) return null;
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
