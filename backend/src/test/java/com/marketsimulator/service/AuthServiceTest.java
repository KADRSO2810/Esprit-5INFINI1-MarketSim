package com.marketsimulator.service;

import com.marketsimulator.domain.Role;
import com.marketsimulator.domain.User;
import com.marketsimulator.dto.LoginRequest;
import com.marketsimulator.dto.LoginResponse;
import com.marketsimulator.dto.RegisterRequest;
import com.marketsimulator.dto.RegisterResponse;
import com.marketsimulator.exception.EmailAlreadyExistsException;
import com.marketsimulator.repository.UserRepository;
import com.marketsimulator.security.JwtTokenProvider;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.nio.charset.StandardCharsets;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class AuthServiceTest {

    private static final String JWT_SECRET = "4c69b2d887e5f1a92e10c73294c6b840e34b9d09a25ef14c995f3b728d1c92ea";

    @Mock
    private UserRepository userRepository;

    @Mock
    private AuthenticationManager authenticationManager;

    private PasswordEncoder passwordEncoder;
    private JwtTokenProvider jwtTokenProvider;
    private AuthService authService;

    @BeforeEach
    void setUp() {
        passwordEncoder = new BCryptPasswordEncoder();
        jwtTokenProvider = new JwtTokenProvider(JWT_SECRET, 3600000L);
        authService = new AuthService(userRepository, passwordEncoder, jwtTokenProvider, authenticationManager);
    }

    @Test
    @DisplayName("L'inscription publique doit toujours attribuer le rôle USER (jamais ADMIN)")
    void register_shouldAlwaysAssignUserRole_neverAdmin() {
        RegisterRequest request = new RegisterRequest("  Nouveau.Trader@Esprit.TN ", "SecurePass123!");
        when(userRepository.existsByEmail("nouveau.trader@esprit.tn")).thenReturn(false);
        when(userRepository.save(any(User.class))).thenAnswer(inv -> {
            User u = inv.getArgument(0);
            u.setId(10L);
            return u;
        });

        RegisterResponse response = authService.register(request);

        ArgumentCaptor<User> userCaptor = ArgumentCaptor.forClass(User.class);
        verify(userRepository).save(userCaptor.capture());

        User saved = userCaptor.getValue();
        assertThat(saved.getEmail()).isEqualTo("nouveau.trader@esprit.tn");
        assertThat(saved.getRole()).isEqualTo(Role.USER);
        assertThat(passwordEncoder.matches("SecurePass123!", saved.getPasswordHash())).isTrue();

        assertThat(response.getId()).isEqualTo(10L);
        assertThat(response.getEmail()).isEqualTo("nouveau.trader@esprit.tn");
        assertThat(response.getRole()).isEqualTo(Role.USER);
    }

    @Test
    @DisplayName("L'inscription publique doit rejeter un email déjà utilisé après normalisation")
    void register_shouldRejectDuplicateEmail() {
        when(userRepository.existsByEmail("trader@market.local")).thenReturn(true);

        RegisterRequest request = new RegisterRequest(" Trader@Market.Local ", "Password123!");
        assertThatThrownBy(() -> authService.register(request))
                .isInstanceOf(EmailAlreadyExistsException.class);

        verify(userRepository, never()).save(any());
    }

    @Test
    @DisplayName("La connexion d'un compte inscrit doit émettre un JWT avec le rôle USER uniquement")
    void login_forRegisteredUser_shouldGenerateJwtWithUserClaim() {
        User registeredUser = User.builder()
                .id(15L)
                .email("trader@market.local")
                .passwordHash(passwordEncoder.encode("Password123!"))
                .role(Role.USER)
                .build();

        when(authenticationManager.authenticate(any(UsernamePasswordAuthenticationToken.class)))
                .thenReturn(new UsernamePasswordAuthenticationToken("trader@market.local", null));
        when(userRepository.findByEmail("trader@market.local")).thenReturn(Optional.of(registeredUser));

        LoginResponse response = authService.login(new LoginRequest(" Trader@Market.Local ", "Password123!"));

        assertThat(response.getTokenType()).isEqualTo("Bearer");
        assertThat(jwtTokenProvider.validateToken(response.getAccessToken())).isTrue();
        assertThat(jwtTokenProvider.getEmailFromToken(response.getAccessToken())).isEqualTo("trader@market.local");

        Claims claims = Jwts.parser()
                .verifyWith(Keys.hmacShaKeyFor(JWT_SECRET.getBytes(StandardCharsets.UTF_8)))
                .build()
                .parseSignedClaims(response.getAccessToken())
                .getPayload();
        assertThat(claims.get("role", String.class)).isEqualTo("USER");
    }
}
