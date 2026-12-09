package com.marketsimulator.security;

import com.marketsimulator.domain.Role;
import com.marketsimulator.domain.User;
import jakarta.servlet.FilterChain;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

class JwtModerationFilterTest {

    private JwtTokenProvider jwtTokenProvider;
    private CustomUserDetailsService userDetailsService;
    private JwtAuthenticationFilter filter;

    @BeforeEach
    void setUp() {
        jwtTokenProvider = new JwtTokenProvider(
                "test-secret-key-for-unit-tests-must-be-at-least-32-bytes-long",
                86400000L
        );
        userDetailsService = mock(CustomUserDetailsService.class);
        filter = new JwtAuthenticationFilter(jwtTokenProvider, userDetailsService);
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    @Test
    @DisplayName("Devrait rejeter immédiatement (401 SESSION_KICKED) un JWT émis avant un Kick Admin")
    void shouldRejectKickedJwtWith401() throws Exception {
        String oldToken = jwtTokenProvider.generateToken("trader@test.com", "USER", 0);
        User kickedUser = User.builder()
                .id(5L)
                .email("trader@test.com")
                .passwordHash("hash")
                .role(Role.USER)
                .banned(false)
                .tokenVersion(1) // Incrémenté par Admin Kick
                .build();
        when(userDetailsService.loadUserByUsername("trader@test.com"))
                .thenReturn(new AuthenticatedUserDetails(kickedUser, List.of(new SimpleGrantedAuthority("ROLE_USER"))));

        MockHttpServletRequest req = new MockHttpServletRequest("GET", "/api/me");
        req.addHeader("Authorization", "Bearer " + oldToken);
        MockHttpServletResponse res = new MockHttpServletResponse();
        FilterChain chain = mock(FilterChain.class);

        filter.doFilterInternal(req, res, chain);

        assertThat(res.getStatus()).isEqualTo(401);
        assertThat(res.getContentAsString()).contains("SESSION_KICKED");
        verifyNoInteractions(chain);
    }

    @Test
    @DisplayName("Devrait rejeter immédiatement (403 ACCOUNT_BANNED) un JWT d'un compte banni")
    void shouldRejectBannedJwtWith403() throws Exception {
        String token = jwtTokenProvider.generateToken("banned@test.com", "USER", 1);
        User bannedUser = User.builder()
                .id(6L)
                .email("banned@test.com")
                .passwordHash("hash")
                .role(Role.USER)
                .banned(true)
                .banReason("Manipulation abusive")
                .tokenVersion(1)
                .build();
        when(userDetailsService.loadUserByUsername("banned@test.com"))
                .thenReturn(new AuthenticatedUserDetails(bannedUser, List.of(new SimpleGrantedAuthority("ROLE_USER"))));

        MockHttpServletRequest req = new MockHttpServletRequest("GET", "/api/me");
        req.addHeader("Authorization", "Bearer " + token);
        MockHttpServletResponse res = new MockHttpServletResponse();
        FilterChain chain = mock(FilterChain.class);

        filter.doFilterInternal(req, res, chain);

        assertThat(res.getStatus()).isEqualTo(403);
        assertThat(res.getContentAsString()).contains("ACCOUNT_BANNED").contains("Manipulation abusive");
        verifyNoInteractions(chain);
    }

    @Test
    @DisplayName("Devrait accepter un nouveau JWT après reconnexion suite à un Kick")
    void shouldAcceptFreshJwtAfterKick() throws Exception {
        String freshToken = jwtTokenProvider.generateToken("trader@test.com", "USER", 1);
        User activeUser = User.builder()
                .id(5L)
                .email("trader@test.com")
                .passwordHash("hash")
                .role(Role.USER)
                .banned(false)
                .tokenVersion(1)
                .build();
        when(userDetailsService.loadUserByUsername("trader@test.com"))
                .thenReturn(new AuthenticatedUserDetails(activeUser, List.of(new SimpleGrantedAuthority("ROLE_USER"))));

        MockHttpServletRequest req = new MockHttpServletRequest("GET", "/api/me");
        req.addHeader("Authorization", "Bearer " + freshToken);
        MockHttpServletResponse res = new MockHttpServletResponse();
        FilterChain chain = mock(FilterChain.class);

        filter.doFilterInternal(req, res, chain);

        assertThat(res.getStatus()).isEqualTo(200);
        assertThat(SecurityContextHolder.getContext().getAuthentication()).isNotNull();
        verify(chain).doFilter(req, res);
    }
}
