package com.corebank;

import com.corebank.account.AccountRepository;
import com.corebank.common.security.RateLimitFilter;
import com.corebank.customer.ProfileCompletionRequest;
import com.corebank.customer.CustomerService;
import com.corebank.kyc.KycService;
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

import java.math.BigDecimal;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class BranchOperationsIT {

    @Autowired private MockMvc mockMvc;
    @Autowired private AccountRepository accountRepository;
    @Autowired private CustomerService customerService;
    @Autowired private KycService kycService;
    @Autowired private JdbcTemplate jdbcTemplate;
    @Autowired private RateLimitFilter rateLimitFilter;
    @Autowired private TestSupport testSupport;

    @BeforeEach
    void reset() {
        rateLimitFilter.clear();
    }

    @Test
    @DisplayName("Branch ops: receipt uniqueness per type, unapproved customer rejected, audit + notification written")
    void branchOperationRulesAndMetadata() throws Exception {
        TestSupport.TestCustomer customer = testSupport.createApprovedCustomer("branch1");
        TestSupport.TestEmployee teller = testSupport.createTeller();
        Long acctId = customer.primaryAccountId();

        String sharedReceipt = "RCPT-" + UUID.randomUUID().toString().substring(0, 10);

        // Deposit with CHEQUE succeeds
        mockMvc.perform(post("/api/v1/admin/accounts/" + acctId + "/branch-deposits")
                .header("Authorization", "Bearer " + teller.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"amount":1000.00,"paymentMethod":"CHEQUE","receiptReference":"%s","remarks":"Cheque 123"}
                    """.formatted(sharedReceipt)))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.paymentMethod").value("CHEQUE"))
            .andExpect(jsonPath("$.receiptReference").value(sharedReceipt));

        // Duplicate receiptReference for DEPOSIT -> 409 Conflict
        mockMvc.perform(post("/api/v1/admin/accounts/" + acctId + "/branch-deposits")
                .header("Authorization", "Bearer " + teller.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"amount":500.00,"paymentMethod":"CASH","receiptReference":"%s"}
                    """.formatted(sharedReceipt)))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.code").value("DUPLICATE_RECEIPT_REFERENCE"));

        // Same receiptReference for WITHDRAWAL is allowed (unique per operation type)
        mockMvc.perform(post("/api/v1/admin/accounts/" + acctId + "/branch-withdrawals")
                .header("Authorization", "Bearer " + teller.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"amount":200.00,"paymentMethod":"CASH","receiptReference":"%s"}
                    """.formatted(sharedReceipt)))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.balanceAfter").value(800.00));

        // Invalid paymentMethod -> 400
        mockMvc.perform(post("/api/v1/admin/accounts/" + acctId + "/branch-deposits")
                .header("Authorization", "Bearer " + teller.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"amount":100.00,"paymentMethod":"CRYPTO","receiptReference":"RCPT-BAD-PM"}
                    """))
            .andExpect(status().isBadRequest());

        // Customer notified and audit written with receiptReference
        Integer notifCount = jdbcTemplate.queryForObject(
            "SELECT COUNT(*) FROM notifications WHERE user_id = ? AND type = 'BRANCH_DEPOSIT'",
            Integer.class, customer.userId());
        assertThat(notifCount).isGreaterThanOrEqualTo(1);

        Integer auditCount = jdbcTemplate.queryForObject(
            "SELECT COUNT(*) FROM audit_logs WHERE actor_user_id = ? AND action = 'BRANCH_DEPOSIT' AND details::text LIKE ?",
            Integer.class, teller.userId(), "%" + sharedReceipt + "%");
        assertThat(auditCount).isEqualTo(1);

        // Unapproved customer account (e.g., status reverted or not KYC_APPROVED) -> 422 CUSTOMER_KYC_NOT_APPROVED
        jdbcTemplate.update("UPDATE customers SET status = 'KYC_PENDING' WHERE id = ?", customer.customerId());
        mockMvc.perform(post("/api/v1/admin/accounts/" + acctId + "/branch-deposits")
                .header("Authorization", "Bearer " + teller.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"amount":100.00,"paymentMethod":"CASH","receiptReference":"RCPT-UNAPP-%s"}
                    """.formatted(UUID.randomUUID().toString().substring(0, 8))))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.code").value("CUSTOMER_KYC_NOT_APPROVED"));
    }
}
