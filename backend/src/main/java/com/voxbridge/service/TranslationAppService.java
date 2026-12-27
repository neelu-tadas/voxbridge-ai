package com.voxbridge.service;

import com.voxbridge.client.TranslationServiceClient;
import com.voxbridge.config.AppProperties;
import com.voxbridge.dto.TextTranslationRequest;
import com.voxbridge.dto.TranslationResponse;
import com.voxbridge.exception.BadRequestException;
import com.voxbridge.model.TranslationHistory;
import com.voxbridge.model.TranslationType;
import com.voxbridge.model.User;
import com.voxbridge.repository.TranslationHistoryRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.Set;

@Service
public class TranslationAppService {

    private static final Set<String> ALLOWED_CONTENT_TYPES = Set.of(
            "image/png",
            "image/jpeg",
            "image/jpg",
            "image/webp",
            "image/bmp",
            "image/tiff"
    );

    private static final Set<String> ALLOWED_EXTENSIONS = Set.of(
            ".png", ".jpg", ".jpeg", ".webp", ".bmp", ".tif", ".tiff"
    );

    private final TranslationServiceClient translationServiceClient;
    private final TranslationHistoryRepository historyRepository;
    private final AuthService authService;
    private final AppProperties appProperties;

    public TranslationAppService(
            TranslationServiceClient translationServiceClient,
            TranslationHistoryRepository historyRepository,
            AuthService authService,
            AppProperties appProperties
    ) {
        this.translationServiceClient = translationServiceClient;
        this.historyRepository = historyRepository;
        this.authService = authService;
        this.appProperties = appProperties;
    }

    @Transactional
    public TranslationResponse translateTextOrVoice(String userEmail, TextTranslationRequest request) {
        String text = request.text() == null ? "" : request.text().trim();
        String sourceLang = request.sourceLang() == null ? "" : request.sourceLang().trim();
        String targetLang = request.targetLang() == null ? "" : request.targetLang().trim();

        if (text.isEmpty()) {
            throw new BadRequestException("Input text cannot be empty.");
        }
        if (text.length() > appProperties.getLimits().getMaxTextLength()) {
            throw new BadRequestException(
                    "Input text exceeds maximum allowed length of "
                            + appProperties.getLimits().getMaxTextLength() + " characters."
            );
        }
        if (sourceLang.equals(targetLang)) {
            throw new BadRequestException("Source and target languages must be different.");
        }

        TranslationType type = request.translationType() == null ? TranslationType.TEXT : request.translationType();
        if (type == TranslationType.IMAGE) {
            throw new BadRequestException("Use the image upload endpoint for IMAGE translations.");
        }

        User user = authService.getCurrentUser(userEmail);
        TranslationServiceClient.FlaskTranslationResult result =
                translationServiceClient.translate(text, sourceLang, targetLang);

        TranslationHistory saved = historyRepository.save(new TranslationHistory(
                user,
                result.sourceLang(),
                result.targetLang(),
                text,
                result.translatedText(),
                type
        ));

        return new TranslationResponse(
                saved.getId(),
                saved.getSourceLang(),
                saved.getTargetLang(),
                saved.getOriginalText(),
                saved.getTranslatedText(),
                saved.getTranslationType(),
                result.chunksProcessed(),
                result.processingTimeMs(),
                null,
                null,
                saved.getCreatedAt()
        );
    }

    @Transactional
    public TranslationResponse translateImage(
            String userEmail,
            MultipartFile imageFile,
            String sourceLang,
            String targetLang,
            String ocrLang
    ) {
        validateImageFile(imageFile);

        String cleanSource = sourceLang == null ? "" : sourceLang.trim();
        String cleanTarget = targetLang == null ? "" : targetLang.trim();
        if (cleanSource.isEmpty() || cleanTarget.isEmpty()) {
            throw new BadRequestException("Source and target languages are required.");
        }
        if (cleanSource.equals(cleanTarget)) {
            throw new BadRequestException("Source and target languages must be different.");
        }

        String safeOcrLang = (ocrLang == null || ocrLang.isBlank()) ? "eng" : ocrLang.trim();

        byte[] imageBytes;
        try {
            imageBytes = imageFile.getBytes();
        } catch (IOException ex) {
            throw new BadRequestException("Could not read uploaded image file.");
        }

        TranslationServiceClient.FlaskOcrResult ocrResult = translationServiceClient.extractText(
                imageBytes,
                sanitizeFilename(imageFile.getOriginalFilename()),
                imageFile.getContentType(),
                safeOcrLang
        );

        String extractedText = ocrResult.extractedText().trim();
        if (extractedText.length() > appProperties.getLimits().getMaxTextLength()) {
            extractedText = extractedText.substring(0, appProperties.getLimits().getMaxTextLength());
        }

        User user = authService.getCurrentUser(userEmail);
        TranslationServiceClient.FlaskTranslationResult translationResult =
                translationServiceClient.translate(extractedText, cleanSource, cleanTarget);

        TranslationHistory saved = historyRepository.save(new TranslationHistory(
                user,
                translationResult.sourceLang(),
                translationResult.targetLang(),
                extractedText,
                translationResult.translatedText(),
                TranslationType.IMAGE
        ));

        return new TranslationResponse(
                saved.getId(),
                saved.getSourceLang(),
                saved.getTargetLang(),
                saved.getOriginalText(),
                saved.getTranslatedText(),
                saved.getTranslationType(),
                translationResult.chunksProcessed(),
                translationResult.processingTimeMs(),
                ocrResult.processingTimeMs(),
                ocrResult.ocrLanguage(),
                saved.getCreatedAt()
        );
    }

    private void validateImageFile(MultipartFile imageFile) {
        if (imageFile == null || imageFile.isEmpty()) {
            throw new BadRequestException("Please upload a non-empty image file.");
        }

        if (imageFile.getSize() > appProperties.getLimits().getMaxImageBytes()) {
            long maxMb = appProperties.getLimits().getMaxImageBytes() / (1024 * 1024);
            throw new BadRequestException("Image file exceeds maximum allowed size of " + maxMb + " MB.");
        }

        String contentType = imageFile.getContentType();
        String lowerContentType = contentType == null ? "" : contentType.toLowerCase().trim();
        String lowerName = imageFile.getOriginalFilename() == null
                ? ""
                : imageFile.getOriginalFilename().toLowerCase().trim();

        boolean validMime = ALLOWED_CONTENT_TYPES.contains(lowerContentType);
        boolean validExt = ALLOWED_EXTENSIONS.stream().anyMatch(lowerName::endsWith);

        if (!validMime && !validExt) {
            throw new BadRequestException("Unsupported file type. Please upload a PNG, JPEG, WEBP, BMP, or TIFF image.");
        }
    }

    private String sanitizeFilename(String originalFilename) {
        if (originalFilename == null || originalFilename.isBlank()) {
            return "upload.png";
        }
        // Strip any directory traversal components before forwarding.
        int slash = Math.max(originalFilename.lastIndexOf('/'), originalFilename.lastIndexOf('\\'));
        String base = slash >= 0 ? originalFilename.substring(slash + 1) : originalFilename;
        return base.replaceAll("[^a-zA-Z0-9._-]", "_");
    }
}
