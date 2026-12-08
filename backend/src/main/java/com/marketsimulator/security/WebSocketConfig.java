package com.marketsimulator.security;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.messaging.simp.config.MessageBrokerRegistry;
import org.springframework.web.socket.config.annotation.EnableWebSocketMessageBroker;
import org.springframework.web.socket.config.annotation.StompEndpointRegistry;
import org.springframework.web.socket.config.annotation.WebSocketMessageBrokerConfigurer;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

@Configuration
@EnableWebSocketMessageBroker
public class WebSocketConfig implements WebSocketMessageBrokerConfigurer {

    @Value("${app.cors.allowed-origins:http://localhost:5173}")
    private String allowedOrigins;

    @Value("${app.cors.allow-local-patterns:true}")
    private boolean allowLocalCorsPatterns;

    @Override
    public void configureMessageBroker(MessageBrokerRegistry config) {
        // Préfixe pour la diffusion des messages vers les abonnés (ex: /topic/quotes)
        config.enableSimpleBroker("/topic");
        // Préfixe pour les messages entrants adressés aux @MessageMapping de l'application
        config.setApplicationDestinationPrefixes("/app");
    }

    @Override
    public void registerStompEndpoints(StompEndpointRegistry registry) {
        String[] origins = resolveAllowedOriginPatterns();

        // Endpoint standard STOMP WebSocket (sans wildcard '*' en production)
        registry.addEndpoint("/ws")
                .setAllowedOriginPatterns(origins);

        // Fallback SockJS si un navigateur ne supporte pas WebSocket natif
        registry.addEndpoint("/ws")
                .setAllowedOriginPatterns(origins)
                .withSockJS();
    }

    String[] resolveAllowedOriginPatterns() {
        List<String> patterns = new ArrayList<>();
        if (allowedOrigins != null && !allowedOrigins.isBlank()) {
            Arrays.stream(allowedOrigins.split(","))
                    .map(String::trim)
                    .filter(s -> !s.isEmpty() && !s.equals("*"))
                    .forEach(patterns::add);
        }
        if (allowLocalCorsPatterns) {
            patterns.addAll(List.of(
                    "http://localhost:*",
                    "http://127.0.0.1:*",
                    "http://10.*:*",
                    "http://192.168.*:*",
                    "http://172.1*.*:*",
                    "http://172.2*.*:*",
                    "http://172.3*.*:*"
            ));
        }
        return patterns.toArray(String[]::new);
    }
}
