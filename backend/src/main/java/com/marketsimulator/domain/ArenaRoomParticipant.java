package com.marketsimulator.domain;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Entity
@Table(name = "arena_room_participants",
        uniqueConstraints = @UniqueConstraint(name = "uq_arena_room_part", columnNames = {"room_id", "participant_key"}))
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ArenaRoomParticipant {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "room_id", nullable = false)
    private Long roomId;

    @Column(name = "participant_key", nullable = false, length = 64)
    private String participantKey;

    @Column(name = "user_id")
    private Long userId;

    @Column(name = "display_name", nullable = false, length = 96)
    private String displayName;

    @Column(name = "is_ai_bot", nullable = false)
    @Builder.Default
    private Boolean isAiBot = false;

    @Column(name = "bot_style", length = 32)
    private String botStyle;

    @Column(name = "is_game_master", nullable = false)
    @Builder.Default
    private Boolean isGameMaster = false;

    @Column(name = "cash_balance", nullable = false, precision = 15, scale = 2)
    @Builder.Default
    private BigDecimal cashBalance = new BigDecimal("100000.00");

    @Column(nullable = false, precision = 15, scale = 2)
    @Builder.Default
    private BigDecimal equity = new BigDecimal("100000.00");

    @Column(name = "peak_equity", nullable = false, precision = 15, scale = 2)
    @Builder.Default
    private BigDecimal peakEquity = new BigDecimal("100000.00");

    @Column(name = "realized_pnl", nullable = false, precision = 15, scale = 2)
    @Builder.Default
    private BigDecimal realizedPnl = BigDecimal.ZERO;

    @Column(name = "max_drawdown_pct", nullable = false, precision = 8, scale = 4)
    @Builder.Default
    private BigDecimal maxDrawdownPct = BigDecimal.ZERO;

    @Column(name = "actions_count", nullable = false)
    @Builder.Default
    private Integer actionsCount = 0;

    @Column(name = "futures_count", nullable = false)
    @Builder.Default
    private Integer futuresCount = 0;

    @Column(nullable = false)
    @Builder.Default
    private Integer score = 0;

    @Lob
    @Column(name = "positions_json", nullable = false, columnDefinition = "LONGTEXT")
    @Builder.Default
    private String positionsJson = "{}";

    @Lob
    @Column(name = "futures_json", nullable = false, columnDefinition = "LONGTEXT")
    @Builder.Default
    private String futuresJson = "[]";

    @Lob
    @Column(name = "trades_json", nullable = false, columnDefinition = "LONGTEXT")
    @Builder.Default
    private String tradesJson = "[]";

    @Lob
    @Column(name = "equity_curve_json", nullable = false, columnDefinition = "LONGTEXT")
    @Builder.Default
    private String equityCurveJson = "[]";

    @CreationTimestamp
    @Column(name = "joined_at", updatable = false)
    private LocalDateTime joinedAt;
}
