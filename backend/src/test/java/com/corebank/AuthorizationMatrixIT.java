package com.corebank;

import com.corebank.common.security.RateLimitFilter;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import java.util.UUID;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class AuthorizationMatrixIT {

    @Autowired private MockMvc mockMvc;
    @Autowired private RateLimitFilter rateLimitFilter;
    @Autowired private TestSupport testSupport;

    @BeforeEach
    void reset() {
        rateLimitFilter.clear();
    }

    @Test
    @DisplayName("Authorization matrix: CUSTOMER, TELLER, ADMIN across all endpoints")
    void authorizationMatrixEnforced() throws Exception {
        TestSupport.TestCustomer customer = testSupport.createApprovedCustomer("authmat");
        TestSupport.TestEmployee teller = testSupport.createTeller();
        TestSupport.TestEmployee admin = testSupport.getAdmin();
        Long acctId = customer.primaryAccountId();

        // 1. Endpoints allowed for TELLER and ADMIN, forbidden (403) for CUSTOMER, 401 anon
        for (String getUrl : new String[]{
            "/api/v1/admin/customers",
            "/api/v1/admin/customers/" + customer.customerId(),
            "/api/v1/admin/accounts",
            "/api/v1/admin/transactions",
            "/api/v1/admin/kyc/submissions"
        }) {
            mockMvc.perform(get(getUrl)).andExpect(status().isUnauthorized());
            mockMvc.perform(get(getUrl).header("Authorization", "Bearer " + customer.token()))
                .andExpect(status().isForbidden());
            mockMvc.perform(get(getUrl).header("Authorization", "Bearer " + teller.token()))
                .andExpect(status().isOk());
            mockMvc.perform(get(getUrl).header("Authorization", "Bearer " + admin.token()))
                .andExpect(status().isOk());
        }

        // Branch deposit/withdrawal: TELLER & ADMIN allowed, CUSTOMER 403
        mockMvc.perform(post("/api/v1/admin/accounts/" + acctId + "/branch-deposits")
                .header("Authorization", "Bearer " + customer.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"amount":100.00,"paymentMethod":"CASH","receiptReference":"MAT-C1"}
                    """))
            .andExpect(status().isForbidden());

        mockMvc.perform(post("/api/v1/admin/accounts/" + acctId + "/branch-deposits")
                .header("Authorization", "Bearer " + teller.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"amount":100.00,"paymentMethod":"CASH","receiptReference":"MAT-T1-%s"}
                    """.formatted(UUID.randomUUID().toString().substring(0, 8))))
            .andExpect(status().isCreated());

        mockMvc.perform(post("/api/v1/admin/accounts/" + acctId + "/branch-deposits")
                .header("Authorization", "Bearer " + admin.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"amount":100.00,"paymentMethod":"CASH","receiptReference":"MAT-A1-%s"}
                    """.formatted(UUID.randomUUID().toString().substring(0, 8))))
            .andExpect(status().isCreated());

        // 2. ADMIN-only endpoints: TELLER and CUSTOMER must both get 403
        for (String adminGetUrl : new String[]{
            "/api/v1/admin/interest/config",
            "/api/v1/admin/audit",
            "/api/v1/admin/reports/stats",
            "/api/v1/admin/reports/monthly-summary?year=2026",
            "/api/v1/admin/reports/top-accounts",
            "/api/v1/admin/reports/interest?month=2026-11",
            "/api/v1/admin/reconciliation"
        }) {
            mockMvc.perform(get(adminGetUrl).header("Authorization", "Bearer " + customer.token()))
                .andExpect(status().isForbidden());
            mockMvc.perform(get(adminGetUrl).header("Authorization", "Bearer " + teller.token()))
                .andExpect(status().isForbidden());
            mockMvc.perform(get(adminGetUrl).header("Authorization", "Bearer " + admin.token()))
                .andExpect(status().isOk());
        }

        // TELLER cannot approve/reject KYC or freeze/unfreeze/close accounts
        mockMvc.perform(post("/api/v1/admin/kyc/1/approve")
                .header("Authorization", "Bearer " + teller.token()))
            .andExpect(status().isForbidden());
        mockMvc.perform(post("/api/v1/admin/kyc/1/reject")
                .header("Authorization", "Bearer " + teller.token())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"reason":"Teller cannot reject"}
                    """))
            .andExpect(status().isForbidden());

        for (String lifecycleAction : new String[]{"freeze", "unfreeze", "close"}) {
            mockMvc.perform(post("/api/v1/admin/accounts/" + acctId + "/" + lifecycleAction)
                    .header("Authorization", "Bearer " + teller.token())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("""
                        {"reason":"Teller attempt"}
                        """))
                .andExpect(status().isForbidden());
        }

        // TELLER cannot trigger interest run
        mockMvc.perform(post("/api/v1/admin/interest/run")
                .header("Authorization", "Bearer " + teller.token())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"month":"2025-01"}
                    """))
            .andExpect(status().isForbidden());

        // 3. TELLER/ADMIN cannot invoke customer-only endpoints (403)
        mockMvc.perform(post("/api/v1/transfers/verify-recipient")
                .header("Authorization", "Bearer " + teller.token())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"accountNumber":"%s"}
                    """.formatted(customer.primaryAccountNumber())))
            .andExpect(status().isForbidden());
        mockMvc.perform(post("/api/v1/security/mpin")
                .header("Authorization", "Bearer " + teller.token())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"mpin":"482916"}
                    """))
            .andExpect(status().isForbidden());
    }
}
