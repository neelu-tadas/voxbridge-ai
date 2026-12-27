package com.voxbridge.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.voxbridge.model.TranslationType;

import java.time.LocalDateTime;

@JsonInclude(JsonInclude.Include.NON_NULL)
public record TranslationResponse(
        Long historyId,
        String sourceLang,
        String targetLang,
        String originalText,
        String translatedText,
        TranslationType translationType,
        Integer chunksProcessed,
        Integer processingTimeMs,
        Integer ocrProcessingTimeMs,
        String ocrLanguage,
        LocalDateTime createdAt
) {
}
