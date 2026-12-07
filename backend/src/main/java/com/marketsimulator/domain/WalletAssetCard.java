package com.marketsimulator.domain;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Entity
@Table(
        name = "wallet_asset_cards",
        uniqueConstraints = @UniqueConstraint(
                name = "uq_wallet_card_user_session_class",
                columnNames = {"user_id", "session_id", "asset_class"}
        )
)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class WalletAssetCard {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Builder.Default
    @Column(name = "session_id", nullable = false)
    private Long sessionId = 0L;

    @Enumerated(EnumType.STRING)
    @Column(name = "asset_class", nullable = false, length = 32)
    private AssetClass assetClass;

    @Column(name = "card_label", nullable = false, length = 80)
    private String cardLabel;

    @Builder.Default
    @Column(name = "card_theme", nullable = false, length = 32)
    private String cardTheme = "obsidian";

    @Column(name = "last4", nullable = false, length = 4)
    private String last4;

    @Builder.Default
    @Column(name = "allocated_cash", nullable = false, precision = 19, scale = 2)
    private BigDecimal allocatedCash = BigDecimal.ZERO;

    @Column(name = "structurer_target_pct", precision = 6, scale = 2)
    private BigDecimal structurerTargetPct;

    @CreationTimestamp
    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at")
    private LocalDateTime updatedAt;
}
