package com.marketsimulator.domain;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;

import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;

@Entity
@Table(name = "users")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class User {

    private static final DateTimeFormatter BAN_DATE_FMT = DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm");

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true)
    private String email;

    @Column(nullable = false, unique = true, length = 40)
    private String pseudo;

    @Column(name = "password_hash", nullable = false)
    private String passwordHash;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 50)
    @Builder.Default
    private Role role = Role.USER;

    @Column(name = "email_verified", nullable = false)
    @Builder.Default
    private Boolean emailVerified = Boolean.TRUE;

    @Column(name = "auth_provider", nullable = false, length = 24)
    @Builder.Default
    private String authProvider = "LOCAL";

    @Column(name = "google_sub", unique = true, length = 128)
    private String googleSub;

    @Column(name = "banned", nullable = false)
    @Builder.Default
    private Boolean banned = Boolean.FALSE;

    @Column(name = "banned_at")
    private LocalDateTime bannedAt;

    @Column(name = "banned_until")
    private LocalDateTime bannedUntil;

    @Column(name = "ban_reason", length = 500)
    private String banReason;

    @Column(name = "banned_by_email", length = 255)
    private String bannedByEmail;

    @Column(name = "token_version", nullable = false)
    @Builder.Default
    private Integer tokenVersion = 0;

    @Column(name = "last_kicked_at")
    private LocalDateTime lastKickedAt;

    @Column(name = "last_kick_reason", length = 500)
    private String lastKickReason;

    @CreationTimestamp
    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;

    public int safeTokenVersion() {
        return tokenVersion != null ? tokenVersion : 0;
    }

    public boolean isCurrentlyBanned() {
        if (!Boolean.TRUE.equals(banned)) {
            return false;
        }
        return bannedUntil == null || bannedUntil.isAfter(LocalDateTime.now());
    }

    public String buildBanNoticeMessage() {
        StringBuilder sb = new StringBuilder("Votre compte MarketSim a été suspendu par un administrateur.");
        if (banReason != null && !banReason.isBlank()) {
            sb.append(" Motif : ").append(banReason.trim()).append(".");
        }
        if (bannedUntil != null) {
            sb.append(" Fin de suspension : ").append(bannedUntil.format(BAN_DATE_FMT)).append(".");
        } else {
            sb.append(" Suspension permanente.");
        }
        return sb.toString();
    }
}
