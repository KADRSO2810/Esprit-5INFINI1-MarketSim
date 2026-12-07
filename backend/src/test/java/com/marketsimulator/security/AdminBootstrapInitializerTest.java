package com.marketsimulator.security;

import com.marketsimulator.domain.Role;
import com.marketsimulator.domain.User;
import com.marketsimulator.repository.UserRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class AdminBootstrapInitializerTest {

    @Mock
    private UserRepository userRepository;

    private final PasswordEncoder passwordEncoder = new BCryptPasswordEncoder();

    @Test
    @DisplayName("Devrait créer le compte administrateur dédié s'il n'existe pas encore")
    void ensureAdminAccount_whenMissing_shouldCreateDedicatedAdmin() {
        when(userRepository.findByEmail("admin@marketsimulator.com")).thenReturn(Optional.empty());

        AdminBootstrapInitializer initializer = new AdminBootstrapInitializer(
                userRepository, passwordEncoder, " Admin@MarketSimulator.com ", "Admin@MarketSim2026!", true
        );

        initializer.ensureAdminAccount();

        ArgumentCaptor<User> captor = ArgumentCaptor.forClass(User.class);
        verify(userRepository).save(captor.capture());

        User saved = captor.getValue();
        assertThat(saved.getEmail()).isEqualTo("admin@marketsimulator.com");
        assertThat(saved.getRole()).isEqualTo(Role.ADMIN);
        assertThat(passwordEncoder.matches("Admin@MarketSim2026!", saved.getPasswordHash())).isTrue();
    }

    @Test
    @DisplayName("Devrait assurer le rôle ADMIN sans écraser le mot de passe si le compte existe en USER")
    void ensureAdminAccount_whenExistsAsUser_shouldPromoteWithoutResettingPassword() {
        String existingHash = passwordEncoder.encode("CustomAdminSecret!");
        User existing = User.builder()
                .id(1L)
                .email("admin@marketsimulator.com")
                .passwordHash(existingHash)
                .role(Role.USER)
                .build();
        when(userRepository.findByEmail("admin@marketsimulator.com")).thenReturn(Optional.of(existing));

        AdminBootstrapInitializer initializer = new AdminBootstrapInitializer(
                userRepository, passwordEncoder, "admin@marketsimulator.com", "Admin@MarketSim2026!", true
        );

        initializer.ensureAdminAccount();

        verify(userRepository).save(existing);
        assertThat(existing.getRole()).isEqualTo(Role.ADMIN);
        assertThat(existing.getPasswordHash()).isEqualTo(existingHash);
    }

    @Test
    @DisplayName("Devrait rester inactif lorsque le bootstrap admin est désactivé")
    void ensureAdminAccount_whenDisabled_shouldDoNothing() {
        AdminBootstrapInitializer initializer = new AdminBootstrapInitializer(
                userRepository, passwordEncoder, "admin@marketsimulator.com", "Admin@MarketSim2026!", false
        );

        initializer.ensureAdminAccount();

        verifyNoInteractions(userRepository);
    }
}
