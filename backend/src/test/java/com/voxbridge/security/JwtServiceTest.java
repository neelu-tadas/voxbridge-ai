package com.voxbridge.security;

import com.voxbridge.config.AppProperties;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class JwtServiceTest {

    private JwtService buildService(String secret, long expirationMs) {
        AppProperties properties = new AppProperties();
        properties.getJwt().setSecret(secret);
        properties.getJwt().setExpirationMs(expirationMs);
        return new JwtService(properties);
    }

    @Test
    void generateAndValidateTokenSucceeds() {
        JwtService jwtService = buildService("unit-test-secret-key-at-least-32-chars-long!", 60_000L);

        String token = jwtService.generateToken(42L, "alice@example.com");

        assertEquals("alice@example.com", jwtService.extractEmail(token));
        assertTrue(jwtService.isTokenValid(token, "alice@example.com"));
        assertFalse(jwtService.isTokenValid(token, "bob@example.com"));
    }

    @Test
    void expiredOrTamperedTokenIsRejected() {
        JwtService expiredService = buildService("unit-test-secret-key-at-least-32-chars-long!", -5_000L);
        String expiredToken = expiredService.generateToken(1L, "alice@example.com");
        assertFalse(expiredService.isTokenValid(expiredToken, "alice@example.com"));

        JwtService validService = buildService("unit-test-secret-key-at-least-32-chars-long!", 60_000L);
        assertFalse(validService.isTokenValid("not.a.valid.token", "alice@example.com"));
    }

    @Test
    void missingOrShortSecretFailsClearly() {
        JwtService emptySecretService = buildService("", 60_000L);
        assertThrows(IllegalStateException.class, () -> emptySecretService.generateToken(1L, "a@b.com"));

        JwtService shortSecretService = buildService("too-short", 60_000L);
        assertThrows(IllegalStateException.class, () -> shortSecretService.generateToken(1L, "a@b.com"));
    }
}
