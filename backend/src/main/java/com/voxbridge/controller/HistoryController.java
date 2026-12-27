package com.voxbridge.controller;

import com.voxbridge.dto.HistoryItemResponse;
import com.voxbridge.model.TranslationType;
import com.voxbridge.service.HistoryService;
import org.springframework.data.domain.Page;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.LinkedHashMap;
import java.util.Map;

@RestController
@RequestMapping("/api/history")
public class HistoryController {

    private final HistoryService historyService;

    public HistoryController(HistoryService historyService) {
        this.historyService = historyService;
    }

    @GetMapping
    public ResponseEntity<Map<String, Object>> listHistory(
            @RequestParam(value = "type", required = false) TranslationType type,
            @RequestParam(value = "page", defaultValue = "0") int page,
            @RequestParam(value = "size", defaultValue = "10") int size,
            Authentication authentication
    ) {
        Page<HistoryItemResponse> result = historyService.getHistory(
                authentication.getName(), type, page, size
        );
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("items", result.getContent());
        body.put("page", result.getNumber());
        body.put("size", result.getSize());
        body.put("totalElements", result.getTotalElements());
        body.put("totalPages", result.getTotalPages());
        return ResponseEntity.ok(body);
    }

    @GetMapping("/{id}")
    public ResponseEntity<HistoryItemResponse> getHistoryItem(
            @PathVariable Long id,
            Authentication authentication
    ) {
        return ResponseEntity.ok(historyService.getHistoryItem(authentication.getName(), id));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Map<String, String>> deleteHistoryItem(
            @PathVariable Long id,
            Authentication authentication
    ) {
        historyService.deleteHistoryItem(authentication.getName(), id);
        return ResponseEntity.ok(Map.of("message", "Translation history record deleted."));
    }
}
