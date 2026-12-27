package com.voxbridge.service;

import com.voxbridge.config.AppProperties;
import com.voxbridge.dto.AuthResponse;
import com.voxbridge.dto.LoginRequest;
import com.voxbridge.dto.RegisterRequest;
import com.voxbridge.exception.ConflictException;
import com.voxbridge.exception.UnauthorizedException;
import com.voxbridge.model.User;
import com.voxbridge.repository.UserRepository;
import com.voxbridge.security.JwtService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.time.LocalDateTime;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AuthServiceTest {

    @Mock
    private UserRepository userRepository;

    private PasswordEncoder passwordEncoder;
    private AuthService authService;

    @BeforeEach
    void setUp() {
        passwordEncoder = new BCryptPasswordEncoder();
        AppProperties properties = new AppProperties();
        properties.getJwt().setSecret("unit-test-secret-key-at-least-32-chars-long!");
        properties.getJwt().setExpirationMs(3_600_000L);
        authService = new AuthService(userRepository, passwordEncoder, new JwtService(properties));
    }

    @Test
    void registerHashesPasswordAndReturnsJwt() {
        when(userRepository.existsByEmailIgnoreCase("alice@example.com")).thenReturn(false);
        when(userRepository.save(any(User.class))).thenAnswer(invocation -> {
            User saved = invocation.getArgument(0);
            saved.setId(7L);
            saved.setCreatedAt(LocalDateTime.now());
            return saved;
        });

        AuthResponse response = authService.register(
                new RegisterRequest("Alice Kumar", "Alice@Example.com", "StrongPass123!")
        );

        ArgumentCaptor<User> captor = ArgumentCaptor.forClass(User.class);
        verify(userRepository).save(captor.capture());
        User persisted = captor.getValue();

        assertEquals("alice@example.com", persisted.getEmail());
        assertNotEquals("StrongPass123!", persisted.getPasswordHash());
        assertTrue(passwordEncoder.matches("StrongPass123!", persisted.getPasswordHash()));
        assertEquals("Bearer", response.tokenType());
        assertEquals(7L, response.user().id());
    }

    @Test
    void registerRejectsDuplicateEmail() {
        when(userRepository.existsByEmailIgnoreCase("alice@example.com")).thenReturn(true);

        assertThrows(
                ConflictException.class,
                () -> authService.register(new RegisterRequest("Alice", "alice@example.com", "StrongPass123!"))
        );
    }

    @Test
    void loginAcceptsValidPasswordAndRejectsWrongPassword() {
        User existing = new User("Alice", "alice@example.com", passwordEncoder.encode("StrongPass123!"));
        existing.setId(3L);
        existing.setCreatedAt(LocalDateTime.now());
        when(userRepository.findByEmailIgnoreCase("alice@example.com")).thenReturn(Optional.of(existing));

        AuthResponse ok = authService.login(new LoginRequest("alice@example.com", "StrongPass123!"));
        assertEquals("alice@example.com", ok.user().email());

        assertThrows(
                UnauthorizedException.class,
                () -> authService.login(new LoginRequest("alice@example.com", "WrongPassword!"))
        );
    }
}
