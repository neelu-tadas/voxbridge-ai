package com.voxbridge.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.voxbridge.client.TranslationServiceClient;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.LinkedHashMap;
import java.util.Map;

@RestController
@RequestMapping("/api")
public class HealthController {

    private final TranslationServiceClient translationServiceClient;

    public HealthController(TranslationServiceClient translationServiceClient) {
        this.translationServiceClient = translationServiceClient;
    }

    @GetMapping("/health")
    public ResponseEntity<Map<String, Object>> health() {
        JsonNode flaskHealth = translationServiceClient.getHealth();
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("status", "UP");
        body.put("backend", "VoxBridge AI Spring Boot Backend");
        body.put("translationService", flaskHealth != null ? flaskHealth : Map.of("status", "UNREACHABLE"));
        return ResponseEntity.ok(body);
    }

    @GetMapping("/languages")
    public ResponseEntity<JsonNode> languages() {
        return ResponseEntity.ok(translationServiceClient.getLanguages());
    }
}
