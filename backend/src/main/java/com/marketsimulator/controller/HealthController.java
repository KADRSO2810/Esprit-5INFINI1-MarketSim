package com.marketsimulator.controller;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.Map;

/**
 * Endpoint de santé minimaliste public (sans accès base de données)
 * utilisé pour le HEALTHCHECK Docker et le réveil / monitoring gratuit (Render / UptimeRobot).
 */
@RestController
@RequestMapping("/api")
public class HealthController {

    @GetMapping("/health")
    public ResponseEntity<Map<String, Object>> health() {
        return ResponseEntity.ok(Map.of(
                "status", "UP",
                "service", "market-simulator-backend",
                "timestamp", Instant.now().toString()
        ));
    }
}
