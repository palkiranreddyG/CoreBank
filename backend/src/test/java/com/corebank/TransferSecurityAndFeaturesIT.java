package com.corebank;

import com.corebank.account.LuhnUtils;
import com.corebank.common.security.RateLimitFilter;
import com.corebank.ledger.RecipientVerificationRateLimiter;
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

import java.math.BigDecimal;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class TransferSecurityAndFeaturesIT {

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private JdbcTemplate jdbcTemplate;
    @Autowired private RateLimitFilter rateLimitFilter;
    @Autowired private RecipientVerificationRateLimiter recipientRateLimiter;
    @Autowired private TestSupport testSupport;

    @BeforeEach
    void reset() {
        rateLimitFilter.clear();
        recipientRateLimiter.clear();
    }

    @Test
    @DisplayName("Recipient verify: identical 422 for unknown/frozen/closed/self/system/unapproved; rate limit + 20-failure lock")
    void recipientVerifyAntiEnumerationAndRateLimits() throws Exception {
        TestSupport.TestCustomer caller = testSupport.createApprovedCustomer("rvcaller");
        TestSupport.TestCustomer frozenCust = testSupport.createApprovedCustomer("rvfrz");
        TestSupport.TestCustomer closedCust = testSupport.createApprovedCustomer("rvcls");
        TestSupport.TestCustomer unapprovedCust = testSupport.createApprovedCustomer("rvunapp");

        jdbcTemplate.update("UPDATE accounts SET status = 'FROZEN' WHERE id = ?", frozenCust.primaryAccountId());
        jdbcTemplate.update("UPDATE accounts SET status = 'CLOSED', closed_at = now() WHERE id = ?", closedCust.primaryAccountId());
        jdbcTemplate.update("UPDATE customers SET status = 'KYC_PENDING' WHERE id = ?", unapprovedCust.customerId());

        String unknownValid = LuhnUtils.generateAccountNumber(999998888L);
        String systemAccount = "000000000001";

        // Bad format / Luhn -> 422 INVALID_ACCOUNT_NUMBER
        mockMvc.perform(post("/api/v1/transfers/verify-recipient")
                .header("Authorization", "Bearer " + caller.token())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"accountNumber":"12345"}
                    """))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.code").value("INVALID_ACCOUNT_NUMBER"));

        // Collect response bodies for all unavailable cases — must be identical (ignoring correlationId)
        String expectedMsg = null;
        for (String target : new String[]{
            unknownValid,
            frozenCust.primaryAccountNumber(),
            closedCust.primaryAccountNumber(),
            caller.primaryAccountNumber(),
            systemAccount,
            unapprovedCust.primaryAccountNumber()
        }) {
            MvcResult res = mockMvc.perform(post("/api/v1/transfers/verify-recipient")
                    .header("Authorization", "Bearer " + caller.token())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("""
                        {"accountNumber":"%s"}
                        """.formatted(target)))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("RECIPIENT_UNAVAILABLE"))
                .andReturn();
            JsonNode node = objectMapper.readTree(res.getResponse().getContentAsString());
            String msg = node.get("message").asText();
            if (expectedMsg == null) expectedMsg = msg;
            assertThat(msg).isEqualTo(expectedMsg);
        }

        // Per-user rate limit (10/min): reset and fire 10 valid lookups, 11th returns 429
        recipientRateLimiter.clear();
        TestSupport.TestCustomer validDst = testSupport.createApprovedCustomer("rvdst");
        for (int i = 0; i < 10; i++) {
            mockMvc.perform(post("/api/v1/transfers/verify-recipient")
                    .header("Authorization", "Bearer " + caller.token())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("""
                        {"accountNumber":"%s"}
                        """.formatted(validDst.primaryAccountNumber())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.registeredName").value(validDst.fullName()))
                .andExpect(jsonPath("$.maskedAccountNumber").value("****" + validDst.primaryAccountNumber().substring(8)))
                .andExpect(jsonPath("$.verificationToken").isString());
        }
        mockMvc.perform(post("/api/v1/transfers/verify-recipient")
                .header("Authorization", "Bearer " + caller.token())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"accountNumber":"%s"}
                    """.formatted(validDst.primaryAccountNumber())))
            .andExpect(status().isTooManyRequests())
            .andExpect(jsonPath("$.code").value("RATE_LIMIT_EXCEEDED"));

        // Per-IP limit (30/min) across distinct users from same IP
        recipientRateLimiter.clear();
        for (int i = 0; i < 6; i++) {
            TestSupport.TestCustomer u = testSupport.createApprovedCustomer("ipuser" + i);
            for (int j = 0; j < 5; j++) {
                mockMvc.perform(post("/api/v1/transfers/verify-recipient")
                        .header("Authorization", "Bearer " + u.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                            {"accountNumber":"%s"}
                            """.formatted(validDst.primaryAccountNumber())))
                    .andExpect(status().isOk());
            }
        }
        TestSupport.TestCustomer uExtra = testSupport.createApprovedCustomer("ipextra");
        mockMvc.perform(post("/api/v1/transfers/verify-recipient")
                .header("Authorization", "Bearer " + uExtra.token())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"accountNumber":"%s"}
                    """.formatted(validDst.primaryAccountNumber())))
            .andExpect(status().isTooManyRequests());

        // 20 failed lookups lock user for 30 minutes even after per-minute window isn't exceeded (simulate 20 failures across batches)
        recipientRateLimiter.clear();
        // Fire 9 failures, clear only per-min/per-ip via 3 users or test 10th? Wait: per-user/min is 10, so test 20 failures by using direct service or checking lock at 20!
        // Note: 10/min means HTTP stops at 11th/min; calling recipientRateLimiter.recordFailureAndCheckLock or verifying via service for 1..19 then 20th HTTP call:
        for (int i = 0; i < 19; i++) {
            recipientRateLimiter.recordFailureAndCheckLock(caller.userId());
        }
        // 20th failure over HTTP triggers 429 and locks caller for 30 minutes
        mockMvc.perform(post("/api/v1/transfers/verify-recipient")
                .header("Authorization", "Bearer " + caller.token())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"accountNumber":"%s"}
                    """.formatted(unknownValid)))
            .andExpect(status().isTooManyRequests());

        // Subsequent valid lookup by locked caller also returns 429
        mockMvc.perform(post("/api/v1/transfers/verify-recipient")
                .header("Authorization", "Bearer " + caller.token())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"accountNumber":"%s"}
                    """.formatted(validDst.primaryAccountNumber())))
            .andExpect(status().isTooManyRequests());
    }

    @Test
    @DisplayName("Verification token: reuse, expiry, and other-user usage rejected")
    void verificationTokenReuseExpiryAndOtherUserRejected() throws Exception {
        TestSupport.TestCustomer src = testSupport.createApprovedCustomer("vtsrc");
        TestSupport.TestCustomer dst = testSupport.createApprovedCustomer("vtdst");
        TestSupport.TestCustomer other = testSupport.createApprovedCustomer("vtoth");
        testSupport.branchDeposit(src.primaryAccountId(), "5000.00");
        testSupport.branchDeposit(other.primaryAccountId(), "5000.00");

        String token1 = testSupport.verifyRecipientToken(src, dst.primaryAccountNumber());

        // Other user cannot use src's verification token
        mockMvc.perform(post("/api/v1/transfers")
                .header("Authorization", "Bearer " + other.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"fromAccountId":%d,"toAccountNumber":"%s","amount":100.00,"verificationToken":"%s","mpin":"%s"}
                    """.formatted(other.primaryAccountId(), dst.primaryAccountNumber(), token1, other.mpin())))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.code").value("INVALID_VERIFICATION_TOKEN"));

        // Valid transfer consumes token1
        mockMvc.perform(post("/api/v1/transfers")
                .header("Authorization", "Bearer " + src.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"fromAccountId":%d,"toAccountNumber":"%s","amount":100.00,"verificationToken":"%s","mpin":"%s"}
                    """.formatted(src.primaryAccountId(), dst.primaryAccountNumber(), token1, src.mpin())))
            .andExpect(status().isCreated());

        // Reuse of token1 rejected
        mockMvc.perform(post("/api/v1/transfers")
                .header("Authorization", "Bearer " + src.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"fromAccountId":%d,"toAccountNumber":"%s","amount":100.00,"verificationToken":"%s","mpin":"%s"}
                    """.formatted(src.primaryAccountId(), dst.primaryAccountNumber(), token1, src.mpin())))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.code").value("INVALID_VERIFICATION_TOKEN"));

        // Expired token rejected
        String token2 = testSupport.verifyRecipientToken(src, dst.primaryAccountNumber());
        jdbcTemplate.update(
            "UPDATE recipient_verification_tokens SET expires_at = now() - INTERVAL '1 minute' WHERE caller_user_id = ? AND used_at IS NULL",
            src.userId());
        mockMvc.perform(post("/api/v1/transfers")
                .header("Authorization", "Bearer " + src.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"fromAccountId":%d,"toAccountNumber":"%s","amount":100.00,"verificationToken":"%s","mpin":"%s"}
                    """.formatted(src.primaryAccountId(), dst.primaryAccountNumber(), token2, src.mpin())))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.code").value("INVALID_VERIFICATION_TOKEN"));
    }

    @Test
    @DisplayName("MPIN: weak MPIN rejected, BCrypt stored, PUT change, 3-failure 30-min lockout, reset on success")
    void mpinWeakChangeLockoutAndReset() throws Exception {
        TestSupport.TestCustomer unapproved = testSupport.createVerifiedCustomerWithoutKyc("mpinunapp", "StrongPassword123!");
        mockMvc.perform(post("/api/v1/security/mpin")
                .header("Authorization", "Bearer " + unapproved.token())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"mpin":"482916"}
                    """))
            .andExpect(status().isUnprocessableEntity());

        TestSupport.TestCustomer src = testSupport.createApprovedCustomer("mpinsrc", "StrongPassword123!", "482916");
        TestSupport.TestCustomer dst = testSupport.createApprovedCustomer("mpindst");
        testSupport.branchDeposit(src.primaryAccountId(), "5000.00");

        // BCrypt hash stored
        String hash = jdbcTemplate.queryForObject("SELECT mpin_hash FROM user_mpins WHERE user_id = ?", String.class, src.userId());
        assertThat(hash).startsWith("$2").isNotEqualTo("482916");

        // Weak MPINs rejected on change
        for (String weak : new String[]{"000000", "123456", "654321", "111111", "121212", "123123"}) {
            mockMvc.perform(put("/api/v1/security/mpin")
                    .header("Authorization", "Bearer " + src.token())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("""
                        {"currentMpin":"482916","password":"StrongPassword123!","newMpin":"%s"}
                        """.formatted(weak)))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("WEAK_MPIN"));
        }

        // Valid change succeeds
        mockMvc.perform(put("/api/v1/security/mpin")
                .header("Authorization", "Bearer " + src.token())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"currentMpin":"482916","password":"StrongPassword123!","newMpin":"739284"}
                    """))
            .andExpect(status().isOk());

        // 2 wrong MPINs, then 1 right MPIN -> succeeds and resets failed_attempts to 0
        String vToken = testSupport.verifyRecipientToken(src, dst.primaryAccountNumber());
        for (int i = 0; i < 2; i++) {
            mockMvc.perform(post("/api/v1/transfers")
                    .header("Authorization", "Bearer " + src.token())
                    .header("Idempotency-Key", UUID.randomUUID().toString())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("""
                        {"fromAccountId":%d,"toAccountNumber":"%s","amount":100.00,"verificationToken":"%s","mpin":"999991"}
                        """.formatted(src.primaryAccountId(), dst.primaryAccountNumber(), vToken)))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_MPIN"));
        }
        mockMvc.perform(post("/api/v1/transfers")
                .header("Authorization", "Bearer " + src.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"fromAccountId":%d,"toAccountNumber":"%s","amount":100.00,"verificationToken":"%s","mpin":"739284"}
                    """.formatted(src.primaryAccountId(), dst.primaryAccountNumber(), vToken)))
            .andExpect(status().isCreated());
        Integer attempts = jdbcTemplate.queryForObject("SELECT failed_attempts FROM user_mpins WHERE user_id = ?", Integer.class, src.userId());
        assertThat(attempts).isZero();

        // 3 wrong MPINs lock MPIN for 30 minutes
        String vToken2 = testSupport.verifyRecipientToken(src, dst.primaryAccountNumber());
        for (int i = 0; i < 2; i++) {
            mockMvc.perform(post("/api/v1/transfers")
                    .header("Authorization", "Bearer " + src.token())
                    .header("Idempotency-Key", UUID.randomUUID().toString())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("""
                        {"fromAccountId":%d,"toAccountNumber":"%s","amount":100.00,"verificationToken":"%s","mpin":"999991"}
                        """.formatted(src.primaryAccountId(), dst.primaryAccountNumber(), vToken2)))
                .andExpect(status().isUnprocessableEntity());
        }
        mockMvc.perform(post("/api/v1/transfers")
                .header("Authorization", "Bearer " + src.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"fromAccountId":%d,"toAccountNumber":"%s","amount":100.00,"verificationToken":"%s","mpin":"999991"}
                    """.formatted(src.primaryAccountId(), dst.primaryAccountNumber(), vToken2)))
            .andExpect(status().isTooManyRequests())
            .andExpect(jsonPath("$.code").value("MPIN_LOCKED"));

        // Even correct MPIN blocked while locked
        mockMvc.perform(post("/api/v1/transfers")
                .header("Authorization", "Bearer " + src.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"fromAccountId":%d,"toAccountNumber":"%s","amount":100.00,"verificationToken":"%s","mpin":"739284"}
                    """.formatted(src.primaryAccountId(), dst.primaryAccountNumber(), vToken2)))
            .andExpect(status().isTooManyRequests())
            .andExpect(jsonPath("$.code").value("MPIN_LOCKED"));
    }

    @Test
    @DisplayName("Beneficiaries: verified only, masked output, no duplicates, max 20, owner-only delete")
    void beneficiariesLimitsDuplicatesAndOwnership() throws Exception {
        TestSupport.TestCustomer owner = testSupport.createApprovedCustomer("benown");
        TestSupport.TestCustomer other = testSupport.createApprovedCustomer("benoth");

        Long firstBeneficiaryId = null;
        for (int i = 0; i < 20; i++) {
            TestSupport.TestCustomer dst = testSupport.createApprovedCustomer("bendst" + i);
            recipientRateLimiter.clear();
            String vToken = testSupport.verifyRecipientToken(owner, dst.primaryAccountNumber());
            MvcResult res = mockMvc.perform(post("/api/v1/beneficiaries")
                    .header("Authorization", "Bearer " + owner.token())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("""
                        {"verificationToken":"%s","nickname":"Friend %d"}
                        """.formatted(vToken, i)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.maskedAccountNumber").value("****" + dst.primaryAccountNumber().substring(8)))
                .andExpect(jsonPath("$.registeredName").value(dst.fullName()))
                .andReturn();
            if (i == 0) {
                firstBeneficiaryId = objectMapper.readTree(res.getResponse().getContentAsString()).get("id").asLong();
            }
            if (i == 0) {
                // Duplicate rejected 409
                mockMvc.perform(post("/api/v1/beneficiaries")
                        .header("Authorization", "Bearer " + owner.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                            {"verificationToken":"%s","nickname":"Dup Friend"}
                            """.formatted(vToken)))
                    .andExpect(status().isConflict());
            }
        }

        // 21st beneficiary rejected 422
        TestSupport.TestCustomer dst21 = testSupport.createApprovedCustomer("bendst21");
        recipientRateLimiter.clear();
        String vToken21 = testSupport.verifyRecipientToken(owner, dst21.primaryAccountNumber());
        mockMvc.perform(post("/api/v1/beneficiaries")
                .header("Authorization", "Bearer " + owner.token())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"verificationToken":"%s","nickname":"Friend 21"}
                    """.formatted(vToken21)))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.code").value("BENEFICIARY_LIMIT_EXCEEDED"));

        mockMvc.perform(get("/api/v1/beneficiaries")
                .header("Authorization", "Bearer " + owner.token()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(20));

        // Other user delete -> 404
        mockMvc.perform(delete("/api/v1/beneficiaries/" + firstBeneficiaryId)
                .header("Authorization", "Bearer " + other.token()))
            .andExpect(status().isNotFound());

        // Owner delete -> 204
        mockMvc.perform(delete("/api/v1/beneficiaries/" + firstBeneficiaryId)
                .header("Authorization", "Bearer " + owner.token()))
            .andExpect(status().isNoContent());
    }

    @Test
    @DisplayName("Notifications atomicity & owner isolation; Receipt visibility; Change password revokes refresh tokens")
    void notificationsAtomicityReceiptsAndChangePassword() throws Exception {
        TestSupport.TestCustomer sender = testSupport.createApprovedCustomer("notifsrc");
        TestSupport.TestCustomer recipient = testSupport.createApprovedCustomer("notifdst");
        TestSupport.TestCustomer outsider = testSupport.createApprovedCustomer("notifout");
        TestSupport.TestEmployee teller = testSupport.createTeller();

        testSupport.branchDeposit(sender.primaryAccountId(), "1000.00");

        // Rolled-back withdrawal must NOT leave a notification
        int beforeCount = jdbcTemplate.queryForObject(
            "SELECT COUNT(*) FROM notifications WHERE user_id = ?", Integer.class, sender.userId());
        mockMvc.perform(post("/api/v1/admin/accounts/" + sender.primaryAccountId() + "/branch-withdrawals")
                .header("Authorization", "Bearer " + teller.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"amount":50000.00,"paymentMethod":"CASH","receiptReference":"FAIL-NOTIF-1"}
                    """))
            .andExpect(status().isUnprocessableEntity());
        int afterCount = jdbcTemplate.queryForObject(
            "SELECT COUNT(*) FROM notifications WHERE user_id = ?", Integer.class, sender.userId());
        assertThat(afterCount).isEqualTo(beforeCount);

        // Successful transfer notifies both sender and recipient and produces visible receipt
        var tx = testSupport.verifiedTransfer(sender, sender.primaryAccountId(), recipient.primaryAccountNumber(), "250.00", "Lunch");

        mockMvc.perform(get("/api/v1/notifications/unread-count")
                .header("Authorization", "Bearer " + recipient.token()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.unreadCount").value(org.hamcrest.Matchers.greaterThanOrEqualTo(1)));

        MvcResult listRes = mockMvc.perform(get("/api/v1/notifications?unread=true&page=0")
                .header("Authorization", "Bearer " + recipient.token()))
            .andExpect(status().isOk())
            .andReturn();
        Long notifId = objectMapper.readTree(listRes.getResponse().getContentAsString())
            .get("content").get(0).get("id").asLong();

        // Outsider cannot mark recipient's notification read -> 404
        mockMvc.perform(post("/api/v1/notifications/" + notifId + "/read")
                .header("Authorization", "Bearer " + outsider.token()))
            .andExpect(status().isNotFound());

        mockMvc.perform(post("/api/v1/notifications/" + notifId + "/read")
                .header("Authorization", "Bearer " + recipient.token()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.read").value(true));

        mockMvc.perform(post("/api/v1/notifications/read-all")
                .header("Authorization", "Bearer " + recipient.token()))
            .andExpect(status().isOk());

        // Receipt visibility: sender 200, recipient 200, teller 200, outsider 404
        String receiptUrl = "/api/v1/transactions/" + tx.reference();
        mockMvc.perform(get(receiptUrl).header("Authorization", "Bearer " + sender.token()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.reference").value(tx.reference()))
            .andExpect(jsonPath("$.amount").value(250.00))
            .andExpect(jsonPath("$.fromParty.maskedAccountNumber").value("****" + sender.primaryAccountNumber().substring(8)))
            .andExpect(jsonPath("$.toParty.maskedAccountNumber").value("****" + recipient.primaryAccountNumber().substring(8)));
        mockMvc.perform(get(receiptUrl).header("Authorization", "Bearer " + recipient.token()))
            .andExpect(status().isOk());
        mockMvc.perform(get(receiptUrl).header("Authorization", "Bearer " + teller.token()))
            .andExpect(status().isOk());
        mockMvc.perform(get(receiptUrl).header("Authorization", "Bearer " + outsider.token()))
            .andExpect(status().isNotFound());

        // Change password revokes all refresh tokens
        MvcResult loginRes = mockMvc.perform(post("/api/v1/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"email":"%s","password":"StrongPassword123!"}
                    """.formatted(sender.email())))
            .andExpect(status().isOk())
            .andReturn();
        Cookie refreshCookie = loginRes.getResponse().getCookie("refreshToken");
        assertThat(refreshCookie).isNotNull();

        mockMvc.perform(post("/api/v1/security/change-password")
                .header("Authorization", "Bearer " + sender.token())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"currentPassword":"StrongPassword123!","newPassword":"NewStrongPass456!"}
                    """))
            .andExpect(status().isOk());

        // Refresh cookie is now revoked -> 401
        mockMvc.perform(post("/api/v1/auth/refresh")
                .cookie(refreshCookie)
                .header("Origin", "http://localhost:4200"))
            .andExpect(status().isUnauthorized());

        // New password works for login
        mockMvc.perform(post("/api/v1/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"email":"%s","password":"NewStrongPass456!"}
                    """.formatted(sender.email())))
            .andExpect(status().isOk());
    }

    @Test
    @DisplayName("MPIN status check and beneficiary quick-send prepare-transfer regression test")
    void mpinStatusAndBeneficiaryQuickSend() throws Exception {
        TestSupport.TestCustomer noMpin = testSupport.createVerifiedCustomerWithoutKyc("mpinst", "StrongPassword123!");
        mockMvc.perform(get("/api/v1/security/mpin/status")
                .header("Authorization", "Bearer " + noMpin.token()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.mpinSet").value(false));

        // Complete profile + KYC + approve -> still mpinSet=false until POST /mpin
        mockMvc.perform(put("/api/v1/customers/me/profile-completion")
                .header("Authorization", "Bearer " + noMpin.token())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"address":"10 MG Road","occupation":"Engineer","incomeBand":"10L_25L"}
                    """))
            .andExpect(status().isOk());
        MvcResult kycRes = mockMvc.perform(post("/api/v1/kyc/submissions")
                .header("Authorization", "Bearer " + noMpin.token())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"documentType":"PAN","documentNumber":"MPINS1234K"}
                    """))
            .andExpect(status().isCreated())
            .andReturn();
        long subId = objectMapper.readTree(kycRes.getResponse().getContentAsString()).get("id").asLong();
        mockMvc.perform(post("/api/v1/admin/kyc/" + subId + "/approve")
                .header("Authorization", "Bearer " + testSupport.getAdmin().token()))
            .andExpect(status().isOk());

        mockMvc.perform(get("/api/v1/security/mpin/status")
                .header("Authorization", "Bearer " + noMpin.token()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.mpinSet").value(false));

        mockMvc.perform(post("/api/v1/security/mpin")
                .header("Authorization", "Bearer " + noMpin.token())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"mpin":"482916"}
                    """))
            .andExpect(status().isCreated());

        mockMvc.perform(get("/api/v1/security/mpin/status")
                .header("Authorization", "Bearer " + noMpin.token()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.mpinSet").value(true));

        TestSupport.TestCustomer fresh = testSupport.createApprovedCustomer("benowner");
        TestSupport.TestCustomer recipient = testSupport.createApprovedCustomer("benqs");
        TestSupport.TestCustomer outsider = testSupport.createApprovedCustomer("benout");

        MvcResult verifyRes = mockMvc.perform(post("/api/v1/transfers/verify-recipient")
                .header("Authorization", "Bearer " + fresh.token())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"accountNumber":"%s"}
                    """.formatted(recipient.primaryAccountNumber())))
            .andExpect(status().isOk())
            .andReturn();
        String verifyToken = objectMapper.readTree(verifyRes.getResponse().getContentAsString())
            .get("verificationToken").asText();

        MvcResult benRes = mockMvc.perform(post("/api/v1/beneficiaries")
                .header("Authorization", "Bearer " + fresh.token())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"verificationToken":"%s","nickname":"Ben Quick"}
                    """.formatted(verifyToken)))
            .andExpect(status().isCreated())
            .andReturn();
        long benId = objectMapper.readTree(benRes.getResponse().getContentAsString()).get("id").asLong();

        // Outsider cannot prepare-transfer -> 404
        mockMvc.perform(post("/api/v1/beneficiaries/" + benId + "/prepare-transfer")
                .header("Authorization", "Bearer " + outsider.token()))
            .andExpect(status().isNotFound());

        // Owner receives fresh verificationToken + target details
        mockMvc.perform(post("/api/v1/beneficiaries/" + benId + "/prepare-transfer")
                .header("Authorization", "Bearer " + fresh.token()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.beneficiaryId").value(benId))
            .andExpect(jsonPath("$.accountNumber").value(recipient.primaryAccountNumber()))
            .andExpect(jsonPath("$.registeredName").value(recipient.fullName()))
            .andExpect(jsonPath("$.verificationToken").isString());

        // Frozen target account -> 422 RECIPIENT_UNAVAILABLE
        jdbcTemplate.update("UPDATE accounts SET status = 'FROZEN' WHERE id = ?", recipient.primaryAccountId());
        mockMvc.perform(post("/api/v1/beneficiaries/" + benId + "/prepare-transfer")
                .header("Authorization", "Bearer " + fresh.token()))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.code").value("RECIPIENT_UNAVAILABLE"));
    }
}
