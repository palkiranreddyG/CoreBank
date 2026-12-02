package com.corebank;

import com.corebank.common.security.JwtTokenProvider;
import com.corebank.common.security.RateLimitFilter;
import com.corebank.identity.UserRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.time.LocalDate;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class AuthSecurityIT {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private JwtTokenProvider jwtTokenProvider;

    @Autowired
    private RateLimitFilter rateLimitFilter;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Autowired
    private TestMailSender testMailSender;

    @BeforeEach
    void resetRateLimiter() {
        rateLimitFilter.clear();
        testMailSender.clear();
    }

    private String uniqueEmail() {
        return "user." + UUID.randomUUID().toString().substring(0, 8) + "@example.com";
    }

    private String uniquePhone() {
        return "9" + String.format("%09d", Math.abs(UUID.randomUUID().getLeastSignificantBits()) % 1_000_000_000L);
    }

    /**
     * Extracts refreshToken cookie value from Set-Cookie header (handles ResponseCookie path=/api/v1/auth
     * which MockMvc may not map back to getCookie() in all versions).
     */
    private Cookie extractRefreshCookie(MvcResult result) {
        Cookie direct = result.getResponse().getCookie("refreshToken");
        if (direct != null) {
            return direct;
        }
        String setCookie = result.getResponse().getHeader("Set-Cookie");
        if (setCookie == null) return null;
        Cookie c = null;
        for (String part : setCookie.split(";")) {
            part = part.trim();
            if (part.startsWith("refreshToken=")) {
                String value = part.substring("refreshToken=".length());
                c = new Cookie("refreshToken", value);
                c.setPath("/api/v1/auth");
                c.setHttpOnly(true);
            } else if (c != null && part.toLowerCase().startsWith("max-age=")) {
                try {
                    c.setMaxAge(Integer.parseInt(part.substring("max-age=".length()).trim()));
                } catch (NumberFormatException ignored) {
                }
            }
        }
        return c;
    }

    private String registerAndGetEmail(String rawPassword) throws Exception {
        String email = uniqueEmail();
        String json = """
            {
                "email": "%s",
                "password": "%s",
                "fullName": "Alice Johnson",
                "phone": "%s",
                "dateOfBirth": "1995-05-15",
                "address": "45 Financial District, Mumbai"
            }
            """.formatted(email, rawPassword, uniquePhone());

        mockMvc.perform(post("/api/v1/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json))
            .andExpect(status().isCreated());

        String otp = testMailSender.getLastOtp(email);
        mockMvc.perform(post("/api/v1/auth/verify-email")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"email":"%s","otp":"%s"}
                    """.formatted(email, otp)))
            .andExpect(status().isOk());

        return email;
    }

    // -------------------------------------------------------------------------
    // 1. Registration tests
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("1. Registration succeeds with 201 and profile, without password hash")
    void registerSuccess() throws Exception {
        String email = uniqueEmail();
        String json = """
            {
                "email": "%s",
                "password": "StrongPassword123!",
                "fullName": "Rajesh Kumar",
                "phone": "%s",
                "dateOfBirth": "1992-08-20",
                "address": "12 Residency Road, Bengaluru"
            }
            """.formatted(email, uniquePhone());

        MvcResult result = mockMvc.perform(post("/api/v1/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.userId").isNumber())
            .andExpect(jsonPath("$.customerId").isNumber())
            .andExpect(jsonPath("$.email").value(email.toLowerCase()))
            .andExpect(jsonPath("$.fullName").value("Rajesh Kumar"))
            .andExpect(jsonPath("$.status").value("PENDING_EMAIL"))
            .andExpect(jsonPath("$.devOtp").doesNotExist())
            .andExpect(jsonPath("$.password").doesNotExist())
            .andExpect(jsonPath("$.passwordHash").doesNotExist())
            .andReturn();

        assertThat(result.getResponse().getContentAsString()).doesNotContain("StrongPassword123!");
    }

    @Test
    @DisplayName("2. Registration with duplicate email rejected with 409 Conflict")
    void registerDuplicateEmailRejected() throws Exception {
        String password = "ValidPassword123!";
        String email = registerAndGetEmail(password);

        String json = """
            {
                "email": "%s",
                "password": "ValidPassword123!",
                "fullName": "Another Name",
                "phone": "%s",
                "dateOfBirth": "1990-01-01"
            }
            """.formatted(email.toUpperCase(), uniquePhone());

        mockMvc.perform(post("/api/v1/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.code").value("RESOURCE_ALREADY_EXISTS"));
    }

    @Test
    @DisplayName("3. Registration with weak password rejected with 400 and field errors")
    void registerWeakPasswordRejected() throws Exception {
        String json = """
            {
                "email": "%s",
                "password": "weak",
                "fullName": "Test Weak",
                "phone": "%s",
                "dateOfBirth": "1990-01-01"
            }
            """.formatted(uniqueEmail(), uniquePhone());

        mockMvc.perform(post("/api/v1/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.fieldErrors[?(@.field == 'password')]").exists());
    }

    @Test
    @DisplayName("4. Registration with underage date of birth rejected with 400")
    void registerUnderageRejected() throws Exception {
        LocalDate underageDob = LocalDate.now().minusYears(16);
        String json = """
            {
                "email": "%s",
                "password": "ValidPassword123!",
                "fullName": "Teenager",
                "phone": "%s",
                "dateOfBirth": "%s"
            }
            """.formatted(uniqueEmail(), uniquePhone(), underageDob);

        mockMvc.perform(post("/api/v1/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.fieldErrors[?(@.field == 'dateOfBirth')]").exists());
    }

    // -------------------------------------------------------------------------
    // 2. Login & Lockout tests
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("5. Login success returns access token and sets HttpOnly refresh cookie")
    void loginSuccess() throws Exception {
        String password = "ValidPassword123!";
        String email = registerAndGetEmail(password);

        String loginJson = """
            {
                "email": "%s",
                "password": "%s"
            }
            """.formatted(email, password);

        mockMvc.perform(post("/api/v1/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content(loginJson))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.accessToken").isString())
            .andExpect(jsonPath("$.expiresIn").value(900))
            .andExpect(jsonPath("$.user.email").value(email.toLowerCase()))
            .andExpect(header().exists("Set-Cookie"));
    }

    @Test
    @DisplayName("6. Login with wrong password returns generic 401")
    void loginWrongPasswordReturns401() throws Exception {
        String email = registerAndGetEmail("ValidPassword123!");

        String loginJson = """
            {
                "email": "%s",
                "password": "WrongPassword999!"
            }
            """.formatted(email);

        mockMvc.perform(post("/api/v1/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content(loginJson))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.code").value("UNAUTHORIZED"))
            .andExpect(jsonPath("$.message").value("Authentication required or credentials invalid"));
    }

    @Test
    @DisplayName("7. Login with unknown email returns identical 401 error envelope")
    void loginUnknownEmailReturnsIdentical401() throws Exception {
        String loginJson = """
            {
                "email": "nonexistent.user.12345@example.com",
                "password": "WrongPassword999!"
            }
            """;

        mockMvc.perform(post("/api/v1/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content(loginJson))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.code").value("UNAUTHORIZED"))
            .andExpect(jsonPath("$.message").value("Authentication required or credentials invalid"));
    }

    @Test
    @DisplayName("8. Account is locked for 15 minutes after 5 consecutive failed login attempts")
    void lockoutAfter5Failures() throws Exception {
        String password = "ValidPassword123!";
        String email = registerAndGetEmail(password);

        String wrongJson = """
            {
                "email": "%s",
                "password": "WrongPassword123!"
            }
            """.formatted(email);

        // 5 consecutive failures
        for (int i = 0; i < 5; i++) {
            mockMvc.perform(post("/api/v1/auth/login")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(wrongJson))
                .andExpect(status().isUnauthorized());
        }

        // Even with correct password, account must be locked
        String correctJson = """
            {
                "email": "%s",
                "password": "%s"
            }
            """.formatted(email, password);

        mockMvc.perform(post("/api/v1/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content(correctJson))
            .andExpect(status().isUnauthorized());

        // Verify locked_until is set in database
        var user = userRepository.findByEmail(email).orElseThrow();
        assertThat(user.lockedUntil()).isNotNull();
        assertThat(user.failedLoginCount()).isGreaterThanOrEqualTo(5);
    }

    // -------------------------------------------------------------------------
    // 3. Authorization & Protected Endpoints
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("9. Protected admin endpoint without token returns 401")
    void protectedEndpointWithoutTokenReturns401() throws Exception {
        mockMvc.perform(get("/api/v1/admin/ping"))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));
    }

    @Test
    @DisplayName("10. Customer calling admin endpoint returns 403 Forbidden")
    void customerAccessingAdminEndpointReturns403() throws Exception {
        String email = registerAndGetEmail("ValidPassword123!");
        var user = userRepository.findByEmail(email).orElseThrow();
        String customerJwt = jwtTokenProvider.generateAccessToken(user.id(), user.email(), user.roles());

        mockMvc.perform(get("/api/v1/admin/ping")
                .header("Authorization", "Bearer " + customerJwt))
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    }

    @Test
    @DisplayName("11. Admin calling admin endpoint returns 200 OK")
    void adminAccessingAdminEndpointReturns200() throws Exception {
        var adminUser = userRepository.findByEmail("admin@corebank.local")
            .orElseThrow(() -> new IllegalStateException("Admin bootstrap user not found"));
        String adminJwt = jwtTokenProvider.generateAccessToken(adminUser.id(), adminUser.email(), adminUser.roles());

        mockMvc.perform(get("/api/v1/admin/ping")
                .header("Authorization", "Bearer " + adminJwt))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("ok"))
            .andExpect(jsonPath("$.role").value("admin"));
    }

    @Test
    @DisplayName("12. Tampered or expired token returns 401 Unauthorized")
    void tamperedOrExpiredTokenReturns401() throws Exception {
        mockMvc.perform(get("/api/v1/admin/ping")
                .header("Authorization", "Bearer tampered.malformed.token"))
            .andExpect(status().isUnauthorized());
    }

    // -------------------------------------------------------------------------
    // 4. Refresh Token Rotation & Invalidation
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("13. Refresh rotation works: issues new access token and rotated cookie")
    void refreshRotationWorks() throws Exception {
        String password = "ValidPassword123!";
        String email = registerAndGetEmail(password);

        MvcResult loginResult = mockMvc.perform(post("/api/v1/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"email":"%s","password":"%s"}
                    """.formatted(email, password)))
            .andExpect(status().isOk())
            .andReturn();

        Cookie refreshCookie = loginResult.getResponse().getCookie("refreshToken");
        assertThat(refreshCookie).isNotNull();

        MvcResult refreshResult = mockMvc.perform(post("/api/v1/auth/refresh")
                .cookie(refreshCookie)
                .header("Origin", "http://localhost:4200"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.accessToken").isString())
            .andReturn();

        Cookie rotatedCookie = extractRefreshCookie(refreshResult);
        assertThat(rotatedCookie).isNotNull();
        assertThat(rotatedCookie.getValue()).isNotEqualTo(refreshCookie.getValue());
    }

    @Test
    @DisplayName("14. Reused refresh token revokes entire family and returns 401")
    void reusedRefreshTokenRevokesFamily() throws Exception {
        String password = "ValidPassword123!";
        String email = registerAndGetEmail(password);

        MvcResult loginResult = mockMvc.perform(post("/api/v1/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"email":"%s","password":"%s"}
                    """.formatted(email, password)))
            .andExpect(status().isOk())
            .andReturn();

        Cookie originalCookie = loginResult.getResponse().getCookie("refreshToken");
        assertThat(originalCookie).isNotNull();

        // Legitimate rotation (T1 -> T2)
        MvcResult refreshResult = mockMvc.perform(post("/api/v1/auth/refresh")
                .cookie(originalCookie)
                .header("Origin", "http://localhost:4200"))
            .andExpect(status().isOk())
            .andReturn();

        Cookie secondCookie = extractRefreshCookie(refreshResult);
        assertThat(secondCookie).isNotNull();

        // Malicious reuse of T1
        mockMvc.perform(post("/api/v1/auth/refresh")
                .cookie(originalCookie)
                .header("Origin", "http://localhost:4200"))
            .andExpect(status().isUnauthorized());

        // Entire family revoked -> T2 is now invalid as well
        mockMvc.perform(post("/api/v1/auth/refresh")
                .cookie(secondCookie)
                .header("Origin", "http://localhost:4200"))
            .andExpect(status().isUnauthorized());
    }

    @Test
    @DisplayName("15. Logout invalidates refresh token and clears cookie")
    void logoutInvalidatesRefresh() throws Exception {
        String password = "ValidPassword123!";
        String email = registerAndGetEmail(password);

        MvcResult loginResult = mockMvc.perform(post("/api/v1/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"email":"%s","password":"%s"}
                    """.formatted(email, password)))
            .andExpect(status().isOk())
            .andReturn();

        Cookie cookie = extractRefreshCookie(loginResult);
        assertThat(cookie).isNotNull();

        // Logout
        MvcResult logoutResult = mockMvc.perform(post("/api/v1/auth/logout")
                .cookie(cookie)
                .header("Origin", "http://localhost:4200"))
            .andExpect(status().isOk())
            .andReturn();

        Cookie clearedCookie = extractRefreshCookie(logoutResult);
        assertThat(clearedCookie).isNotNull();
        assertThat(clearedCookie.getMaxAge()).isEqualTo(0);

        // Subsequent refresh with logged-out token fails
        mockMvc.perform(post("/api/v1/auth/refresh")
                .cookie(cookie)
                .header("Origin", "http://localhost:4200"))
            .andExpect(status().isUnauthorized());
    }

    // -------------------------------------------------------------------------
    // 5. Rate Limiting & Admin Bootstrap
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("16. Rate limiter returns 429 after 10 requests per minute from same IP")
    void rateLimiterReturns429() throws Exception {
        String json = """
            {"email":"test.ratelimit@example.com","password":"dummy"}
            """;

        // 10 requests within limit
        for (int i = 0; i < 10; i++) {
            mockMvc.perform(post("/api/v1/auth/login")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(json))
                .andExpect(status().isUnauthorized());
        }

        // 11th request triggers rate limiter
        mockMvc.perform(post("/api/v1/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json))
            .andExpect(status().isTooManyRequests())
            .andExpect(jsonPath("$.code").value("RATE_LIMIT_EXCEEDED"));
    }

    @Test
    @DisplayName("17. Error envelope shape complies with standard specification")
    void errorEnvelopeShapeVerified() throws Exception {
        MvcResult result = mockMvc.perform(get("/api/v1/admin/ping"))
            .andExpect(status().isUnauthorized())
            .andReturn();

        JsonNode root = objectMapper.readTree(result.getResponse().getContentAsString());
        assertThat(root.has("code")).isTrue();
        assertThat(root.has("status")).isTrue();
        assertThat(root.has("message")).isTrue();
        assertThat(root.has("correlationId")).isTrue();
    }

    @Test
    @DisplayName("18. Admin bootstrap creates exactly one administrator user on startup")
    void adminBootstrapCreatesAdmin() {
        int adminCount = userRepository.countAdmins();
        assertThat(adminCount).isEqualTo(1);
    }
}
