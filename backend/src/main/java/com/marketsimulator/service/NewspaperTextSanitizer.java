package com.marketsimulator.service;

import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Cleans HTML markup/entities out of external news wires, filters clickbait/PR spam,
 * verifies authentic article photography URLs (rejecting publisher logos and local generated art),
 * and truncates cleanly at word boundaries.
 */
public final class NewspaperTextSanitizer {

    private static final Pattern SCRIPT_STYLE_PATTERN = Pattern.compile(
            "(?is)<(script|style)[^>]*>.*?</\\1>"
    );
    private static final Pattern LIST_SEPARATOR_PATTERN = Pattern.compile("(?is)</li>\\s*<li[^>]*>");
    private static final Pattern BLOCK_TAG_PATTERN = Pattern.compile(
            "(?is)</?(p|div|li|ul|ol|h[1-6]|blockquote|tr|td|th|br|hr)[^>]*>"
    );
    private static final Pattern ANY_TAG_PATTERN = Pattern.compile("(?is)<[^>]+>");
    private static final Pattern STRAY_OPEN_TAG_PATTERN = Pattern.compile("(?is)<[a-z/!][^>]*$");
    private static final Pattern HTML_DETECTION_PATTERN = Pattern.compile(
            "(?is)<\\s*/?(ul|ol|li|p|div|br|span|a|strong|em|b|i|h[1-6]|blockquote)\\b[^>]*>|&(nbsp|rsquo|lsquo|ldquo|rdquo|amp|lt|gt|quot|apos|ndash|mdash|hellip);|&#\\d+;|&#x[0-9a-f]+;"
    );
    private static final Pattern NUMERIC_ENTITY_PATTERN = Pattern.compile("&#(\\d+);");
    private static final Pattern HEX_ENTITY_PATTERN = Pattern.compile("(?i)&#x([0-9a-f]+);");

    private static final List<String> SPAM_OR_CLICKBAIT_PATTERNS = List.of(
            "market report 202",
            "market size",
            "capitalize on $",
            "cagr",
            "forecast report",
            "dividend stocks to",
            "stocks to buy",
            "should you buy",
            "my favorite end-of-year",
            "saved me $",
            "reasons to buy",
            "too cheap to ignore",
            "a buy before",
            "will long outlive",
            "this is the ultimate takeaway"
    );

    private static final List<String> NON_ARTICLE_IMAGE_PATTERNS = List.of(
            "/newspaper/",
            "s.yimg.com/rz/",
            "yimg.com/rz",
            "yahoo_finance",
            "static2.finnhub.io/file/finnhub/logo",
            "static2.finnhub.io/file/publicdatany/hmpimage",
            "res.cloudinary.com/whirlpooldata",
            "cointelegraph.webp",
            "/logo",
            "_logo.",
            "-logo.",
            "favicon",
            "placeholder",
            "default_image",
            "default-image",
            "brand-icon",
            "avatar",
            ".svg",
            ".ico"
    );

    private NewspaperTextSanitizer() {}

    public static String sanitize(String raw) {
        if (raw == null || raw.isBlank()) {
            return "";
        }
        String text = SCRIPT_STYLE_PATTERN.matcher(raw).replaceAll(" ");
        text = LIST_SEPARATOR_PATTERN.matcher(text).replaceAll(" · ");
        text = BLOCK_TAG_PATTERN.matcher(text).replaceAll(" ");
        text = ANY_TAG_PATTERN.matcher(text).replaceAll("");
        text = STRAY_OPEN_TAG_PATTERN.matcher(text).replaceAll("");
        text = decodeEntities(text);
        text = text.replace('\u00A0', ' ')
                .replace("\r\n", "\n")
                .replace('\r', '\n')
                .replaceAll("\\s*·\\s*(?:·\\s*)+", " · ")
                .replaceAll("[ \\t]+", " ")
                .replaceAll(" ?\\n ?", "\n")
                .replaceAll("\\n{3,}", "\n\n")
                .replaceAll("^\\s*[·\\-–—:,;]+\\s*", "")
                .trim();
        return text;
    }

    public static boolean containsHtmlArtifacts(String text) {
        if (text == null || text.isBlank()) {
            return false;
        }
        return HTML_DETECTION_PATTERN.matcher(text).find();
    }

    public static String smartTruncate(String raw, int maxLen) {
        String clean = sanitize(raw);
        if (clean.length() <= maxLen || maxLen <= 4) {
            return clean;
        }
        int limit = maxLen - 3;
        int lastSentence = Math.max(clean.lastIndexOf(". ", limit), Math.max(clean.lastIndexOf("! ", limit), clean.lastIndexOf("? ", limit)));
        if (lastSentence > maxLen / 2) {
            return clean.substring(0, lastSentence + 1).trim();
        }
        int lastSpace = clean.lastIndexOf(' ', limit);
        int cutIndex = lastSpace > maxLen / 3 ? lastSpace : limit;
        return clean.substring(0, cutIndex).replaceAll("[\\s,;:\\-–—·]+$", "").trim() + "...";
    }

    public static boolean isSpamOrClickbait(String headline, String summary) {
        String combined = ((headline != null ? headline : "") + " " + (summary != null ? summary : ""))
                .toLowerCase(Locale.ROOT);
        return SPAM_OR_CLICKBAIT_PATTERNS.stream().anyMatch(combined::contains);
    }

    public static boolean isSourceLogoOrGeneratedUrl(String url) {
        if (url == null || url.isBlank()) {
            return true;
        }
        String lower = url.trim().toLowerCase(Locale.ROOT);
        return NON_ARTICLE_IMAGE_PATTERNS.stream().anyMatch(lower::contains);
    }

    public static boolean isValidRealPhotoUrl(String url) {
        if (url == null || url.isBlank()) {
            return false;
        }
        String trimmed = url.trim();
        String lower = trimmed.toLowerCase(Locale.ROOT);
        return (lower.startsWith("https://") || lower.startsWith("http://"))
                && !isSourceLogoOrGeneratedUrl(trimmed);
    }

    private static String decodeEntities(String input) {
        String out = input
                .replace("&nbsp;", " ")
                .replace("&amp;", "&")
                .replace("&lt;", "<")
                .replace("&gt;", ">")
                .replace("&quot;", "\"")
                .replace("&apos;", "'")
                .replace("&#39;", "'")
                .replace("&#039;", "'")
                .replace("&rsquo;", "’")
                .replace("&lsquo;", "‘")
                .replace("&rdquo;", "”")
                .replace("&ldquo;", "“")
                .replace("&ndash;", "–")
                .replace("&mdash;", "—")
                .replace("&hellip;", "...")
                .replace("&euro;", "€")
                .replace("&pound;", "£")
                .replace("&yen;", "¥");

        Matcher numMatcher = NUMERIC_ENTITY_PATTERN.matcher(out);
        StringBuilder numSb = new StringBuilder();
        while (numMatcher.find()) {
            String replacement = "";
            try {
                int code = Integer.parseInt(numMatcher.group(1));
                if (code > 0 && code <= Character.MAX_CODE_POINT) {
                    replacement = new String(Character.toChars(code));
                }
            } catch (NumberFormatException ignored) {}
            numMatcher.appendReplacement(numSb, Matcher.quoteReplacement(replacement));
        }
        numMatcher.appendTail(numSb);

        Matcher hexMatcher = HEX_ENTITY_PATTERN.matcher(numSb.toString());
        StringBuilder hexSb = new StringBuilder();
        while (hexMatcher.find()) {
            String replacement = "";
            try {
                int code = Integer.parseInt(hexMatcher.group(1), 16);
                if (code > 0 && code <= Character.MAX_CODE_POINT) {
                    replacement = new String(Character.toChars(code));
                }
            } catch (NumberFormatException ignored) {}
            hexMatcher.appendReplacement(hexSb, Matcher.quoteReplacement(replacement));
        }
        hexMatcher.appendTail(hexSb);
        return hexSb.toString();
    }
}
