package com.marketsimulator.domain;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDateTime;

@Entity
@Table(
        name = "wallet_card_profiles",
        uniqueConstraints = @UniqueConstraint(
                name = "uq_wallet_profile_user_session",
                columnNames = {"user_id", "session_id"}
        )
)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class WalletCardProfile {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Builder.Default
    @Column(name = "session_id", nullable = false)
    private Long sessionId = 0L;

    @Builder.Default
    @Column(name = "cards_initialized", nullable = false)
    private boolean cardsInitialized = true;

    @Column(name = "last_cash_shield_pct", precision = 6, scale = 2)
    private BigDecimal lastCashShieldPct;

    @Column(name = "last_structurer_sync_at")
    private Instant lastStructurerSyncAt;

    @CreationTimestamp
    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at")
    private LocalDateTime updatedAt;
}
