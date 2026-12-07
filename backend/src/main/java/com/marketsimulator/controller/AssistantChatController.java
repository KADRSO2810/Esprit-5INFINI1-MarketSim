package com.marketsimulator.controller;

import com.marketsimulator.domain.User;
import com.marketsimulator.dto.assistant.AssistantDtos.*;
import com.marketsimulator.repository.UserRepository;
import com.marketsimulator.service.assistant.MarketSimCopilotService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/assistant")
@RequiredArgsConstructor
@Tag(name = "Assistant IA MarketSim", description = "Copilote intelligent temps réel : prix actions/cryptos, portefeuille, news, concepts finance/quant, calculs et escalade réclamation Admin")
@SecurityRequirement(name = "BearerAuth")
public class AssistantChatController {

    private final MarketSimCopilotService copilotService;
    private final UserRepository userRepository;

    @Operation(summary = "Poser n'importe quelle question au Copilote IA MarketSim")
    @PostMapping("/chat")
    public ResponseEntity<AssistantChatResponse> chat(
            @AuthenticationPrincipal UserDetails userDetails,
            @RequestBody AssistantChatRequest request) {
        User user = userDetails != null
                ? userRepository.findByEmail(userDetails.getUsername()).orElse(null)
                : null;
        return ResponseEntity.ok(copilotService.chat(user, request));
    }
}
