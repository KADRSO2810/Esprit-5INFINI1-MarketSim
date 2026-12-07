package com.marketsimulator.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.marketsimulator.domain.Role;
import com.marketsimulator.dto.RegisterRequest;
import com.marketsimulator.dto.RegisterResponse;
import com.marketsimulator.dto.UserResponse;
import com.marketsimulator.repository.*;
import com.marketsimulator.security.CustomUserDetailsService;
import com.marketsimulator.security.JwtAuthenticationEntryPoint;
import com.marketsimulator.security.JwtTokenProvider;
import com.marketsimulator.security.SecurityConfig;
import com.marketsimulator.service.AuthService;
import com.marketsimulator.service.UserService;
import com.marketsimulator.service.challenge.CustomChallengeService;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.userdetails.User;
import org.springframework.test.web.servlet.MockMvc;

import java.util.List;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = {
        AuthController.class,
        UserController.class,
        AdminPlatformController.class,
        CustomChallengeController.class
})
@Import({SecurityConfig.class, JwtAuthenticationEntryPoint.class, JwtTokenProvider.class})
class AuthControllerSecurityTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private JwtTokenProvider jwtTokenProvider;

    @MockBean private AuthService authService;
    @MockBean private UserService userService;
    @MockBean private CustomChallengeService customChallengeService;
    @MockBean private CustomUserDetailsService userDetailsService;

    @MockBean private UserRepository userRepository;
    @MockBean private PortfolioRepository portfolioRepository;
    @MockBean private TradeRepository tradeRepository;
    @MockBean private StressRunRepository stressRunRepository;
    @MockBean private QuizAttemptRepository quizAttemptRepository;
    @MockBean private StressModelRepository stressModelRepository;

    @Test
    @DisplayName("POST /api/auth/register doit être accessible publiquement et retourner le rôle USER")
    void registerEndpoint_shouldReturn201WithUserRole() throws Exception {
        when(authService.register(any(RegisterRequest.class)))
                .thenReturn(RegisterResponse.builder()
                        .id(42L)
                        .email("trader@market.local")
                        .role(Role.USER)
                        .build());

        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new RegisterRequest("trader@market.local", "Password123!"))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.email").value("trader@market.local"))
                .andExpect(jsonPath("$.role").value("USER"));
    }

    @Test
    @DisplayName("Un utilisateur inscrit (rôle USER) ne doit pas accéder aux endpoints d'administration (403)")
    void userJwt_shouldAccessMeAsUser_andReceive403OnAdminEndpoints() throws Exception {
        String email = "trader@market.local";
        String userJwt = jwtTokenProvider.generateToken(email, "USER");

        when(userDetailsService.loadUserByUsername(email)).thenReturn(
                new User(email, "hashed", List.of(new SimpleGrantedAuthority("ROLE_USER")))
        );
        when(userService.getCurrentUser(email)).thenReturn(
                UserResponse.builder().id(42L).email(email).role(Role.USER).build()
        );

        mockMvc.perform(get("/api/me").header("Authorization", "Bearer " + userJwt))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.role").value("USER"));

        mockMvc.perform(get("/api/admin/platform/overview").header("Authorization", "Bearer " + userJwt))
                .andExpect(status().isForbidden());

        mockMvc.perform(post("/api/challenges/admin/create")
                        .header("Authorization", "Bearer " + userJwt)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("Le compte administrateur dédié (rôle ADMIN) doit accéder à la supervision /api/admin/** (200)")
    void adminJwt_shouldAccessAdminPlatformOverview() throws Exception {
        String adminEmail = "admin@marketsimulator.com";
        String adminJwt = jwtTokenProvider.generateToken(adminEmail, "ADMIN");

        when(userDetailsService.loadUserByUsername(adminEmail)).thenReturn(
                new User(adminEmail, "hashed", List.of(new SimpleGrantedAuthority("ROLE_ADMIN")))
        );

        mockMvc.perform(get("/api/admin/platform/overview").header("Authorization", "Bearer " + adminJwt))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.serviceHealth").exists());
    }
}
