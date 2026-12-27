package com.voxbridge.controller;

import com.voxbridge.client.TranslationServiceClient;
import com.voxbridge.config.AppProperties;
import com.voxbridge.config.SecurityConfig;
import com.voxbridge.exception.GlobalExceptionHandler;
import com.voxbridge.security.CustomUserDetailsService;
import com.voxbridge.security.JwtAuthenticationFilter;
import com.voxbridge.security.JwtService;
import com.voxbridge.service.AuthService;
import com.voxbridge.service.HistoryService;
import com.voxbridge.service.TranslationAppService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = {
        HealthController.class,
        AuthController.class,
        TranslationController.class,
        HistoryController.class
})
@Import({
        SecurityConfig.class,
        JwtService.class,
        JwtAuthenticationFilter.class,
        GlobalExceptionHandler.class
})
@EnableConfigurationProperties(AppProperties.class)
@ActiveProfiles("test")
class ApiSecurityAndValidationTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private TranslationServiceClient translationServiceClient;

    @MockitoBean
    private AuthService authService;

    @MockitoBean
    private TranslationAppService translationAppService;

    @MockitoBean
    private HistoryService historyService;

    @MockitoBean
    private CustomUserDetailsService customUserDetailsService;

    @Test
    void publicHealthEndpointIsAccessibleWithoutJwt() throws Exception {
        when(translationServiceClient.getHealth()).thenReturn(null);

        mockMvc.perform(get("/api/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("UP"))
                .andExpect(jsonPath("$.translationService.status").value("UNREACHABLE"));
    }

    @Test
    void protectedEndpointsReturnJson401WithoutJwt() throws Exception {
        mockMvc.perform(get("/api/history"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.status").value(401));

        mockMvc.perform(get("/api/auth/me"))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(post("/api/translations/text")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"text\":\"Hi\",\"sourceLang\":\"eng_Latn\",\"targetLang\":\"hin_Deva\"}"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void registerRejectsInvalidPayloadWith400FieldErrors() throws Exception {
        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"fullName\":\"A\",\"email\":\"not-an-email\",\"password\":\"short\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.fieldErrors.fullName").exists())
                .andExpect(jsonPath("$.fieldErrors.email").exists())
                .andExpect(jsonPath("$.fieldErrors.password").exists());
    }
}
