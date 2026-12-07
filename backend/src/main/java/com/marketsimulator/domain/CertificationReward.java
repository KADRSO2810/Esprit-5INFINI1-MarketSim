package com.marketsimulator.domain;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Entity
@Table(
        name = "certification_rewards",
        uniqueConstraints = {
                @UniqueConstraint(name = "uk_cert_reward_user_badge", columnNames = {"user_id", "badge_code"})
        }
)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class CertificationReward {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @Column(name = "badge_code", nullable = false, length = 64)
    private String badgeCode;

    @Column(name = "certificate_title", nullable = false, length = 160)
    private String certificateTitle;

    @Column(name = "reward_type", nullable = false, length = 48)
    private String rewardType; // PACK_COMPLET, CAPITAL_BONUS, LEADERBOARD_XP_BOOST, DISTINCTION_TITLE, VIP_DESK_PRIVILEGE

    @Column(name = "reward_title", nullable = false, length = 160)
    private String rewardTitle;

    @Column(name = "cash_bonus_amount", nullable = false, precision = 18, scale = 2)
    @Builder.Default
    private BigDecimal cashBonusAmount = BigDecimal.ZERO;

    @Column(name = "xp_bonus_points", nullable = false)
    @Builder.Default
    private Integer xpBonusPoints = 0;

    @Column(name = "honors_title", length = 160)
    private String honorsTitle;

    @Column(name = "vip_privilege_label", length = 200)
    private String vipPrivilegeLabel;

    @Column(name = "admin_note", columnDefinition = "TEXT")
    private String adminNote;

    @Column(name = "granted_by_email", nullable = false, length = 180)
    private String grantedByEmail;

    @CreationTimestamp
    @Column(name = "granted_at", updatable = false)
    private LocalDateTime grantedAt;
}
