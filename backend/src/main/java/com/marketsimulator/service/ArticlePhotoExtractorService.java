package com.marketsimulator.service;

import com.marketsimulator.dto.FinnhubNewsItemDto;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Resolves authentic press photography directly attached to news articles
 * (either direct wire image URLs or HTML OpenGraph og:image / twitter:image metadata),
 * strictly refusing publisher logos and never returning AI-generated placeholders.
 */
@Service
@Slf4j
public class ArticlePhotoExtractorService {

    private static final int MAX_HTML_BYTES = 98_304; // 96 KB head scan
    private static final Duration CONNECT_TIMEOUT = Duration.ofMillis(2000);
    private static final Duration REQUEST_TIMEOUT = Duration.ofMillis(2600);

    private static final List<Pattern> META_IMAGE_PATTERNS = List.of(
            Pattern.compile("(?is)<meta[^>]+property=[\"'](?:og:image:secure_url|og:image)[\"'][^>]+content=[\"']([^\"']+)[\"']"),
            Pattern.compile("(?is)<meta[^>]+content=[\"']([^\"']+)[\"'][^>]+property=[\"'](?:og:image:secure_url|og:image)[\"']"),
            Pattern.compile("(?is)<meta[^>]+name=[\"']twitter:image(?::src)?[\"'][^>]+content=[\"']([^\"']+)[\"']"),
            Pattern.compile("(?is)<meta[^>]+content=[\"']([^\"']+)[\"'][^>]+name=[\"']twitter:image(?::src)?[\"']")
    );

    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(CONNECT_TIMEOUT)
            .followRedirects(HttpClient.Redirect.NORMAL)
            .build();

    private final Map<String, Optional<String>> photoCache = new ConcurrentHashMap<>();

    /**
     * Resolves an authentic photo URL for a single wire item without using generated artwork.
     */
    public String resolveRealPhotoUrl(String wireImageUrl, String articleUrl) {
        if (NewspaperTextSanitizer.isValidRealPhotoUrl(wireImageUrl)) {
            return wireImageUrl.trim();
        }
        if (articleUrl == null || articleUrl.isBlank()) {
            return null;
        }
        String trimmedUrl = articleUrl.trim();
        if (!(trimmedUrl.startsWith("https://") || trimmedUrl.startsWith("http://"))) {
            return null;
        }

        if (photoCache.size() > 1200) {
            photoCache.clear();
        }

        Optional<String> cached = photoCache.computeIfAbsent(trimmedUrl, this::fetchOpenGraphPhoto);
        return cached.orElse(null);
    }

    /**
     * Enriches top candidate wires missing real photos in parallel (bounded total wait <= 4s).
     */
    public void resolvePhotosInParallel(List<FinnhubNewsItemDto> candidates, int maxToProbe) {
        if (candidates == null || candidates.isEmpty() || maxToProbe <= 0) {
            return;
        }
        List<FinnhubNewsItemDto> needExtraction = candidates.stream()
                .filter(c -> c != null && !NewspaperTextSanitizer.isValidRealPhotoUrl(c.getImage()))
                .filter(c -> c.getUrl() != null && (c.getUrl().startsWith("https://") || c.getUrl().startsWith("http://")))
                .limit(maxToProbe)
                .toList();

        if (needExtraction.isEmpty()) {
            return;
        }

        ExecutorService pool = Executors.newFixedThreadPool(Math.min(6, needExtraction.size()));
        try {
            List<Future<?>> futures = needExtraction.stream()
                    .map(item -> pool.submit(() -> {
                        String found = resolveRealPhotoUrl(item.getImage(), item.getUrl());
                        if (NewspaperTextSanitizer.isValidRealPhotoUrl(found)) {
                            item.setImage(found);
                        } else {
                            item.setImage(null);
                        }
                    }))
                    .<Future<?>>map(f -> f)
                    .toList();

            long deadlineNs = System.nanoTime() + TimeUnit.SECONDS.toNanos(4);
            for (Future<?> f : futures) {
                long remainingMs = Math.max(100, TimeUnit.NANOSECONDS.toMillis(deadlineNs - System.nanoTime()));
                try {
                    f.get(remainingMs, TimeUnit.MILLISECONDS);
                } catch (Exception ignored) {
                    f.cancel(true);
                }
            }
        } finally {
            pool.shutdownNow();
        }
    }

    private Optional<String> fetchOpenGraphPhoto(String articleUrl) {
        try {
            HttpRequest request = HttpRequest.newBuilder(URI.create(articleUrl))
                    .timeout(REQUEST_TIMEOUT)
                    .header("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36")
                    .header("Accept", "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8")
                    .GET()
                    .build();

            HttpResponse<InputStream> response = httpClient.send(request, HttpResponse.BodyHandlers.ofInputStream());
            if (response.statusCode() < 200 || response.statusCode() >= 300) {
                try (InputStream is = response.body()) {
                    // release connection cleanly
                }
                return Optional.empty();
            }

            byte[] buffer;
            try (InputStream is = response.body()) {
                buffer = is.readNBytes(MAX_HTML_BYTES);
            }
            String htmlHead = new String(buffer, StandardCharsets.UTF_8);
            URI finalUri = response.uri();

            for (Pattern pattern : META_IMAGE_PATTERNS) {
                Matcher m = pattern.matcher(htmlHead);
                while (m.find()) {
                    String rawCandidate = NewspaperTextSanitizer.sanitize(m.group(1));
                    String resolved = normalizeExtractedUrl(rawCandidate, finalUri);
                    if (NewspaperTextSanitizer.isValidRealPhotoUrl(resolved)) {
                        return Optional.of(resolved);
                    }
                }
            }
        } catch (Exception ex) {
            log.debug("[PHOTO EXTRACT] No og:image extracted for {} : {}", articleUrl, ex.getMessage());
        }
        return Optional.empty();
    }

    private String normalizeExtractedUrl(String raw, URI baseUri) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        String clean = raw.replace("&amp;", "&").trim();
        if (clean.startsWith("//") && baseUri != null && baseUri.getScheme() != null) {
            return baseUri.getScheme() + ":" + clean;
        }
        if (!clean.startsWith("http://") && !clean.startsWith("https://") && baseUri != null) {
            try {
                return baseUri.resolve(clean).toString();
            } catch (Exception ignored) {
                return null;
            }
        }
        return clean;
    }
}
