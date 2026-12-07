package com.marketsimulator.service.assistant;

import com.marketsimulator.domain.Role;
import com.marketsimulator.domain.User;
import com.marketsimulator.dto.assistant.AssistantDtos.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;

class MarketSimCopilotServiceTest {

    private MarketSimCopilotService copilot;
    private User trader;

    @BeforeEach
    void setUp() {
        trader = User.builder()
                .id(7L)
                .email("aziz@marketsim.local")
                .pseudo("aziz_trader")
                .role(Role.USER)
                .build();

        copilot = new MarketSimCopilotService() {
            @Override
            protected Optional<QuoteCardDto> fetchFinnhubRestQuote(String symbol, String displayName) {
                return switch (symbol) {
                    case "AAPL" -> Optional.of(QuoteCardDto.builder()
                            .symbol("AAPL")
                            .displayName("Apple Inc.")
                            .price(new BigDecimal("228.50"))
                            .changePct(new BigDecimal("1.42"))
                            .previousClose(new BigDecimal("225.30"))
                            .source("FINNHUB LIVE")
                            .assetClass("EQUITY")
                            .currency("USD")
                            .build());
                    case "NVDA" -> Optional.of(QuoteCardDto.builder()
                            .symbol("NVDA")
                            .displayName("NVIDIA Corp.")
                            .price(new BigDecimal("138.20"))
                            .changePct(new BigDecimal("2.85"))
                            .previousClose(new BigDecimal("134.37"))
                            .source("FINNHUB LIVE")
                            .assetClass("EQUITY")
                            .currency("USD")
                            .build());
                    default -> Optional.empty();
                };
            }
        };
    }

    @Test
    void resolvesSevereAzertyTyposForAppleLiveQuote() {
        AssistantChatResponse resp = copilot.chat(trader, AssistantChatRequest.builder()
                .message("prix d'uen zction zpple mzintenznt")
                .build());

        assertEquals("LIVE_QUOTE", resp.getCategory());
        assertFalse(resp.isSuggestReclamation());
        assertEquals(1, resp.getQuoteCards().size());
        assertEquals("AAPL", resp.getQuoteCards().get(0).getSymbol());
        assertEquals(new BigDecimal("228.50"), resp.getQuoteCards().get(0).getPrice());
        assertTrue(resp.getReply().contains("Apple Inc."));
        assertTrue(resp.getReply().contains("228.50"));
    }

    @Test
    void computesEstimatedTradeCostWhenQuantityIsProvided() {
        AssistantChatResponse resp = copilot.chat(trader, AssistantChatRequest.builder()
                .message("combien coutent 10 actions apple ?")
                .build());

        assertEquals("LIVE_QUOTE", resp.getCategory());
        assertTrue(resp.getReply().contains("2,285.00"));
    }

    @Test
    void answersFinanceConceptsAndMathCalculations() {
        AssistantChatResponse rsi = copilot.chat(trader, AssistantChatRequest.builder()
                .message("c'est quoi le RSI ?")
                .build());
        assertEquals("FINANCE_QA", rsi.getCategory());
        assertTrue(rsi.getReply().contains("Relative Strength Index"));
        assertFalse(rsi.isSuggestReclamation());

        AssistantChatResponse calc = copilot.chat(trader, AssistantChatRequest.builder()
                .message("combien je gagne si ca passe de 100 a 135 ?")
                .build());
        assertEquals("CALCULATOR", calc.getCategory());
        assertTrue(calc.getReply().contains("+35.00%"));
    }

    @Test
    void escalatesOnlyOnActualProblemsOrComplaints() {
        AssistantChatResponse problem = copilot.chat(trader, AssistantChatRequest.builder()
                .message("j'ai un bug technique et je veux contacter l'admin")
                .build());

        assertEquals("PROBLEM_ESCALATION", problem.getCategory());
        assertTrue(problem.isSuggestReclamation());
    }
}
