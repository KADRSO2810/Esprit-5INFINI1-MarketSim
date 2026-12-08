package com.marketsimulator.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.marketsimulator.dto.SentimentAnalyzeRequest;
import com.marketsimulator.dto.SentimentAnalyzeResponse;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpMethod;
import org.springframework.http.ResponseEntity;
import org.springframework.web.client.RestTemplate;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class AiServiceClientTokenTest {

    @Test
    void sendsInternalTokenHeaderWhenConfigured() {
        RestTemplate restTemplate = mock(RestTemplate.class);
        when(restTemplate.postForEntity(
                eq("https://example-ai.hf.space/predict"),
                any(HttpEntity.class),
                eq(String.class)
        )).thenReturn(ResponseEntity.ok("{\"predictions\":[{\"id\":1,\"y\":0.42}]}"));

        AiServiceClient client = new AiServiceClient(
                restTemplate,
                new ObjectMapper(),
                "https://example-ai.hf.space/",
                "secret-token-xyz"
        );

        Map<Long, Double> preds = client.predict(
                "b64",
                List.of("f1"),
                List.of(Map.of("id", 1L, "features", Map.of("f1", 1.0)))
        );

        assertThat(preds).containsEntry(1L, 0.42);
        ArgumentCaptor<HttpEntity<?>> captor = ArgumentCaptor.forClass(HttpEntity.class);
        verify(restTemplate).postForEntity(
                eq("https://example-ai.hf.space/predict"),
                captor.capture(),
                eq(String.class)
        );
        assertThat(captor.getValue().getHeaders().getFirst(AiServiceClient.INTERNAL_TOKEN_HEADER))
                .isEqualTo("secret-token-xyz");
    }

    @Test
    void omitsInternalTokenHeaderWhenBlankInLocalDev() {
        RestTemplate restTemplate = mock(RestTemplate.class);
        SentimentAnalyzeResponse fakeResponse = new SentimentAnalyzeResponse();
        when(restTemplate.exchange(
                eq("http://localhost:8090/sentiment/analyze"),
                eq(HttpMethod.POST),
                any(HttpEntity.class),
                eq(SentimentAnalyzeResponse.class)
        )).thenReturn(ResponseEntity.ok(fakeResponse));

        AiServiceClient client = new AiServiceClient(
                restTemplate,
                new ObjectMapper(),
                "http://localhost:8090"
        );

        client.analyzeSentiment(new SentimentAnalyzeRequest());

        ArgumentCaptor<HttpEntity<?>> captor = ArgumentCaptor.forClass(HttpEntity.class);
        verify(restTemplate).exchange(
                eq("http://localhost:8090/sentiment/analyze"),
                eq(HttpMethod.POST),
                captor.capture(),
                eq(SentimentAnalyzeResponse.class)
        );
        assertThat(captor.getValue().getHeaders().containsKey(AiServiceClient.INTERNAL_TOKEN_HEADER))
                .isFalse();
    }
}
