package com.marketsimulator.domain;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Entity
@Table(name = "arena_game_rooms")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ArenaGameRoom {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "room_code", nullable = false, unique = true, length = 16)
    private String roomCode;

    @Column(nullable = false, length = 128)
    private String title;

    @Column(name = "preset_id", length = 64)
    private String presetId;

    @Column(name = "session_index", nullable = false)
    @Builder.Default
    private Integer sessionIndex = 1;

    @Column(name = "host_user_id", nullable = false)
    private Long hostUserId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 32)
    @Builder.Default
    private ArenaRoomStatus status = ArenaRoomStatus.LOBBY;

    @Column(name = "start_date", nullable = false, length = 16)
    private String startDate;

    @Column(name = "end_date", nullable = false, length = 16)
    private String endDate;

    @Column(name = "active_timeframe", nullable = false, length = 8)
    @Builder.Default
    private String activeTimeframe = "1D";

    @Column(name = "current_step", nullable = false)
    @Builder.Default
    private Integer currentStep = 30;

    @Column(name = "total_steps", nullable = false)
    @Builder.Default
    private Integer totalSteps = 120;

    @Column(name = "current_epoch_sec", nullable = false)
    @Builder.Default
    private Long currentEpochSec = 0L;

    @Column(name = "initial_capital", nullable = false, precision = 15, scale = 2)
    @Builder.Default
    private BigDecimal initialCapital = new BigDecimal("100000.00");

    @Column(name = "max_leverage", nullable = false)
    @Builder.Default
    private Integer maxLeverage = 5;

    @Column(name = "playback_speed", nullable = false)
    @Builder.Default
    private Integer playbackSpeed = 1;

    @Column(name = "auto_play", nullable = false)
    @Builder.Default
    private Boolean autoPlay = false;

    @Column(name = "last_tick_at")
    private Long lastTickAt;

    @Column(name = "futures_enabled", nullable = false)
    @Builder.Default
    private Boolean futuresEnabled = true;

    @Column(name = "orders_frozen", nullable = false)
    @Builder.Default
    private Boolean ordersFrozen = false;

    @Column(name = "include_ai_bots", nullable = false)
    @Builder.Default
    private Boolean includeAiBots = true;

    @Lob
    @Column(name = "assets_json", nullable = false, columnDefinition = "LONGTEXT")
    @Builder.Default
    private String assetsJson = "[]";

    @Lob
    @Column(name = "events_log_json", nullable = false, columnDefinition = "LONGTEXT")
    @Builder.Default
    private String eventsLogJson = "[]";

    @Lob
    @Column(name = "futures_calls_json", nullable = false, columnDefinition = "LONGTEXT")
    @Builder.Default
    private String futuresCallsJson = "[]";

    @CreationTimestamp
    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;

    @Column(name = "updated_at")
    private LocalDateTime updatedAt;
}
