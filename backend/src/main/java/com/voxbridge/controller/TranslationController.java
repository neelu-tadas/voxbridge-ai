package com.voxbridge.controller;

import com.voxbridge.dto.TextTranslationRequest;
import com.voxbridge.dto.TranslationResponse;
import com.voxbridge.service.TranslationAppService;
import jakarta.validation.Valid;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/translations")
public class TranslationController {

    private final TranslationAppService translationAppService;

    public TranslationController(TranslationAppService translationAppService) {
        this.translationAppService = translationAppService;
    }

    @PostMapping("/text")
    public ResponseEntity<TranslationResponse> translateText(
            @Valid @RequestBody TextTranslationRequest request,
            Authentication authentication
    ) {
        return ResponseEntity.ok(
                translationAppService.translateTextOrVoice(authentication.getName(), request)
        );
    }

    @PostMapping(value = "/image", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<TranslationResponse> translateImage(
            @RequestParam("image") MultipartFile image,
            @RequestParam("sourceLang") String sourceLang,
            @RequestParam("targetLang") String targetLang,
            @RequestParam(value = "ocrLang", defaultValue = "eng") String ocrLang,
            Authentication authentication
    ) {
        return ResponseEntity.ok(
                translationAppService.translateImage(
                        authentication.getName(),
                        image,
                        sourceLang,
                        targetLang,
                        ocrLang
                )
        );
    }
}
