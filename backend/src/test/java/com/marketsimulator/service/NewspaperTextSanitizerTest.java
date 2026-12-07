package com.marketsimulator.service;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class NewspaperTextSanitizerTest {

    @Test
    void sanitize_removesHtmlListsParagraphsAndEntities() {
        String raw = "<ul><li>Prior was 189K</li><li>Four-week moving average vs 196K prior</li></ul>"
                + "<p dir=\"ltr\">For background, the Fed&rsquo;s weekly report &amp; jobs data moved yields&nbsp;higher.</p>";

        String clean = NewspaperTextSanitizer.sanitize(raw);

        assertThat(clean).doesNotContain("<ul", "<li", "<p", "</", "&rsquo;", "&amp;", "&nbsp;");
        assertThat(clean).contains("Prior was 189K · Four-week moving average vs 196K prior");
        assertThat(clean).contains("the Fed’s weekly report & jobs data moved yields higher.");
    }

    @Test
    void smartTruncate_neverCutsWordsInHalf() {
        String text = "Sur le marché des changes durant les 24 heures d'hier, chaque devise s'est ajustée entre la Réserve Fédérale et la BCE.";
        String truncated = NewspaperTextSanitizer.smartTruncate(text, 92);

        assertThat(truncated).endsWith("...");
        assertThat(truncated).doesNotEndWith("et l...");
        assertThat(truncated).isEqualTo("Sur le marché des changes durant les 24 heures d'hier, chaque devise s'est ajustée entre...");
    }

    @Test
    void photoAndSpamValidators_filterGeneratedArtAndClickbait() {
        assertThat(NewspaperTextSanitizer.isValidRealPhotoUrl("https://image.cnbcfm.com/api/v1/image/123-photo.jpeg")).isTrue();
        assertThat(NewspaperTextSanitizer.isValidRealPhotoUrl("/newspaper/wall-street-floor.jpg")).isFalse();
        assertThat(NewspaperTextSanitizer.isValidRealPhotoUrl("https://s.yimg.com/rz/stage/p/yahoo_finance.png")).isFalse();
        assertThat(NewspaperTextSanitizer.isValidRealPhotoUrl("https://static2.finnhub.io/file/finnhub/logo/reuters_logo.jpeg")).isFalse();

        assertThat(NewspaperTextSanitizer.isSpamOrClickbait("Global GPU Market Report 2026 | Capitalize on $4B", "")).isTrue();
        assertThat(NewspaperTextSanitizer.isSpamOrClickbait("4 Dividend Stocks to Buy Before December", "")).isTrue();
        assertThat(NewspaperTextSanitizer.isSpamOrClickbait("Fed warns on inflation as 10-year Treasury yield tops 5%", "")).isFalse();
    }
}
