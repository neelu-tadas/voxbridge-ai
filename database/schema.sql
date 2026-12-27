-- =============================================================================
-- VoxBridge AI - MySQL 8 Database Schema
-- Real-Time Multilanguage Speech-to-Speech Communication System
-- =============================================================================
-- Uses utf8mb4 so all 17 supported scripts (Devanagari, Tamil, Telugu,
-- Kannada, Malayalam, Bengali, Gurmukhi, Arabic, Urdu, Chinese, Japanese,
-- Latin, etc.) are stored accurately without truncation or corruption.
-- =============================================================================

CREATE DATABASE IF NOT EXISTS voxbridge_db
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_unicode_ci;

USE voxbridge_db;

-- -----------------------------------------------------------------------------
-- Table: users
-- Stores registered application accounts with BCrypt-hashed passwords.
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
    id            BIGINT       NOT NULL AUTO_INCREMENT,
    full_name     VARCHAR(100) NOT NULL,
    email         VARCHAR(191) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY (id),
    CONSTRAINT uk_users_email UNIQUE (email)
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- Table: translation_history
-- Stores each authenticated user's past TEXT, VOICE, and IMAGE translations.
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS translation_history (
    id               BIGINT      NOT NULL AUTO_INCREMENT,
    user_id          BIGINT      NOT NULL,
    source_lang      VARCHAR(20) NOT NULL,
    target_lang      VARCHAR(20) NOT NULL,
    original_text    TEXT        NOT NULL,
    translated_text  TEXT        NOT NULL,
    translation_type VARCHAR(20) NOT NULL,
    created_at       DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY (id),
    CONSTRAINT fk_history_user
        FOREIGN KEY (user_id) REFERENCES users (id)
        ON DELETE CASCADE,
    CONSTRAINT chk_translation_type
        CHECK (translation_type IN ('TEXT', 'VOICE', 'IMAGE')),
    INDEX idx_history_user_created (user_id, created_at DESC),
    INDEX idx_history_user_type (user_id, translation_type)
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;
