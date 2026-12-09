package com.marketsimulator.security;

import com.marketsimulator.domain.User;
import lombok.Getter;
import org.springframework.security.core.GrantedAuthority;

import java.time.LocalDateTime;
import java.util.Collection;

/**
 * Détails utilisateur enrichis pour le contrôle temps réel des comptes bannis
 * et des sessions révoquées (Kick) dans {@link JwtAuthenticationFilter}.
 */
@Getter
public class AuthenticatedUserDetails extends org.springframework.security.core.userdetails.User {

    private final Long userId;
    private final boolean bannedFlag;
    private final LocalDateTime bannedUntil;
    private final String banMessage;
    private final int tokenVersion;

    public AuthenticatedUserDetails(User user, Collection<? extends GrantedAuthority> authorities) {
        super(user.getEmail(), user.getPasswordHash(), authorities);
        this.userId = user.getId();
        this.bannedFlag = Boolean.TRUE.equals(user.getBanned());
        this.bannedUntil = user.getBannedUntil();
        this.banMessage = user.buildBanNoticeMessage();
        this.tokenVersion = user.safeTokenVersion();
    }

    public boolean isCurrentlyBanned() {
        if (!bannedFlag) {
            return false;
        }
        return bannedUntil == null || bannedUntil.isAfter(LocalDateTime.now());
    }
}
