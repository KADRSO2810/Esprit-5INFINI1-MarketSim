package com.marketsimulator.security;

import com.marketsimulator.controller.HealthController;
import org.junit.jupiter.api.Test;
import org.springframework.http.ResponseEntity;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class ProductionSecurityGuardTest {

    private static final String VALID_JWT_SECRET =
            "prod_9f8e7d6c5b4a3210fedcba9876543210aabbccddeeff0011223344556677";

    @Test
    void validatePassesWithStrictProductionSettings() {
        ProductionSecurityGuard guard = new ProductionSecurityGuard(
                VALID_JWT_SECRET,
                false,
                "https://marketsim.pages.dev",
                false,
                "",
                ""
        );

        assertThatCode(guard::validate).doesNotThrowAnyException();
    }

    @Test
    void validateRejectsMissingOrShortJwtSecret() {
        ProductionSecurityGuard shortSecretGuard = new ProductionSecurityGuard(
                "too-short-secret",
                false,
                "https://marketsim.pages.dev",
                false,
                "",
                ""
        );

        assertThatThrownBy(shortSecretGuard::validate)
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("JWT_SECRET");
    }

    @Test
    void validateRejectsDevJwtSecretAndGoogleFallbackAndWildcardCors() {
        ProductionSecurityGuard unsafeGuard = new ProductionSecurityGuard(
                "dev-only-jwt-secret-change-me-in-production-32-chars-minimum",
                true,
                "*",
                true,
                "admin@marketsim.pages.dev",
                "Admin@MarketSim2026!"
        );

        assertThatThrownBy(unsafeGuard::validate)
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("JWT_SECRET")
                .hasMessageContaining("GOOGLE_DEV_FALLBACK_ENABLED")
                .hasMessageContaining("CORS_ALLOWED_ORIGINS")
                .hasMessageContaining("ADMIN_PASSWORD");
    }

    @Test
    void validateAllowsAdminBootstrapWithStrongNonDefaultPassword() {
        ProductionSecurityGuard guard = new ProductionSecurityGuard(
                VALID_JWT_SECRET,
                false,
                "https://marketsim.pages.dev",
                true,
                "admin@marketsim.example",
                "Str0ng!Prod#AdminPass2026"
        );

        assertThatCode(guard::validate).doesNotThrowAnyException();
    }

    @Test
    void healthEndpointReturnsUpWithoutDatabase() {
        HealthController controller = new HealthController();
        ResponseEntity<Map<String, Object>> response = controller.health();

        assertThat(response.getStatusCode().value()).isEqualTo(200);
        assertThat(response.getBody()).containsEntry("status", "UP");
    }

    @Test
    void webSocketConfigExcludesWildcardsAndLocalPatternsInProd() {
        WebSocketConfig wsConfig = new WebSocketConfig();
        ReflectionTestUtils.setField(wsConfig, "allowedOrigins", "https://marketsim.pages.dev, *");
        ReflectionTestUtils.setField(wsConfig, "allowLocalCorsPatterns", false);

        String[] patterns = wsConfig.resolveAllowedOriginPatterns();
        assertThat(patterns).containsExactly("https://marketsim.pages.dev");
    }
}
