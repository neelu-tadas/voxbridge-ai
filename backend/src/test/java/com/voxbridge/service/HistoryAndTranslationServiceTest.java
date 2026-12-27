package com.voxbridge.service;

import com.voxbridge.client.TranslationServiceClient;
import com.voxbridge.config.AppProperties;
import com.voxbridge.dto.TextTranslationRequest;
import com.voxbridge.dto.TranslationResponse;
import com.voxbridge.exception.BadRequestException;
import com.voxbridge.exception.ResourceNotFoundException;
import com.voxbridge.model.TranslationHistory;
import com.voxbridge.model.TranslationType;
import com.voxbridge.model.User;
import com.voxbridge.repository.TranslationHistoryRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockMultipartFile;

import java.time.LocalDateTime;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class HistoryAndTranslationServiceTest {

    @Mock
    private TranslationServiceClient translationServiceClient;

    @Mock
    private TranslationHistoryRepository historyRepository;

    @Mock
    private AuthService authService;

    private TranslationAppService translationAppService;
    private HistoryService historyService;
    private User user;

    @BeforeEach
    void setUp() {
        AppProperties properties = new AppProperties();
        translationAppService = new TranslationAppService(
                translationServiceClient, historyRepository, authService, properties
        );
        historyService = new HistoryService(historyRepository, authService);
        user = new User("Alice", "alice@example.com", "hashed");
        user.setId(10L);
    }

    @Test
    void translateTextCallsFlaskAndSavesHistory() {
        when(authService.getCurrentUser("alice@example.com")).thenReturn(user);
        when(translationServiceClient.translate("Hello", "eng_Latn", "hin_Deva"))
                .thenReturn(new TranslationServiceClient.FlaskTranslationResult(
                        "नमस्ते", "eng_Latn", "hin_Deva", 1, 800
                ));
        when(historyRepository.save(any(TranslationHistory.class))).thenAnswer(invocation -> {
            TranslationHistory saved = invocation.getArgument(0);
            saved.setId(99L);
            saved.setCreatedAt(LocalDateTime.now());
            return saved;
        });

        TranslationResponse response = translationAppService.translateTextOrVoice(
                "alice@example.com",
                new TextTranslationRequest("Hello", "eng_Latn", "hin_Deva", TranslationType.VOICE)
        );

        assertEquals(99L, response.historyId());
        assertEquals("नमस्ते", response.translatedText());
        assertEquals(TranslationType.VOICE, response.translationType());
        verify(historyRepository).save(any(TranslationHistory.class));
    }

    @Test
    void translateImageRejectsNonImageFile() {
        MockMultipartFile badFile = new MockMultipartFile(
                "image", "notes.txt", "text/plain", "not an image".getBytes()
        );

        assertThrows(
                BadRequestException.class,
                () -> translationAppService.translateImage("alice@example.com", badFile, "eng_Latn", "hin_Deva", "eng")
        );
    }

    @Test
    void translateImageExtractsOcrAndTranslates() {
        MockMultipartFile pngFile = new MockMultipartFile(
                "image", "sample.png", "image/png", new byte[]{1, 2, 3, 4}
        );
        when(authService.getCurrentUser("alice@example.com")).thenReturn(user);
        when(translationServiceClient.extractText(any(byte[].class), eq("sample.png"), eq("image/png"), eq("eng")))
                .thenReturn(new TranslationServiceClient.FlaskOcrResult("Good morning", "eng", "PNG", 200));
        when(translationServiceClient.translate("Good morning", "eng_Latn", "fra_Latn"))
                .thenReturn(new TranslationServiceClient.FlaskTranslationResult(
                        "Bonjour", "eng_Latn", "fra_Latn", 1, 900
                ));
        when(historyRepository.save(any(TranslationHistory.class))).thenAnswer(invocation -> {
            TranslationHistory saved = invocation.getArgument(0);
            saved.setId(101L);
            saved.setCreatedAt(LocalDateTime.now());
            return saved;
        });

        TranslationResponse response = translationAppService.translateImage(
                "alice@example.com", pngFile, "eng_Latn", "fra_Latn", "eng"
        );

        assertEquals("Good morning", response.originalText());
        assertEquals("Bonjour", response.translatedText());
        assertEquals(TranslationType.IMAGE, response.translationType());
        assertEquals("eng", response.ocrLanguage());
    }

    @Test
    void historyPreventsAccessingAnotherUsersRecord() {
        when(authService.getCurrentUser("alice@example.com")).thenReturn(user);
        when(historyRepository.findByIdAndUserId(55L, 10L)).thenReturn(Optional.empty());

        assertThrows(
                ResourceNotFoundException.class,
                () -> historyService.getHistoryItem("alice@example.com", 55L)
        );
        assertThrows(
                ResourceNotFoundException.class,
                () -> historyService.deleteHistoryItem("alice@example.com", 55L)
        );
    }
}
