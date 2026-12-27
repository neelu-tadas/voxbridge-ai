package com.voxbridge.dto;

import com.voxbridge.model.TranslationHistory;
import com.voxbridge.model.TranslationType;

import java.time.LocalDateTime;

public record HistoryItemResponse(
        Long id,
        String sourceLang,
        String targetLang,
        String originalText,
        String translatedText,
        TranslationType translationType,
        LocalDateTime createdAt
) {
    public static HistoryItemResponse fromEntity(TranslationHistory entity) {
        return new HistoryItemResponse(
                entity.getId(),
                entity.getSourceLang(),
                entity.getTargetLang(),
                entity.getOriginalText(),
                entity.getTranslatedText(),
                entity.getTranslationType(),
                entity.getCreatedAt()
        );
    }
}
