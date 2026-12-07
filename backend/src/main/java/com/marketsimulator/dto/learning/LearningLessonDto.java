package com.marketsimulator.dto.learning;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class LearningLessonDto {
    private String id;
    private String moduleId;
    private String title;
    private String summary;
    private String contentMarkdown;
    private List<String> keyTakeaways;
    private int durationMinutes;
    private int orderIndex;

    // Rich multimedia & textbook PDF course extensions
    private String videoId;
    private String videoTitle;
    private String videoChannel;
    private String videoLanguage; // FR or EN
    private String videoUrl;
    private String videoEmbedUrl;
    private String caseStudy;
    private List<String> keyFormulas;
    private List<String> glossaryTerms;
    private List<String> practicalChecklist;
}
