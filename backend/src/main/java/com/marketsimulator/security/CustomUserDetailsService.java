package com.marketsimulator.security;

import com.marketsimulator.domain.User;
import com.marketsimulator.repository.UserRepository;
import com.marketsimulator.util.TtlCache;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.util.Collections;
import java.util.Locale;

@Service
@RequiredArgsConstructor
public class CustomUserDetailsService implements UserDetailsService {

    private final UserRepository userRepository;

    /**
     * Cache court (30 s) évitant un aller-retour TLS vers TiDB Cloud sur CHAQUE requête HTTP JWT.
     * Invalidé immédiatement par evictUser(...) lors d'un Kick, Ban, Unban, changement de rôle ou de mot de passe.
     */
    private final TtlCache<String, AuthenticatedUserDetails> userCache =
            new TtlCache<>(500, Duration.ofSeconds(30));

    @Override
    public UserDetails loadUserByUsername(String email) throws UsernameNotFoundException {
        String key = normalizeKey(email);
        if (key != null) {
            AuthenticatedUserDetails cached = userCache.getIfPresent(key);
            if (cached != null) {
                return cached;
            }
        }

        User user = userRepository.findByEmail(email)
                .orElseThrow(() -> new UsernameNotFoundException("Utilisateur non trouvé avec l'email : " + email));

        AuthenticatedUserDetails details = new AuthenticatedUserDetails(
                user,
                Collections.singletonList(new SimpleGrantedAuthority("ROLE_" + user.getRole().name()))
        );
        if (key != null) {
            userCache.put(key, details);
        }
        return details;
    }

    public void evictUser(String email) {
        String key = normalizeKey(email);
        if (key != null) {
            userCache.invalidate(key);
        }
    }

    public void evictAll() {
        userCache.invalidateAll();
    }

    private String normalizeKey(String email) {
        if (email == null || email.isBlank()) return null;
        return email.trim().toLowerCase(Locale.ROOT);
    }
}
