package com.voxbridge.repository;

import com.voxbridge.model.TranslationHistory;
import com.voxbridge.model.TranslationType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface TranslationHistoryRepository extends JpaRepository<TranslationHistory, Long> {

    Page<TranslationHistory> findByUserIdOrderByCreatedAtDesc(Long userId, Pageable pageable);

    Page<TranslationHistory> findByUserIdAndTranslationTypeOrderByCreatedAtDesc(
            Long userId,
            TranslationType translationType,
            Pageable pageable
    );

    Optional<TranslationHistory> findByIdAndUserId(Long id, Long userId);
}
