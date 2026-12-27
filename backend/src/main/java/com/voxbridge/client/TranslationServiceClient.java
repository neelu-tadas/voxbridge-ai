package com.voxbridge.client;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.voxbridge.config.AppProperties;
import com.voxbridge.exception.ExternalServiceException;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;

import java.util.Map;

@Component
public class TranslationServiceClient {

    private final RestClient restClient;
    private final ObjectMapper objectMapper;

    public TranslationServiceClient(AppProperties appProperties, ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(appProperties.getTranslationService().getConnectTimeoutMs());
        factory.setReadTimeout(appProperties.getTranslationService().getReadTimeoutMs());

        this.restClient = RestClient.builder()
                .baseUrl(appProperties.getTranslationService().getUrl())
                .requestFactory(factory)
                .build();
    }

    public record FlaskTranslationResult(
            String translatedText,
            String sourceLang,
            String targetLang,
            Integer chunksProcessed,
            Integer processingTimeMs
    ) {
    }

    public record FlaskOcrResult(
            String extractedText,
            String ocrLanguage,
            String imageFormat,
            Integer processingTimeMs
    ) {
    }

    public JsonNode getHealth() {
        try {
            return restClient.get()
                    .uri("/health")
                    .retrieve()
                    .body(JsonNode.class);
        } catch (RestClientResponseException ex) {
            return tryParseJson(ex.getResponseBodyAsString());
        } catch (ResourceAccessException ex) {
            return null;
        }
    }

    public JsonNode getLanguages() {
        try {
            return restClient.get()
                    .uri("/languages")
                    .retrieve()
                    .body(JsonNode.class);
        } catch (RestClientResponseException ex) {
            throw mapHttpError(ex, "Could not retrieve supported languages from the translation service.");
        } catch (ResourceAccessException ex) {
            throw new ExternalServiceException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "Translation service is currently unreachable. Please make sure the Flask service is running.",
                    ex
            );
        }
    }

    public FlaskTranslationResult translate(String text, String sourceLang, String targetLang) {
        Map<String, String> requestBody = Map.of(
                "text", text,
                "sourceLang", sourceLang,
                "targetLang", targetLang
        );

        try {
            FlaskTranslationResult response = restClient.post()
                    .uri("/translate")
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(requestBody)
                    .retrieve()
                    .body(FlaskTranslationResult.class);

            if (response == null || response.translatedText() == null || response.translatedText().isBlank()) {
                throw new ExternalServiceException(
                        HttpStatus.BAD_GATEWAY,
                        "Translation service returned an empty response."
                );
            }
            return response;
        } catch (RestClientResponseException ex) {
            throw mapHttpError(ex, "Translation failed in the AI translation service.");
        } catch (ResourceAccessException ex) {
            throw new ExternalServiceException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "Translation service is currently unreachable or timed out. Please ensure the Flask service is running.",
                    ex
            );
        }
    }

    public FlaskOcrResult extractText(byte[] imageBytes, String filename, String contentType, String ocrLang) {
        String safeFilename = (filename == null || filename.isBlank()) ? "upload.png" : filename;

        ByteArrayResource imageResource = new ByteArrayResource(imageBytes) {
            @Override
            public String getFilename() {
                return safeFilename;
            }
        };

        HttpHeaders partHeaders = new HttpHeaders();
        MediaType mediaType = MediaType.APPLICATION_OCTET_STREAM;
        if (contentType != null && !contentType.isBlank()) {
            try {
                mediaType = MediaType.parseMediaType(contentType);
            } catch (IllegalArgumentException ignored) {
                // Keep octet-stream fallback.
            }
        }
        partHeaders.setContentType(mediaType);

        MultiValueMap<String, Object> multipart = new LinkedMultiValueMap<>();
        multipart.add("image", new HttpEntity<>(imageResource, partHeaders));
        if (ocrLang != null && !ocrLang.isBlank()) {
            multipart.add("lang", ocrLang.trim());
        }

        try {
            FlaskOcrResult response = restClient.post()
                    .uri("/ocr")
                    .contentType(MediaType.MULTIPART_FORM_DATA)
                    .body(multipart)
                    .retrieve()
                    .body(FlaskOcrResult.class);

            if (response == null || response.extractedText() == null || response.extractedText().isBlank()) {
                throw new ExternalServiceException(
                        HttpStatus.BAD_GATEWAY,
                        "OCR service returned an empty response."
                );
            }
            return response;
        } catch (RestClientResponseException ex) {
            throw mapHttpError(ex, "OCR extraction failed in the translation service.");
        } catch (ResourceAccessException ex) {
            throw new ExternalServiceException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "OCR service is currently unreachable or timed out. Please ensure the Flask service is running.",
                    ex
            );
        }
    }

    private ExternalServiceException mapHttpError(RestClientResponseException ex, String fallbackMessage) {
        HttpStatus status = HttpStatus.resolve(ex.getStatusCode().value());
        if (status == null) {
            status = HttpStatus.BAD_GATEWAY;
        }
        // Pass through 4xx validation messages from Flask; keep 5xx clean.
        HttpStatus returnStatus = status.is4xxClientError() ? status : HttpStatus.BAD_GATEWAY;
        if (status == HttpStatus.SERVICE_UNAVAILABLE) {
            returnStatus = HttpStatus.SERVICE_UNAVAILABLE;
        }

        JsonNode json = tryParseJson(ex.getResponseBodyAsString());
        if (json != null && json.hasNonNull("error")) {
            return new ExternalServiceException(returnStatus, json.get("error").asText());
        }
        return new ExternalServiceException(returnStatus, fallbackMessage, ex);
    }

    private JsonNode tryParseJson(String body) {
        if (body == null || body.isBlank()) {
            return null;
        }
        try {
            return objectMapper.readTree(body);
        } catch (Exception ex) {
            return null;
        }
    }
}
