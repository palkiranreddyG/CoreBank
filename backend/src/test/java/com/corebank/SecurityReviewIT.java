package com.corebank;

import com.corebank.common.security.JwtTokenProvider;
import com.corebank.common.security.RateLimitFilter;
import com.corebank.identity.UserRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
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

import java.time.OffsetDateTime;
import java.util.UUID;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.containsString;

/**
 * SecurityReviewIT — verifies security invariants across endpoints.
 *
 * Tests:
 * 1. No token → 401
 * 2. Tampered / invalid token → 401
 * 3. CUSTOMER cannot access admin endpoints → 403
 * 4. Customer A cannot read Customer B's account → 404
 * 5. Customer A cannot deposit into Customer B's account → 404 (or 422)
 * 6. SUSPENDED user is rejected even with a valid JWT
 * 7. Locked user (failed-login lock) is rejected even with a valid JWT
 * 8. Deposit targeting a SYSTEM account is rejected
 * 9. Security headers present on API responses
 * 10. trust-proxy=false: X-Forwarded-For header ignored
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class SecurityReviewIT {

    @Autowired MockMvc mockMvc;
    @Autowired ObjectMapper objectMapper;
    @Autowired UserRepository userRepository;
    @Autowired JwtTokenProvider jwtTokenProvider;
    @Autowired RateLimitFilter rateLimitFilter;
    @Autowired JdbcTemplate jdbcTemplate;
    @Autowired TestSupport testSupport;

    @BeforeEach
    void resetRateLimiter() {
        rateLimitFilter.clear();
    }

    private record RegResult(Long userId, Long customerId, String token, Long primaryAccountId) {}

    private RegResult registerCustomer(String name) {
        TestSupport.TestCustomer c = testSupport.createApprovedCustomer(
            name.replaceAll("\\s+", "").toLowerCase()
        );
        return new RegResult(c.userId(), c.customerId(), c.token(), c.primaryAccountId());
    }

    private Long openAccount(String token) throws Exception {
        String body = """
            {"type":"CURRENT"}
            """;
        MvcResult res = mockMvc.perform(post("/api/v1/accounts")
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(body))
            .andExpect(status().isCreated())
            .andReturn();
        return objectMapper.readTree(res.getResponse().getContentAsString()).get("id").asLong();
    }

    private String getAdminToken() {
        var admin = userRepository.findByEmail("admin@corebank.local")
            .orElseThrow(() -> new IllegalStateException("Admin bootstrap user not found"));
        return jwtTokenProvider.generateAccessToken(admin.id(), admin.email(), admin.roles());
    }

    // -------------------------------------------------------------------------
    // 1. No token → 401
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("1. No token → 401 on authenticated endpoint")
    void noToken_returns401() throws Exception {
        mockMvc.perform(get("/api/v1/accounts"))
            .andExpect(status().isUnauthorized());
    }

    // -------------------------------------------------------------------------
    // 2. Tampered token → 401
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("2. Tampered JWT → 401")
    void tamperedToken_returns401() throws Exception {
        RegResult customer = registerCustomer("TamperedUser");
        String badToken = customer.token() + "TAMPERED";
        mockMvc.perform(get("/api/v1/accounts")
                .header("Authorization", "Bearer " + badToken))
            .andExpect(status().isUnauthorized());
    }

    // -------------------------------------------------------------------------
    // 3. Customer cannot access admin endpoints → 403
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("3. CUSTOMER role → 403 on admin endpoint")
    void customerOnAdminEndpoint_returns403() throws Exception {
        RegResult customer = registerCustomer("CustomerUser");
        mockMvc.perform(get("/api/v1/admin/customers")
                .header("Authorization", "Bearer " + customer.token()))
            .andExpect(status().isForbidden());
    }

    // -------------------------------------------------------------------------
    // 4. Customer A cannot read Customer B's account → 404
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("4. Customer A cannot read Customer B account → 404")
    void crossCustomerAccountRead_returns404() throws Exception {
        RegResult alice = registerCustomer("AliceSec");
        RegResult bob = registerCustomer("BobSec");
        Long bobAccountId = openAccount(bob.token());

        mockMvc.perform(get("/api/v1/accounts/" + bobAccountId)
                .header("Authorization", "Bearer " + alice.token()))
            .andExpect(status().isNotFound());
    }

    // -------------------------------------------------------------------------
    // 5. Removed customer deposit endpoint returns 404; branch deposit by customer returns 403
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("5. Customer deposit endpoint removed (404) and customer branch-deposit rejected (403)")
    void crossCustomerDeposit_rejected() throws Exception {
        RegResult alice = registerCustomer("AliceDeposit");
        RegResult bob = registerCustomer("BobDeposit");
        Long bobAccountId = openAccount(bob.token());

        String body = """
            {"amount":100.00,"description":"Cross-customer test"}
            """;

        mockMvc.perform(post("/api/v1/accounts/" + bobAccountId + "/deposits")
                .header("Authorization", "Bearer " + alice.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content(body))
            .andExpect(status().isNotFound());

        mockMvc.perform(post("/api/v1/admin/accounts/" + bobAccountId + "/branch-deposits")
                .header("Authorization", "Bearer " + alice.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"amount":100.00,"paymentMethod":"CASH","receiptReference":"RCPT-SEC-01"}
                    """))
            .andExpect(status().isForbidden());
    }

    // -------------------------------------------------------------------------
    // 6. DISABLED / locked user is rejected even with valid JWT
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("6. DISABLED user with valid JWT → 401 (rejected by JwtAuthenticationFilter)")
    void disabledUser_validJwt_returns401() throws Exception {
        RegResult customer = registerCustomer("DisabledUser");
        // Disable user via JDBC
        jdbcTemplate.update("UPDATE users SET status = 'DISABLED' WHERE id = ?", customer.userId());

        mockMvc.perform(get("/api/v1/accounts")
                .header("Authorization", "Bearer " + customer.token()))
            .andExpect(status().isUnauthorized());

        // Restore
        jdbcTemplate.update("UPDATE users SET status = 'ACTIVE' WHERE id = ?", customer.userId());
    }

    // -------------------------------------------------------------------------
    // 7. Locked user (account lockout) is rejected even with valid JWT
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("7. Locked user with valid JWT → 401 (rejected by JwtAuthenticationFilter)")
    void lockedUser_validJwt_returns401() throws Exception {
        RegResult customer = registerCustomer("LockedUser");
        // Lock the user via JDBC (future lockout)
        jdbcTemplate.update("UPDATE users SET locked_until = ? WHERE id = ?",
            OffsetDateTime.now().plusHours(1), customer.userId());

        mockMvc.perform(get("/api/v1/accounts")
                .header("Authorization", "Bearer " + customer.token()))
            .andExpect(status().isUnauthorized());

        // Restore
        jdbcTemplate.update("UPDATE users SET locked_until = NULL WHERE id = ?", customer.userId());
    }

    // -------------------------------------------------------------------------
    // 8. Branch deposit to SYSTEM account is rejected (422)
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("8. Branch deposit targeting SYSTEM account → 422")
    void depositToSystemAccount_rejected() throws Exception {
        TestSupport.TestEmployee teller = testSupport.createTeller();
        Long systemAccountId = jdbcTemplate.queryForObject(
            "SELECT id FROM accounts WHERE kind = 'SYSTEM' LIMIT 1", Long.class);

        if (systemAccountId == null) {
            return;
        }

        String body = """
            {"amount":100.00,"paymentMethod":"CASH","receiptReference":"RCPT-SYS-01","remarks":"System account attack"}
            """;

        mockMvc.perform(post("/api/v1/admin/accounts/" + systemAccountId + "/branch-deposits")
                .header("Authorization", "Bearer " + teller.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content(body))
            .andExpect(status().isUnprocessableEntity());
    }

    // -------------------------------------------------------------------------
    // 9. Security headers present on API responses
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("9. Security headers present on /api/** responses")
    void securityHeaders_presentOnApiResponse() throws Exception {
        mockMvc.perform(get("/api/v1/accounts")
                .header("Authorization", "Bearer invalid"))
            .andExpect(header().string("X-Content-Type-Options", "nosniff"))
            .andExpect(header().string("X-Frame-Options", "DENY"))
            .andExpect(header().string("Referrer-Policy", "no-referrer"))
            .andExpect(header().exists("Cache-Control"));
    }

    // -------------------------------------------------------------------------
    // 10. trust-proxy=false: spoofed X-Forwarded-For doesn't escape rate limiting
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("10. With trust-proxy=false, spoofed X-Forwarded-For does not bypass rate limit")
    void rateLimit_notBypassedViaSpoofedForwardedFor() throws Exception {
        // fire 10 requests from "real" remote addr (127.0.0.1) to consume rate limit
        for (int i = 0; i < 10; i++) {
            mockMvc.perform(post("/api/v1/auth/login")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"email\":\"x@x.com\",\"password\":\"wrong\"}"))
                .andReturn(); // ignore result
        }
        // 11th request with a spoofed X-Forwarded-For should STILL be rate limited
        // (because trust-proxy=false → remote addr is used → still same 127.0.0.1)
        int status = mockMvc.perform(post("/api/v1/auth/login")
                .header("X-Forwarded-For", "192.168.100.100")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"x@x.com\",\"password\":\"wrong\"}"))
            .andReturn().getResponse().getStatus();

        assert status == 429 : "Expected 429 (rate limit) but got " + status;
    }

    // -------------------------------------------------------------------------
    // 11. Admin-only: ADMIN can access admin customers endpoint
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("11. ADMIN can access /api/v1/admin/customers")
    void adminCanAccessAdminEndpoint() throws Exception {
        mockMvc.perform(get("/api/v1/admin/customers")
                .header("Authorization", "Bearer " + getAdminToken()))
            .andExpect(status().isOk());
    }

    // -------------------------------------------------------------------------
    // 12. Error responses do not contain stack traces
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("12. Error response body has no stack trace")
    void errorResponse_noStackTrace() throws Exception {
        String body = mockMvc.perform(get("/api/v1/accounts")
                .header("Authorization", "Bearer bad.token.here"))
            .andReturn().getResponse().getContentAsString();

        assert !body.contains("at com.corebank") : "Response contains stack trace: " + body;
        assert !body.contains("java.lang.") || body.length() < 500 : "Response may contain exception details";
    }
}

