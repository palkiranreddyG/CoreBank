package com.corebank;

import com.corebank.account.AccountRecord;
import com.corebank.account.AccountRepository;
import com.corebank.common.security.RateLimitFilter;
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
class LedgerIT {

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private AccountRepository accountRepository;
    @Autowired private RateLimitFilter rateLimitFilter;
    @Autowired private JdbcTemplate jdbcTemplate;
    @Autowired private TestSupport testSupport;

    @BeforeEach
    void resetRateLimiter() {
        rateLimitFilter.clear();
    }

    private String uniqueReceipt(String prefix) {
        return prefix + "-" + UUID.randomUUID().toString().substring(0, 12);
    }

    @Test
    @DisplayName("0. Removed customer deposit and withdrawal endpoints return 404")
    void removedCustomerEndpointsReturn404() throws Exception {
        TestSupport.TestCustomer customer = testSupport.createApprovedCustomer("removed");
        Long accountId = customer.primaryAccountId();

        mockMvc.perform(post("/api/v1/accounts/" + accountId + "/deposits")
                .header("Authorization", "Bearer " + customer.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"amount": 100.00}
                    """))
            .andExpect(status().isNotFound());

        mockMvc.perform(post("/api/v1/accounts/" + accountId + "/withdrawals")
                .header("Authorization", "Bearer " + customer.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"amount": 50.00}
                    """))
            .andExpect(status().isNotFound());
    }

    @Test
    @DisplayName("1. Successful branch deposit debits Cash Clearing and credits customer account")
    void successfulDeposit() throws Exception {
        TestSupport.TestCustomer customer = testSupport.createApprovedCustomer("ledger1");
        TestSupport.TestEmployee teller = testSupport.createTeller();
        Long accountId = customer.primaryAccountId();
        String key = UUID.randomUUID().toString();
        String receipt = uniqueReceipt("DEP");

        MvcResult result = mockMvc.perform(post("/api/v1/admin/accounts/" + accountId + "/branch-deposits")
                .header("Authorization", "Bearer " + teller.token())
                .header("Idempotency-Key", key)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {
                        "amount": 1500.00,
                        "paymentMethod": "CASH",
                        "receiptReference": "%s",
                        "remarks": "Initial cash deposit"
                    }
                    """.formatted(receipt)))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.transactionId").isNumber())
            .andExpect(jsonPath("$.reference").value(org.hamcrest.Matchers.startsWith("TXN-")))
            .andExpect(jsonPath("$.type").value("DEPOSIT"))
            .andExpect(jsonPath("$.amount").value(1500.00))
            .andExpect(jsonPath("$.balanceAfter").value(1500.00))
            .andExpect(jsonPath("$.paymentMethod").value("CASH"))
            .andExpect(jsonPath("$.receiptReference").value(receipt))
            .andExpect(jsonPath("$.performedBy").value(teller.userId()))
            .andReturn();

        Long txnId = objectMapper.readTree(result.getResponse().getContentAsString()).get("transactionId").asLong();

        AccountRecord acc = accountRepository.findById(accountId).orElseThrow();
        assertThat(acc.balance()).isEqualByComparingTo(new BigDecimal("1500.00"));

        Integer entryCount = jdbcTemplate.queryForObject(
            "SELECT count(*) FROM ledger_entries WHERE transaction_id = ?", Integer.class, txnId);
        assertThat(entryCount).isEqualTo(2);

        BigDecimal debitSum = jdbcTemplate.queryForObject(
            "SELECT sum(amount) FROM ledger_entries WHERE transaction_id = ? AND direction = 'DEBIT'",
            BigDecimal.class, txnId);
        BigDecimal creditSum = jdbcTemplate.queryForObject(
            "SELECT sum(amount) FROM ledger_entries WHERE transaction_id = ? AND direction = 'CREDIT'",
            BigDecimal.class, txnId);
        assertThat(debitSum).isEqualByComparingTo(new BigDecimal("1500.00"));
        assertThat(creditSum).isEqualByComparingTo(new BigDecimal("1500.00"));
    }

    @Test
    @DisplayName("2. Successful branch withdrawal debits customer account and credits Cash Clearing")
    void successfulWithdrawal() throws Exception {
        TestSupport.TestCustomer customer = testSupport.createApprovedCustomer("ledger2");
        TestSupport.TestEmployee teller = testSupport.createTeller();
        Long accountId = testSupport.openAdditionalAccount(customer, "CURRENT").id();

        testSupport.branchDeposit(accountId, "2000.00");

        mockMvc.perform(post("/api/v1/admin/accounts/" + accountId + "/branch-withdrawals")
                .header("Authorization", "Bearer " + teller.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {
                        "amount": 750.00,
                        "paymentMethod": "CHEQUE",
                        "receiptReference": "%s",
                        "remarks": "Counter cheque withdrawal"
                    }
                    """.formatted(uniqueReceipt("WDR"))))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.type").value("WITHDRAWAL"))
            .andExpect(jsonPath("$.amount").value(750.00))
            .andExpect(jsonPath("$.balanceAfter").value(1250.00));

        AccountRecord acc = accountRepository.findById(accountId).orElseThrow();
        assertThat(acc.balance()).isEqualByComparingTo(new BigDecimal("1250.00"));
    }

    @Test
    @DisplayName("3. Insufficient funds rejects branch withdrawal with 422 and leaves ledger unchanged")
    void insufficientFundsRejection() throws Exception {
        TestSupport.TestCustomer customer = testSupport.createApprovedCustomer("ledger3");
        TestSupport.TestEmployee teller = testSupport.createTeller();
        Long accountId = customer.primaryAccountId();

        testSupport.branchDeposit(accountId, "100.00");

        int initialEntries = jdbcTemplate.queryForObject(
            "SELECT count(*) FROM ledger_entries WHERE account_id = ?", Integer.class, accountId);

        String failKey = UUID.randomUUID().toString();

        mockMvc.perform(post("/api/v1/admin/accounts/" + accountId + "/branch-withdrawals")
                .header("Authorization", "Bearer " + teller.token())
                .header("Idempotency-Key", failKey)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {
                        "amount": 150.00,
                        "paymentMethod": "CASH",
                        "receiptReference": "%s"
                    }
                    """.formatted(uniqueReceipt("WDR"))))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.code").value("INSUFFICIENT_FUNDS"));

        AccountRecord acc = accountRepository.findById(accountId).orElseThrow();
        assertThat(acc.balance()).isEqualByComparingTo(new BigDecimal("100.00"));

        int finalEntries = jdbcTemplate.queryForObject(
            "SELECT count(*) FROM ledger_entries WHERE account_id = ?", Integer.class, accountId);
        assertThat(finalEntries).isEqualTo(initialEntries);

        int idempCount = jdbcTemplate.queryForObject(
            "SELECT count(*) FROM idempotency_records WHERE idempotency_key = ?", Integer.class, failKey);
        assertThat(idempCount).isEqualTo(0);
    }

    @Test
    @DisplayName("4. Invalid amounts (0, negative, 3 decimals, over max) are rejected with 400")
    void invalidAmountsRejected() throws Exception {
        TestSupport.TestCustomer customer = testSupport.createApprovedCustomer("ledger4");
        TestSupport.TestEmployee teller = testSupport.createTeller();
        Long accountId = customer.primaryAccountId();

        for (String amt : List.of("0", "-50.00", "10.555", "200000.01")) {
            mockMvc.perform(post("/api/v1/admin/accounts/" + accountId + "/branch-deposits")
                    .header("Authorization", "Bearer " + teller.token())
                    .header("Idempotency-Key", UUID.randomUUID().toString())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("""
                        {"amount": %s, "paymentMethod": "CASH", "receiptReference": "%s"}
                        """.formatted(amt, uniqueReceipt("INV"))))
                .andExpect(status().isBadRequest());
        }
    }

    @Test
    @DisplayName("5. Non-active accounts (FROZEN and CLOSED) reject branch transactions with 422")
    void nonActiveAccountsRejectTransactions() throws Exception {
        TestSupport.TestCustomer customer = testSupport.createApprovedCustomer("ledger5");
        TestSupport.TestEmployee teller = testSupport.createTeller();
        Long accountId = customer.primaryAccountId();

        jdbcTemplate.update("UPDATE accounts SET status = 'FROZEN' WHERE id = ?", accountId);

        mockMvc.perform(post("/api/v1/admin/accounts/" + accountId + "/branch-deposits")
                .header("Authorization", "Bearer " + teller.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"amount": 100.00, "paymentMethod": "CASH", "receiptReference": "%s"}
                    """.formatted(uniqueReceipt("FRZ"))))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.code").value("ACCOUNT_INACTIVE"));

        jdbcTemplate.update("UPDATE accounts SET status = 'CLOSED', closed_at = now() WHERE id = ?", accountId);

        mockMvc.perform(post("/api/v1/admin/accounts/" + accountId + "/branch-withdrawals")
                .header("Authorization", "Bearer " + teller.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"amount": 50.00, "paymentMethod": "CASH", "receiptReference": "%s"}
                    """.formatted(uniqueReceipt("CLS"))))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.code").value("ACCOUNT_INACTIVE"));
    }

    @Test
    @DisplayName("6. Customer cannot invoke branch endpoints (403); non-existent returns 404; system account returns 422")
    void unauthorizedAndSystemAccountRejected() throws Exception {
        TestSupport.TestCustomer custA = testSupport.createApprovedCustomer("ledger6a");
        TestSupport.TestCustomer custB = testSupport.createApprovedCustomer("ledger6b");
        TestSupport.TestEmployee teller = testSupport.createTeller();

        // Customer calling branch deposit -> 403
        mockMvc.perform(post("/api/v1/admin/accounts/" + custB.primaryAccountId() + "/branch-deposits")
                .header("Authorization", "Bearer " + custA.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"amount": 100.00, "paymentMethod": "CASH", "receiptReference": "%s"}
                    """.formatted(uniqueReceipt("UNA"))))
            .andExpect(status().isForbidden());

        // Teller targeting non-existent account -> 404
        mockMvc.perform(post("/api/v1/admin/accounts/999999999/branch-deposits")
                .header("Authorization", "Bearer " + teller.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"amount": 100.00, "paymentMethod": "CASH", "receiptReference": "%s"}
                    """.formatted(uniqueReceipt("NF"))))
            .andExpect(status().isNotFound())
            .andExpect(jsonPath("$.code").value("ACCOUNT_NOT_FOUND"));

        // Teller targeting SYSTEM account -> 422
        Long sysId = jdbcTemplate.queryForObject("SELECT id FROM accounts WHERE kind = 'SYSTEM' LIMIT 1", Long.class);
        mockMvc.perform(post("/api/v1/admin/accounts/" + sysId + "/branch-deposits")
                .header("Authorization", "Bearer " + teller.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"amount": 100.00, "paymentMethod": "CASH", "receiptReference": "%s"}
                    """.formatted(uniqueReceipt("SYS"))))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.code").value("SYSTEM_ACCOUNT_NOT_ALLOWED"));
    }

    @Test
    @DisplayName("7. Missing or invalid Idempotency-Key returns 400 Bad Request")
    void missingOrInvalidIdempotencyKeyReturns400() throws Exception {
        TestSupport.TestCustomer customer = testSupport.createApprovedCustomer("ledger7");
        TestSupport.TestEmployee teller = testSupport.createTeller();
        Long accountId = customer.primaryAccountId();

        mockMvc.perform(post("/api/v1/admin/accounts/" + accountId + "/branch-deposits")
                .header("Authorization", "Bearer " + teller.token())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"amount": 100.00, "paymentMethod": "CASH", "receiptReference": "%s"}
                    """.formatted(uniqueReceipt("MIK"))))
            .andExpect(status().isBadRequest());

        mockMvc.perform(post("/api/v1/admin/accounts/" + accountId + "/branch-deposits")
                .header("Authorization", "Bearer " + teller.token())
                .header("Idempotency-Key", "not-a-valid-uuid")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"amount": 100.00, "paymentMethod": "CASH", "receiptReference": "%s"}
                    """.formatted(uniqueReceipt("IIK"))))
            .andExpect(status().isBadRequest());
    }

    @Test
    @DisplayName("8. Replaying with identical key returns cached 200 response without second transaction")
    void duplicateIdempotencyKeyReturnsReplay() throws Exception {
        TestSupport.TestCustomer customer = testSupport.createApprovedCustomer("ledger8");
        TestSupport.TestEmployee teller = testSupport.createTeller();
        Long accountId = customer.primaryAccountId();
        String key = UUID.randomUUID().toString();
        String receipt = uniqueReceipt("RPL");

        String payload = """
            {
                "amount": 500.00,
                "paymentMethod": "DD",
                "receiptReference": "%s",
                "remarks": "Salary DD deposit"
            }
            """.formatted(receipt);

        MvcResult firstResult = mockMvc.perform(post("/api/v1/admin/accounts/" + accountId + "/branch-deposits")
                .header("Authorization", "Bearer " + teller.token())
                .header("Idempotency-Key", key)
                .contentType(MediaType.APPLICATION_JSON)
                .content(payload))
            .andExpect(status().isCreated())
            .andReturn();

        Long txnId1 = objectMapper.readTree(firstResult.getResponse().getContentAsString()).get("transactionId").asLong();
        int txnCountBefore = jdbcTemplate.queryForObject("SELECT count(*) FROM transactions", Integer.class);
        int ledgerCountBefore = jdbcTemplate.queryForObject("SELECT count(*) FROM ledger_entries", Integer.class);

        MvcResult replayResult = mockMvc.perform(post("/api/v1/admin/accounts/" + accountId + "/branch-deposits")
                .header("Authorization", "Bearer " + teller.token())
                .header("Idempotency-Key", key)
                .contentType(MediaType.APPLICATION_JSON)
                .content(payload))
            .andExpect(status().isOk())
            .andExpect(header().string("Idempotent-Replay", "true"))
            .andReturn();

        Long txnId2 = objectMapper.readTree(replayResult.getResponse().getContentAsString()).get("transactionId").asLong();
        assertThat(txnId2).isEqualTo(txnId1);

        assertThat(jdbcTemplate.queryForObject("SELECT count(*) FROM transactions", Integer.class)).isEqualTo(txnCountBefore);
        assertThat(jdbcTemplate.queryForObject("SELECT count(*) FROM ledger_entries", Integer.class)).isEqualTo(ledgerCountBefore);
    }

    @Test
    @DisplayName("9. Reusing an idempotency key with different request parameters returns 422 IDEMPOTENCY_KEY_REUSED")
    void reusingKeyWithDifferentParametersFails() throws Exception {
        TestSupport.TestCustomer customer = testSupport.createApprovedCustomer("ledger9");
        TestSupport.TestEmployee teller = testSupport.createTeller();
        Long accountId = customer.primaryAccountId();
        String key = UUID.randomUUID().toString();
        String receipt = uniqueReceipt("DIF");

        mockMvc.perform(post("/api/v1/admin/accounts/" + accountId + "/branch-deposits")
                .header("Authorization", "Bearer " + teller.token())
                .header("Idempotency-Key", key)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"amount": 300.00, "paymentMethod": "CASH", "receiptReference": "%s"}
                    """.formatted(receipt)))
            .andExpect(status().isCreated());

        mockMvc.perform(post("/api/v1/admin/accounts/" + accountId + "/branch-deposits")
                .header("Authorization", "Bearer " + teller.token())
                .header("Idempotency-Key", key)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"amount": 400.00, "paymentMethod": "CASH", "receiptReference": "%s"}
                    """.formatted(receipt)))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.code").value("IDEMPOTENCY_KEY_REUSED"));
    }

    @Test
    @DisplayName("10. Daily withdrawal limit (100,000.00) is enforced per business day")
    void dailyWithdrawalLimitEnforced() throws Exception {
        TestSupport.TestCustomer customer = testSupport.createApprovedCustomer("ledger10");
        TestSupport.TestEmployee teller = testSupport.createTeller();
        Long accountId = testSupport.openAdditionalAccount(customer, "CURRENT").id();

        testSupport.branchDeposit(accountId, "150000.00");

        mockMvc.perform(post("/api/v1/admin/accounts/" + accountId + "/branch-withdrawals")
                .header("Authorization", "Bearer " + teller.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"amount": 70000.00, "paymentMethod": "CASH", "receiptReference": "%s"}
                    """.formatted(uniqueReceipt("W1"))))
            .andExpect(status().isCreated());

        mockMvc.perform(post("/api/v1/admin/accounts/" + accountId + "/branch-withdrawals")
                .header("Authorization", "Bearer " + teller.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"amount": 40000.00, "paymentMethod": "CASH", "receiptReference": "%s"}
                    """.formatted(uniqueReceipt("W2"))))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.code").value("DAILY_WITHDRAWAL_LIMIT_EXCEEDED"));

        AccountRecord acc = accountRepository.findById(accountId).orElseThrow();
        assertThat(acc.balance()).isEqualByComparingTo(new BigDecimal("80000.00"));
    }

    @Test
    @DisplayName("11. 20 concurrent branch withdrawals allow exactly N successes; balance never negative")
    void concurrentWithdrawalsNSuccesses() throws Exception {
        TestSupport.TestCustomer customer = testSupport.createApprovedCustomer("ledger11");
        TestSupport.TestEmployee teller = testSupport.createTeller();
        Long accountId = testSupport.openAdditionalAccount(customer, "CURRENT").id();

        testSupport.branchDeposit(accountId, "500.00");

        int totalRequests = 20;
        ExecutorService executor = Executors.newFixedThreadPool(10);
        CountDownLatch startLatch = new CountDownLatch(1);
        CountDownLatch doneLatch = new CountDownLatch(totalRequests);

        AtomicInteger successes = new AtomicInteger(0);
        AtomicInteger failures = new AtomicInteger(0);

        for (int i = 0; i < totalRequests; i++) {
            final String receipt = uniqueReceipt("CW" + i);
            executor.submit(() -> {
                try {
                    startLatch.await();
                    MvcResult res = mockMvc.perform(post("/api/v1/admin/accounts/" + accountId + "/branch-withdrawals")
                            .header("Authorization", "Bearer " + teller.token())
                            .header("Idempotency-Key", UUID.randomUUID().toString())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                {"amount": 100.00, "paymentMethod": "CASH", "receiptReference": "%s"}
                                """.formatted(receipt)))
                        .andReturn();

                    if (res.getResponse().getStatus() == 201) {
                        successes.incrementAndGet();
                    } else {
                        failures.incrementAndGet();
                    }
                } catch (Exception e) {
                    failures.incrementAndGet();
                } finally {
                    doneLatch.countDown();
                }
            });
        }

        startLatch.countDown();
        doneLatch.await();
        executor.shutdown();

        assertThat(successes.get()).isEqualTo(5);
        assertThat(failures.get()).isEqualTo(15);

        AccountRecord acc = accountRepository.findById(accountId).orElseThrow();
        assertThat(acc.balance()).isEqualByComparingTo(BigDecimal.ZERO);

        BigDecimal totalDebits = jdbcTemplate.queryForObject(
            "SELECT COALESCE(SUM(amount), 0) FROM ledger_entries WHERE account_id = ? AND direction = 'DEBIT'",
            BigDecimal.class, accountId);
        BigDecimal totalCredits = jdbcTemplate.queryForObject(
            "SELECT COALESCE(SUM(amount), 0) FROM ledger_entries WHERE account_id = ? AND direction = 'CREDIT'",
            BigDecimal.class, accountId);
        assertThat(totalCredits.subtract(totalDebits)).isEqualByComparingTo(acc.balance());
    }

    @Test
    @DisplayName("12. Concurrent duplicate requests with same key produce exactly one transaction")
    void concurrentDuplicateRequestsSameKey() throws Exception {
        TestSupport.TestCustomer customer = testSupport.createApprovedCustomer("ledger12");
        TestSupport.TestEmployee teller = testSupport.createTeller();
        Long accountId = customer.primaryAccountId();
        String sharedKey = UUID.randomUUID().toString();
        String receipt = uniqueReceipt("CDUP");

        int threads = 5;
        ExecutorService executor = Executors.newFixedThreadPool(threads);
        CountDownLatch startLatch = new CountDownLatch(1);
        CountDownLatch doneLatch = new CountDownLatch(threads);
        List<Integer> statusCodes = new ArrayList<>();

        for (int i = 0; i < threads; i++) {
            executor.submit(() -> {
                try {
                    startLatch.await();
                    MvcResult res = mockMvc.perform(post("/api/v1/admin/accounts/" + accountId + "/branch-deposits")
                            .header("Authorization", "Bearer " + teller.token())
                            .header("Idempotency-Key", sharedKey)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                {"amount": 250.00, "paymentMethod": "CASH", "receiptReference": "%s"}
                                """.formatted(receipt)))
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

        long createdCount = statusCodes.stream().filter(c -> c == 201).count();
        assertThat(createdCount).isEqualTo(1);

        int idempTxnCount = jdbcTemplate.queryForObject(
            "SELECT count(*) FROM idempotency_records WHERE idempotency_key = ? AND status = 'COMPLETED'",
            Integer.class, sharedKey);
        assertThat(idempTxnCount).isEqualTo(1);

        AccountRecord acc = accountRepository.findById(accountId).orElseThrow();
        assertThat(acc.balance()).isEqualByComparingTo(new BigDecimal("250.00"));
    }
}
