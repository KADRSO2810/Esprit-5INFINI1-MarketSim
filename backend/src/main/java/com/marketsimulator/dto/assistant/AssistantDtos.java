package com.marketsimulator.dto.assistant;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.util.List;

public final class AssistantDtos {

    private AssistantDtos() {}

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class ChatTurn {
        private String role; // user | bot
        private String text;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class AssistantChatRequest {
        private String message;
        private List<ChatTurn> history;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class QuoteCardDto {
        private String symbol;
        private String displayName;
        private BigDecimal price;
        private BigDecimal changePct;
        private BigDecimal previousClose;
        private String source;
        private String assetClass;
        private String currency;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class AssistantActionDto {
        private String label;
        private String to;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class AssistantChatResponse {
        private String reply;
        private String category; // LIVE_QUOTE, PORTFOLIO, MARKET_OVERVIEW, NEWS, ACADEMY, FINANCE_QA, CALCULATOR, APP_GUIDE, PROBLEM_ESCALATION, LLM_COPILOT, GENERAL
        private List<QuoteCardDto> quoteCards;
        private List<AssistantActionDto> actions;
        private boolean suggestReclamation;
        private String escalationSeed;
        private String poweredBy;
    }
}
