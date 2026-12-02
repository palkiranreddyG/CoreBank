package com.corebank;

import com.corebank.account.AccountRecord;
import com.corebank.account.AccountRepository;
import com.corebank.account.LuhnUtils;
import com.corebank.common.security.RateLimitFilter;
import com.corebank.ledger.RecipientVerificationRateLimiter;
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
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class TransferIT {

    @Autowired MockMvc mockMvc;
    @Autowired ObjectMapper objectMapper;
    @Autowired AccountRepository accountRepository;
    @Autowired RateLimitFilter rateLimitFilter;
    @Autowired RecipientVerificationRateLimiter recipientVerificationRateLimiter;
    @Autowired JdbcTemplate jdbcTemplate;
    @Autowired TestSupport testSupport;

    @BeforeEach
    void resetRateLimiter() {
        rateLimitFilter.clear();
        recipientVerificationRateLimiter.clear();
    }

    private TestSupport.TestCustomer registerCustomer() {
        return testSupport.createApprovedCustomer("transfer");
    }

    private Long openAccount(TestSupport.TestCustomer customer, String type) {
        return testSupport.openAdditionalAccount(customer, type).id();
    }

    private void deposit(Long accountId, String amount) {
        testSupport.branchDeposit(accountId, amount);
    }

    private String accountNumberFor(Long accountId) {
        return accountRepository.findById(accountId).orElseThrow().accountNumber();
    }

    private String verifyToken(TestSupport.TestCustomer caller, String toAccountNumber) {
        recipientVerificationRateLimiter.clear();
        return testSupport.verifyRecipientToken(caller, toAccountNumber);
    }

    // -------------------------------------------------------------------------
    // 1. Successful transfer
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("T1. Successful transfer: balances updated, 2 ledger entries, balanced")
    void successfulTransfer() throws Exception {
        TestSupport.TestCustomer src = registerCustomer();
        TestSupport.TestCustomer dst = registerCustomer();
        Long srcId = src.primaryAccountId();
        Long dstId = dst.primaryAccountId();
        deposit(srcId, "5000.00");

        String dstNumber = accountNumberFor(dstId);
        String verificationToken = verifyToken(src, dstNumber);
        String key = UUID.randomUUID().toString();

        MvcResult result = mockMvc.perform(post("/api/v1/transfers")
                .header("Authorization", "Bearer " + src.token())
                .header("Idempotency-Key", key)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {
                        "fromAccountId": %d,
                        "toAccountNumber": "%s",
                        "amount": 1500.00,
                        "description": "Rent payment",
                        "verificationToken": "%s",
                        "mpin": "%s"
                    }
                    """.formatted(srcId, dstNumber, verificationToken, src.mpin())))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.transactionId").isNumber())
            .andExpect(jsonPath("$.reference").value(org.hamcrest.Matchers.startsWith("TXN-")))
            .andExpect(jsonPath("$.type").value("TRANSFER"))
            .andExpect(jsonPath("$.amount").value(1500.00))
            .andExpect(jsonPath("$.fromAccountId").value(srcId))
            .andExpect(jsonPath("$.balanceAfter").value(3500.00))
            .andReturn();

        Long txnId = objectMapper.readTree(result.getResponse().getContentAsString()).get("transactionId").asLong();

        String masked = objectMapper.readTree(result.getResponse().getContentAsString()).get("toMaskedAccount").asText();
        assertThat(masked).startsWith("****");
        assertThat(masked.substring(4)).isEqualTo(dstNumber.substring(dstNumber.length() - 4));

        AccountRecord srcAcc = accountRepository.findById(srcId).orElseThrow();
        AccountRecord dstAcc = accountRepository.findById(dstId).orElseThrow();
        assertThat(srcAcc.balance()).isEqualByComparingTo(new BigDecimal("3500.00"));
        assertThat(dstAcc.balance()).isEqualByComparingTo(new BigDecimal("1500.00"));

        Integer entryCount = jdbcTemplate.queryForObject(
            "SELECT count(*) FROM ledger_entries WHERE transaction_id = ?", Integer.class, txnId);
        assertThat(entryCount).isEqualTo(2);

        BigDecimal debitSum = jdbcTemplate.queryForObject(
            "SELECT sum(amount) FROM ledger_entries WHERE transaction_id = ? AND direction='DEBIT'",
            BigDecimal.class, txnId);
        BigDecimal creditSum = jdbcTemplate.queryForObject(
            "SELECT sum(amount) FROM ledger_entries WHERE transaction_id = ? AND direction='CREDIT'",
            BigDecimal.class, txnId);
        assertThat(debitSum).isEqualByComparingTo(creditSum);
    }

    // -------------------------------------------------------------------------
    // 2. Validation failures
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("T2. Insufficient funds returns 422 INSUFFICIENT_FUNDS, nothing changes")
    void insufficientFunds() throws Exception {
        TestSupport.TestCustomer src = registerCustomer();
        TestSupport.TestCustomer dst = registerCustomer();
        Long srcId = src.primaryAccountId();
        Long dstId = dst.primaryAccountId();
        deposit(srcId, "100.00");
        String dstNumber = accountNumberFor(dstId);
        String verificationToken = verifyToken(src, dstNumber);
        String failKey = UUID.randomUUID().toString();

        int ledgerBefore = jdbcTemplate.queryForObject("SELECT count(*) FROM ledger_entries WHERE account_id=?",
            Integer.class, srcId);

        mockMvc.perform(post("/api/v1/transfers")
                .header("Authorization", "Bearer " + src.token())
                .header("Idempotency-Key", failKey)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"fromAccountId":%d,"toAccountNumber":"%s","amount":500.00,"verificationToken":"%s","mpin":"%s"}
                    """.formatted(srcId, dstNumber, verificationToken, src.mpin())))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.code").value("INSUFFICIENT_FUNDS"));

        assertThat(accountRepository.findById(srcId).orElseThrow().balance())
            .isEqualByComparingTo(new BigDecimal("100.00"));

        int ledgerAfter = jdbcTemplate.queryForObject("SELECT count(*) FROM ledger_entries WHERE account_id=?",
            Integer.class, srcId);
        assertThat(ledgerAfter).isEqualTo(ledgerBefore);

        int idempCount = jdbcTemplate.queryForObject(
            "SELECT count(*) FROM idempotency_records WHERE idempotency_key=?", Integer.class, failKey);
        assertThat(idempCount).isEqualTo(0);
    }

    @Test
    @DisplayName("T3. Transfer to self is rejected on verify-recipient (422 RECIPIENT_UNAVAILABLE) and transfer (422)")
    void transferToSelf() throws Exception {
        TestSupport.TestCustomer src = registerCustomer();
        Long srcId = src.primaryAccountId();
        deposit(srcId, "1000.00");
        String srcNumber = accountNumberFor(srcId);

        mockMvc.perform(post("/api/v1/transfers/verify-recipient")
                .header("Authorization", "Bearer " + src.token())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"accountNumber":"%s"}
                    """.formatted(srcNumber)))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.code").value("RECIPIENT_UNAVAILABLE"));

        mockMvc.perform(post("/api/v1/transfers")
                .header("Authorization", "Bearer " + src.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"fromAccountId":%d,"toAccountNumber":"%s","amount":100.00,"verificationToken":"dummy","mpin":"%s"}
                    """.formatted(srcId, srcNumber, src.mpin())))
            .andExpect(status().isUnprocessableEntity());
    }

    @Test
    @DisplayName("T4. Invalid account number format returns 400/422 INVALID_ACCOUNT")
    void invalidAccountNumberFormat() throws Exception {
        TestSupport.TestCustomer src = registerCustomer();
        Long srcId = src.primaryAccountId();
        deposit(srcId, "1000.00");

        mockMvc.perform(post("/api/v1/transfers")
                .header("Authorization", "Bearer " + src.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"fromAccountId":%d,"toAccountNumber":"12345","amount":100.00,"verificationToken":"dummy","mpin":"%s"}
                    """.formatted(srcId, src.mpin())))
            .andExpect(status().isBadRequest());

        mockMvc.perform(post("/api/v1/transfers")
                .header("Authorization", "Bearer " + src.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"fromAccountId":%d,"toAccountNumber":"ABCD12345678","amount":100.00,"verificationToken":"dummy","mpin":"%s"}
                    """.formatted(srcId, src.mpin())))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.code").value("INVALID_ACCOUNT"));
    }

    @Test
    @DisplayName("T5. Bad Luhn check digit returns 422 INVALID_ACCOUNT")
    void badLuhnCheckDigit() throws Exception {
        TestSupport.TestCustomer src = registerCustomer();
        Long srcId = src.primaryAccountId();
        deposit(srcId, "1000.00");

        for (String candidate : List.of("000000000003", "111111111115", "987654321099")) {
            if (!LuhnUtils.validateLuhn(candidate)) {
                mockMvc.perform(post("/api/v1/transfers")
                        .header("Authorization", "Bearer " + src.token())
                        .header("Idempotency-Key", UUID.randomUUID().toString())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                            {"fromAccountId":%d,"toAccountNumber":"%s","amount":100.00,"verificationToken":"dummy","mpin":"%s"}
                            """.formatted(srcId, candidate, src.mpin())))
                    .andExpect(status().isUnprocessableEntity())
                    .andExpect(jsonPath("$.code").value("INVALID_ACCOUNT"));
                return;
            }
        }
    }

    @Test
    @DisplayName("T6. Nonexistent account (valid format+Luhn, not in DB) returns 422 INVALID_ACCOUNT")
    void nonexistentDestinationAccount() throws Exception {
        TestSupport.TestCustomer src = registerCustomer();
        Long srcId = src.primaryAccountId();
        deposit(srcId, "1000.00");

        String validButMissing = LuhnUtils.generateAccountNumber(999999999L);

        mockMvc.perform(post("/api/v1/transfers")
                .header("Authorization", "Bearer " + src.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"fromAccountId":%d,"toAccountNumber":"%s","amount":100.00,"verificationToken":"dummy","mpin":"%s"}
                    """.formatted(srcId, validButMissing, src.mpin())))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.code").value("INVALID_ACCOUNT"));
    }

    @Test
    @DisplayName("T7. Frozen destination returns 422 ACCOUNT_INACTIVE")
    void frozenDestination() throws Exception {
        TestSupport.TestCustomer src = registerCustomer();
        TestSupport.TestCustomer dst = registerCustomer();
        Long srcId = src.primaryAccountId();
        Long dstId = dst.primaryAccountId();
        deposit(srcId, "1000.00");
        String dstNumber = accountNumberFor(dstId);
        String verificationToken = verifyToken(src, dstNumber);

        jdbcTemplate.update("UPDATE accounts SET status='FROZEN' WHERE id=?", dstId);

        mockMvc.perform(post("/api/v1/transfers")
                .header("Authorization", "Bearer " + src.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"fromAccountId":%d,"toAccountNumber":"%s","amount":100.00,"verificationToken":"%s","mpin":"%s"}
                    """.formatted(srcId, dstNumber, verificationToken, src.mpin())))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.code").value("ACCOUNT_INACTIVE"));
    }

    @Test
    @DisplayName("T8. Frozen source returns 422 ACCOUNT_INACTIVE")
    void frozenSource() throws Exception {
        TestSupport.TestCustomer src = registerCustomer();
        TestSupport.TestCustomer dst = registerCustomer();
        Long srcId = src.primaryAccountId();
        Long dstId = dst.primaryAccountId();
        deposit(srcId, "1000.00");
        String dstNumber = accountNumberFor(dstId);
        String verificationToken = verifyToken(src, dstNumber);

        jdbcTemplate.update("UPDATE accounts SET status='FROZEN' WHERE id=?", srcId);

        mockMvc.perform(post("/api/v1/transfers")
                .header("Authorization", "Bearer " + src.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"fromAccountId":%d,"toAccountNumber":"%s","amount":100.00,"verificationToken":"%s","mpin":"%s"}
                    """.formatted(srcId, dstNumber, verificationToken, src.mpin())))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.code").value("ACCOUNT_INACTIVE"));
    }

    @Test
    @DisplayName("T9. Closed source returns 422 ACCOUNT_INACTIVE")
    void closedSource() throws Exception {
        TestSupport.TestCustomer src = registerCustomer();
        TestSupport.TestCustomer dst = registerCustomer();
        Long srcId = src.primaryAccountId();
        Long dstId = dst.primaryAccountId();
        deposit(srcId, "1000.00");
        String dstNumber = accountNumberFor(dstId);
        String verificationToken = verifyToken(src, dstNumber);

        jdbcTemplate.update("UPDATE accounts SET status='CLOSED', closed_at=now() WHERE id=?", srcId);

        mockMvc.perform(post("/api/v1/transfers")
                .header("Authorization", "Bearer " + src.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"fromAccountId":%d,"toAccountNumber":"%s","amount":100.00,"verificationToken":"%s","mpin":"%s"}
                    """.formatted(srcId, dstNumber, verificationToken, src.mpin())))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.code").value("ACCOUNT_INACTIVE"));
    }

    @Test
    @DisplayName("T10. System account as destination returns 422 INVALID_ACCOUNT")
    void systemAccountAsDestination() throws Exception {
        TestSupport.TestCustomer src = registerCustomer();
        Long srcId = src.primaryAccountId();
        deposit(srcId, "1000.00");

        String sysNumber = jdbcTemplate.queryForObject(
            "SELECT account_number FROM accounts WHERE kind='SYSTEM' LIMIT 1", String.class);

        mockMvc.perform(post("/api/v1/transfers")
                .header("Authorization", "Bearer " + src.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"fromAccountId":%d,"toAccountNumber":"%s","amount":100.00,"verificationToken":"dummy","mpin":"%s"}
                    """.formatted(srcId, sysNumber, src.mpin())))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.code").value("INVALID_ACCOUNT"));
    }

    @Test
    @DisplayName("T11. Another customer's source account returns 404")
    void anotherCustomerSourceReturns404() throws Exception {
        TestSupport.TestCustomer custA = registerCustomer();
        TestSupport.TestCustomer custB = registerCustomer();
        Long bSrcId = custB.primaryAccountId();
        deposit(bSrcId, "1000.00");
        String aDstNumber = custA.primaryAccountNumber();

        // custA verifies custB's account or another approved account so token check passes; use a 3rd approved customer
        TestSupport.TestCustomer custC = registerCustomer();
        String cDstNumber = custC.primaryAccountNumber();
        String token = verifyToken(custA, cDstNumber);

        mockMvc.perform(post("/api/v1/transfers")
                .header("Authorization", "Bearer " + custA.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"fromAccountId":%d,"toAccountNumber":"%s","amount":100.00,"verificationToken":"%s","mpin":"%s"}
                    """.formatted(bSrcId, cDstNumber, token, custA.mpin())))
            .andExpect(status().isNotFound());
    }

    @Test
    @DisplayName("T12. Missing Idempotency-Key returns 400")
    void missingIdempotencyKeyReturns400() throws Exception {
        TestSupport.TestCustomer src = registerCustomer();
        TestSupport.TestCustomer dst = registerCustomer();
        Long srcId = src.primaryAccountId();
        deposit(srcId, "1000.00");
        String dstNumber = dst.primaryAccountNumber();
        String token = verifyToken(src, dstNumber);

        mockMvc.perform(post("/api/v1/transfers")
                .header("Authorization", "Bearer " + src.token())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"fromAccountId":%d,"toAccountNumber":"%s","amount":100.00,"verificationToken":"%s","mpin":"%s"}
                    """.formatted(srcId, dstNumber, token, src.mpin())))
            .andExpect(status().isBadRequest());
    }

    @Test
    @DisplayName("T13. Duplicate key replay returns 200 + Idempotent-Replay: true, no second transaction")
    void duplicateKeyReturnsReplay() throws Exception {
        TestSupport.TestCustomer src = registerCustomer();
        TestSupport.TestCustomer dst = registerCustomer();
        Long srcId = src.primaryAccountId();
        Long dstId = dst.primaryAccountId();
        deposit(srcId, "5000.00");
        String dstNumber = accountNumberFor(dstId);
        String token = verifyToken(src, dstNumber);
        String key = UUID.randomUUID().toString();

        String payload = """
            {"fromAccountId":%d,"toAccountNumber":"%s","amount":200.00,"description":"Test","verificationToken":"%s","mpin":"%s"}
            """.formatted(srcId, dstNumber, token, src.mpin());

        MvcResult first = mockMvc.perform(post("/api/v1/transfers")
                .header("Authorization", "Bearer " + src.token())
                .header("Idempotency-Key", key)
                .contentType(MediaType.APPLICATION_JSON)
                .content(payload))
            .andExpect(status().isCreated())
            .andReturn();
        Long txnId1 = objectMapper.readTree(first.getResponse().getContentAsString()).get("transactionId").asLong();

        int txnBefore = jdbcTemplate.queryForObject("SELECT count(*) FROM transactions", Integer.class);
        int ledgerBefore = jdbcTemplate.queryForObject("SELECT count(*) FROM ledger_entries", Integer.class);

        MvcResult replay = mockMvc.perform(post("/api/v1/transfers")
                .header("Authorization", "Bearer " + src.token())
                .header("Idempotency-Key", key)
                .contentType(MediaType.APPLICATION_JSON)
                .content(payload))
            .andExpect(status().isOk())
            .andExpect(header().string("Idempotent-Replay", "true"))
            .andReturn();
        Long txnId2 = objectMapper.readTree(replay.getResponse().getContentAsString()).get("transactionId").asLong();
        assertThat(txnId2).isEqualTo(txnId1);

        assertThat(jdbcTemplate.queryForObject("SELECT count(*) FROM transactions", Integer.class)).isEqualTo(txnBefore);
        assertThat(jdbcTemplate.queryForObject("SELECT count(*) FROM ledger_entries", Integer.class)).isEqualTo(ledgerBefore);
    }

    @Test
    @DisplayName("T14. Same key different payload returns 422 IDEMPOTENCY_KEY_REUSED")
    void sameKeyDifferentPayloadReturns422() throws Exception {
        TestSupport.TestCustomer src = registerCustomer();
        TestSupport.TestCustomer dst = registerCustomer();
        Long srcId = src.primaryAccountId();
        Long dstId = dst.primaryAccountId();
        deposit(srcId, "5000.00");
        String dstNumber = accountNumberFor(dstId);
        String token = verifyToken(src, dstNumber);
        String key = UUID.randomUUID().toString();

        mockMvc.perform(post("/api/v1/transfers")
                .header("Authorization", "Bearer " + src.token())
                .header("Idempotency-Key", key)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"fromAccountId":%d,"toAccountNumber":"%s","amount":100.00,"verificationToken":"%s","mpin":"%s"}
                    """.formatted(srcId, dstNumber, token, src.mpin())))
            .andExpect(status().isCreated());

        mockMvc.perform(post("/api/v1/transfers")
                .header("Authorization", "Bearer " + src.token())
                .header("Idempotency-Key", key)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"fromAccountId":%d,"toAccountNumber":"%s","amount":200.00,"verificationToken":"%s","mpin":"%s"}
                    """.formatted(srcId, dstNumber, token, src.mpin())))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.code").value("IDEMPOTENCY_KEY_REUSED"));
    }

    @Test
    @DisplayName("T15. Daily transfer limit (100,000.00) is enforced")
    void dailyTransferLimitEnforced() throws Exception {
        TestSupport.TestCustomer src = registerCustomer();
        TestSupport.TestCustomer dst = registerCustomer();
        Long srcId = src.primaryAccountId();
        Long dstId = dst.primaryAccountId();
        deposit(srcId, "150000.00");
        String dstNumber = accountNumberFor(dstId);

        String t1 = verifyToken(src, dstNumber);
        mockMvc.perform(post("/api/v1/transfers")
                .header("Authorization", "Bearer " + src.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"fromAccountId":%d,"toAccountNumber":"%s","amount":70000.00,"verificationToken":"%s","mpin":"%s"}
                    """.formatted(srcId, dstNumber, t1, src.mpin())))
            .andExpect(status().isCreated());

        String t2 = verifyToken(src, dstNumber);
        mockMvc.perform(post("/api/v1/transfers")
                .header("Authorization", "Bearer " + src.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"fromAccountId":%d,"toAccountNumber":"%s","amount":40000.00,"verificationToken":"%s","mpin":"%s"}
                    """.formatted(srcId, dstNumber, t2, src.mpin())))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.code").value("DAILY_TRANSFER_LIMIT_EXCEEDED"));
    }

    // -------------------------------------------------------------------------
    // 3. Concurrency Tests
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("T16. 50 concurrent opposing A→B and B→A transfers — no deadlock, totals conserved")
    void concurrentOpposingTransfers() throws Exception {
        TestSupport.TestCustomer custA = registerCustomer();
        TestSupport.TestCustomer custB = registerCustomer();
        Long accA = custA.primaryAccountId();
        Long accB = custB.primaryAccountId();
        deposit(accA, "50000.00");
        deposit(accB, "50000.00");
        String numA = accountNumberFor(accA);
        String numB = accountNumberFor(accB);

        int total = 50;
        List<String> tokens = new ArrayList<>(total);
        for (int i = 0; i < total; i++) {
            boolean aToB = (i % 2 == 0);
            tokens.add(verifyToken(aToB ? custA : custB, aToB ? numB : numA));
        }

        ExecutorService executor = Executors.newFixedThreadPool(20);
        CountDownLatch startLatch = new CountDownLatch(1);
        CountDownLatch doneLatch = new CountDownLatch(total);
        AtomicInteger errors = new AtomicInteger(0);

        for (int i = 0; i < total; i++) {
            final boolean aToB = (i % 2 == 0);
            final String vToken = tokens.get(i);
            executor.submit(() -> {
                try {
                    startLatch.await();
                    String fromId = aToB ? String.valueOf(accA) : String.valueOf(accB);
                    String toNum = aToB ? numB : numA;
                    TestSupport.TestCustomer sender = aToB ? custA : custB;
                    MvcResult res = mockMvc.perform(post("/api/v1/transfers")
                            .header("Authorization", "Bearer " + sender.token())
                            .header("Idempotency-Key", UUID.randomUUID().toString())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                {"fromAccountId":%s,"toAccountNumber":"%s","amount":100.00,"verificationToken":"%s","mpin":"%s"}
                                """.formatted(fromId, toNum, vToken, sender.mpin())))
                        .andReturn();
                    int status = res.getResponse().getStatus();
                    if (status != 201 && status != 409 && status != 422) {
                        errors.incrementAndGet();
                    }
                } catch (Exception e) {
                    errors.incrementAndGet();
                } finally {
                    doneLatch.countDown();
                }
            });
        }

        startLatch.countDown();
        doneLatch.await();
        executor.shutdown();

        assertThat(errors.get()).isZero();

        BigDecimal balA = accountRepository.findById(accA).orElseThrow().balance();
        BigDecimal balB = accountRepository.findById(accB).orElseThrow().balance();
        assertThat(balA.add(balB)).isEqualByComparingTo(new BigDecimal("100000.00"));
        assertThat(balA).isGreaterThanOrEqualTo(BigDecimal.ZERO);
        assertThat(balB).isGreaterThanOrEqualTo(BigDecimal.ZERO);
    }

    @Test
    @DisplayName("T17. Concurrent transfers from one source fund only as many as funds allow; balance never negative")
    void concurrentTransfersFromOneSourceNeverNegative() throws Exception {
        TestSupport.TestCustomer src = registerCustomer();
        TestSupport.TestCustomer dst = registerCustomer();
        Long srcId = src.primaryAccountId();
        Long dstId = dst.primaryAccountId();
        deposit(srcId, "500.00");
        String dstNumber = accountNumberFor(dstId);

        int totalRequests = 20;
        List<String> tokens = new ArrayList<>(totalRequests);
        for (int i = 0; i < totalRequests; i++) {
            tokens.add(verifyToken(src, dstNumber));
        }

        ExecutorService executor = Executors.newFixedThreadPool(10);
        CountDownLatch startLatch = new CountDownLatch(1);
        CountDownLatch doneLatch = new CountDownLatch(totalRequests);
        AtomicInteger successes = new AtomicInteger(0);

        for (int i = 0; i < totalRequests; i++) {
            final String vToken = tokens.get(i);
            executor.submit(() -> {
                try {
                    startLatch.await();
                    MvcResult res = mockMvc.perform(post("/api/v1/transfers")
                            .header("Authorization", "Bearer " + src.token())
                            .header("Idempotency-Key", UUID.randomUUID().toString())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                {"fromAccountId":%d,"toAccountNumber":"%s","amount":100.00,"verificationToken":"%s","mpin":"%s"}
                                """.formatted(srcId, dstNumber, vToken, src.mpin())))
                        .andReturn();
                    if (res.getResponse().getStatus() == 201) successes.incrementAndGet();
                } catch (Exception ignored) {
                } finally {
                    doneLatch.countDown();
                }
            });
        }

        startLatch.countDown();
        doneLatch.await();
        executor.shutdown();

        assertThat(successes.get()).isEqualTo(5);
        assertThat(accountRepository.findById(srcId).orElseThrow().balance()).isEqualByComparingTo(BigDecimal.ZERO);
        assertThat(accountRepository.findById(dstId).orElseThrow().balance()).isEqualByComparingTo(new BigDecimal("500.00"));
    }

    @Test
    @DisplayName("T18. Concurrent same-key duplicates create exactly one transaction")
    void concurrentSameKeyDuplicatesCreateOneTransaction() throws Exception {
        TestSupport.TestCustomer src = registerCustomer();
        TestSupport.TestCustomer dst = registerCustomer();
        Long srcId = src.primaryAccountId();
        Long dstId = dst.primaryAccountId();
        deposit(srcId, "5000.00");
        String dstNumber = accountNumberFor(dstId);
        String sharedToken = verifyToken(src, dstNumber);
        String sharedKey = UUID.randomUUID().toString();

        int threads = 5;
        ExecutorService executor = Executors.newFixedThreadPool(threads);
        CountDownLatch startLatch = new CountDownLatch(1);
        CountDownLatch doneLatch = new CountDownLatch(threads);
        List<Integer> statusCodes = new ArrayList<>();

        for (int i = 0; i < threads; i++) {
            executor.submit(() -> {
                try {
                    startLatch.await();
                    MvcResult res = mockMvc.perform(post("/api/v1/transfers")
                            .header("Authorization", "Bearer " + src.token())
                            .header("Idempotency-Key", sharedKey)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                {"fromAccountId":%d,"toAccountNumber":"%s","amount":250.00,"verificationToken":"%s","mpin":"%s"}
                                """.formatted(srcId, dstNumber, sharedToken, src.mpin())))
                        .andReturn();
                    synchronized (statusCodes) {
                        statusCodes.add(res.getResponse().getStatus());
                    }
                } catch (Exception ignored) {
                } finally {
                    doneLatch.countDown();
                }
            });
        }

        startLatch.countDown();
        doneLatch.await();
        executor.shutdown();

        long created = statusCodes.stream().filter(c -> c == 201).count();
        assertThat(created).isEqualTo(1);

        int idempCount = jdbcTemplate.queryForObject(
            "SELECT count(*) FROM idempotency_records WHERE idempotency_key=? AND status='COMPLETED'",
            Integer.class, sharedKey);
        assertThat(idempCount).isEqualTo(1);

        assertThat(accountRepository.findById(srcId).orElseThrow().balance())
            .isEqualByComparingTo(new BigDecimal("4750.00"));
    }
}
