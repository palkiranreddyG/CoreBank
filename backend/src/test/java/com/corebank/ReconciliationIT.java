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

    @Autowired
    private TestSupport testSupport;

    @BeforeEach
    void resetRateLimiter() {
        rateLimitFilter.clear();
    }

    private String getAdminToken() {
        return testSupport.getAdmin().token();
    }

    private record TestCustomer(Long userId, Long customerId, String token, Long primaryAccountId) {}

    private TestCustomer registerCustomer() {
        TestSupport.TestCustomer c = testSupport.createApprovedCustomer("recon");
        return new TestCustomer(c.userId(), c.customerId(), c.token(), c.primaryAccountId());
    }

    private Long openAccount(TestCustomer customer, String type) {
        if ("SAVINGS".equalsIgnoreCase(type)) {
            return customer.primaryAccountId();
        }
        return testSupport.openAdditionalAccount(
            new TestSupport.TestCustomer(customer.userId(), customer.customerId(), "", "", "", customer.token(),
                new com.corebank.common.security.CurrentUser(customer.userId(), customer.customerId(), "", java.util.Set.of("CUSTOMER")),
                customer.primaryAccountId(), "", TestSupport.DEFAULT_MPIN),
            type
        ).id();
    }

    private void performDeposit(TestCustomer customer, Long accountId, BigDecimal amount) {
        testSupport.branchDeposit(accountId, amount, "Reconciliation Test Deposit");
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

