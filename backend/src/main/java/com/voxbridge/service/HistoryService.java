package com.voxbridge.service;

import com.voxbridge.dto.HistoryItemResponse;
import com.voxbridge.exception.ResourceNotFoundException;
import com.voxbridge.model.TranslationHistory;
import com.voxbridge.model.TranslationType;
import com.voxbridge.model.User;
import com.voxbridge.repository.TranslationHistoryRepository;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class HistoryService {

    private static final int MAX_PAGE_SIZE = 50;

    private final TranslationHistoryRepository historyRepository;
    private final AuthService authService;

    public HistoryService(TranslationHistoryRepository historyRepository, AuthService authService) {
        this.historyRepository = historyRepository;
        this.authService = authService;
    }

    @Transactional(readOnly = true)
    public Page<HistoryItemResponse> getHistory(String userEmail, TranslationType type, int page, int size) {
        User user = authService.getCurrentUser(userEmail);
        int safePage = Math.max(0, page);
        int safeSize = Math.min(Math.max(1, size), MAX_PAGE_SIZE);
        Pageable pageable = PageRequest.of(safePage, safeSize);

        Page<TranslationHistory> results = (type == null)
                ? historyRepository.findByUserIdOrderByCreatedAtDesc(user.getId(), pageable)
                : historyRepository.findByUserIdAndTranslationTypeOrderByCreatedAtDesc(user.getId(), type, pageable);

        return results.map(HistoryItemResponse::fromEntity);
    }

    @Transactional(readOnly = true)
    public HistoryItemResponse getHistoryItem(String userEmail, Long id) {
        User user = authService.getCurrentUser(userEmail);
        TranslationHistory item = historyRepository.findByIdAndUserId(id, user.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Translation history record not found."));
        return HistoryItemResponse.fromEntity(item);
    }

    @Transactional
    public void deleteHistoryItem(String userEmail, Long id) {
        User user = authService.getCurrentUser(userEmail);
        TranslationHistory item = historyRepository.findByIdAndUserId(id, user.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Translation history record not found."));
        historyRepository.delete(item);
    }
}
