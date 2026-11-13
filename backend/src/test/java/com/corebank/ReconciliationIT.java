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

import java.math.BigDecimal;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class ReconciliationIT {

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

    @BeforeEach
    void resetRateLimiter() {
        rateLimitFilter.clear();
    }

    private String getAdminToken() {
        var adminUser = userRepository.findByEmail("admin@corebank.local")
            .orElseThrow(() -> new IllegalStateException("Admin bootstrap user not found"));
        return jwtTokenProvider.generateAccessToken(adminUser.id(), adminUser.email(), adminUser.roles());
    }

    private record TestCustomer(Long userId, Long customerId, String token) {}

    private TestCustomer registerCustomer() throws Exception {
        String email = "recon." + UUID.randomUUID().toString().substring(0, 8) + "@example.com";
        String phone = "9" + String.format("%09d", Math.abs(UUID.randomUUID().getLeastSignificantBits()) % 1_000_000_000L);
        String json = """
            {
                "email": "%s",
                "password": "StrongPassword123!",
                "fullName": "Reconciliation Customer",
                "phone": "%s",
                "dateOfBirth": "1991-03-21",
                "address": "12 Residency Road, Bengaluru"
            }
            """.formatted(email, phone);

        MvcResult result = mockMvc.perform(post("/api/v1/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json))
            .andExpect(status().isCreated())
            .andReturn();

        JsonNode root = objectMapper.readTree(result.getResponse().getContentAsString());
        Long userId = root.get("userId").asLong();
        Long customerId = root.get("customerId").asLong();

        var user = userRepository.findById(userId).orElseThrow();
        String token = jwtTokenProvider.generateAccessToken(user.id(), user.email(), user.roles());

        return new TestCustomer(userId, customerId, token);
    }

    private Long openAccount(TestCustomer customer, String type) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/v1/accounts")
                .header("Authorization", "Bearer " + customer.token())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"type":"%s"}
                    """.formatted(type)))
            .andExpect(status().isCreated())
            .andReturn();

        return objectMapper.readTree(result.getResponse().getContentAsString()).get("id").asLong();
    }

    private void performDeposit(TestCustomer customer, Long accountId, BigDecimal amount) throws Exception {
        mockMvc.perform(post("/api/v1/accounts/" + accountId + "/deposits")
                .header("Authorization", "Bearer " + customer.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {
                        "amount": %s,
                        "description": "Reconciliation Test Deposit"
                    }
                    """.formatted(amount.toPlainString())))
            .andExpect(status().isCreated());
    }

    @Test
    @DisplayName("1. Admin reconciliation returns OK on clean data")
    void reconciliationReturnsOkOnCleanData() throws Exception {
        String adminToken = getAdminToken();

        mockMvc.perform(get("/api/v1/admin/reconciliation")
                .header("Authorization", "Bearer " + adminToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("OK"))
            .andExpect(jsonPath("$.accountsChecked").isNumber())
            .andExpect(jsonPath("$.transactionsChecked").isNumber())
            .andExpect(jsonPath("$.mismatches", hasSize(0)));
    }

    @Test
    @DisplayName("2. Reconciliation returns MISMATCH when balance is corrupted, and recovers when restored")
    void reconciliationReturnsMismatchWhenCorrupted() throws Exception {
        String adminToken = getAdminToken();

        TestCustomer customer = registerCustomer();
        Long accountId = openAccount(customer, "SAVINGS");
        performDeposit(customer, accountId, new BigDecimal("500.00"));

        BigDecimal corruptionAmount = new BigDecimal("77.50");

        try {
            // Corrupt the balance directly via SQL without matching ledger entries
            jdbcTemplate.update("UPDATE accounts SET balance = balance + ? WHERE id = ?", corruptionAmount, accountId);

            // Reconciliation must detect MISMATCH
            mockMvc.perform(get("/api/v1/admin/reconciliation")
                    .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("MISMATCH"))
                .andExpect(jsonPath("$.mismatches").isArray())
                .andExpect(result -> {
                    String json = result.getResponse().getContentAsString();
                    assertThat(json).contains(accountId.toString());
                });

        } finally {
            // Restore account balance in finally block
            jdbcTemplate.update("UPDATE accounts SET balance = balance - ? WHERE id = ?", corruptionAmount, accountId);
        }

        // Verify restored state returns OK
        mockMvc.perform(get("/api/v1/admin/reconciliation")
                .header("Authorization", "Bearer " + adminToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("OK"))
            .andExpect(jsonPath("$.mismatches", hasSize(0)));
    }

    @Test
    @DisplayName("3. Customer calling admin reconciliation returns 403 Forbidden")
    void customerCallingReconciliationReturns403() throws Exception {
        TestCustomer customer = registerCustomer();

        mockMvc.perform(get("/api/v1/admin/reconciliation")
                .header("Authorization", "Bearer " + customer.token()))
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    }

    @Test
    @DisplayName("4. Unauthenticated calling admin reconciliation returns 401 Unauthorized")
    void unauthenticatedCallingReconciliationReturns401() throws Exception {
        mockMvc.perform(get("/api/v1/admin/reconciliation"))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));
    }
}

