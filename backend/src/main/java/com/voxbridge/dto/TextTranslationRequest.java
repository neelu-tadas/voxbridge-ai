package com.voxbridge.dto;

import com.voxbridge.model.TranslationType;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record TextTranslationRequest(
        @NotBlank(message = "Input text cannot be empty.")
        @Size(max = 2000, message = "Input text must not exceed 2000 characters.")
        String text,

        @NotBlank(message = "Source language is required.")
        @Size(max = 20, message = "Invalid source language code.")
        String sourceLang,

        @NotBlank(message = "Target language is required.")
        @Size(max = 20, message = "Invalid target language code.")
        String targetLang,

        // Optional: TEXT (default) or VOICE.
        TranslationType translationType
) {
}
