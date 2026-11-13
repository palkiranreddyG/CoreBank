package com.corebank;

import com.corebank.account.AccountRecord;
import com.corebank.account.AccountRepository;
import com.corebank.account.LuhnUtils;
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
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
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

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private AccountRepository accountRepository;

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

    private String uniqueEmail() {
        return "ledger." + UUID.randomUUID().toString().substring(0, 8) + "@example.com";
    }

    private String uniquePhone() {
        return "9" + String.format("%09d", Math.abs(UUID.randomUUID().getLeastSignificantBits()) % 1_000_000_000L);
    }

    private record TestCustomer(Long userId, Long customerId, String token) {}

    private TestCustomer registerCustomer() throws Exception {
        String email = uniqueEmail();
        String phone = uniquePhone();
        String json = """
            {
                "email": "%s",
                "password": "StrongPassword123!",
                "fullName": "Ledger Customer",
                "phone": "%s",
                "dateOfBirth": "1993-04-12",
                "address": "77 Brigade Road, Bengaluru"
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

    // -------------------------------------------------------------------------
    // 1. Basic Deposit & Withdrawal Success
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("1. Successful cash deposit debits Cash Clearing and credits customer account")
    void successfulDeposit() throws Exception {
        TestCustomer customer = registerCustomer();
        Long accountId = openAccount(customer, "SAVINGS");
        String key = UUID.randomUUID().toString();

        MvcResult result = mockMvc.perform(post("/api/v1/accounts/" + accountId + "/deposits")
                .header("Authorization", "Bearer " + customer.token())
                .header("Idempotency-Key", key)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {
                        "amount": 1500.00,
                        "description": "Initial cash deposit"
                    }
                    """))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.transactionId").isNumber())
            .andExpect(jsonPath("$.reference").value(org.hamcrest.Matchers.startsWith("TXN-")))
            .andExpect(jsonPath("$.type").value("DEPOSIT"))
            .andExpect(jsonPath("$.amount").value(1500.00))
            .andExpect(jsonPath("$.balanceAfter").value(1500.00))
            .andReturn();

        Long txnId = objectMapper.readTree(result.getResponse().getContentAsString()).get("transactionId").asLong();

        // Verify balance in DB
        AccountRecord acc = accountRepository.findById(accountId).orElseThrow();
        assertThat(acc.balance()).isEqualByComparingTo(new BigDecimal("1500.00"));

        // Verify ledger entries in DB
        Integer entryCount = jdbcTemplate.queryForObject(
            "SELECT count(*) FROM ledger_entries WHERE transaction_id = ?",
            Integer.class,
            txnId
        );
        assertThat(entryCount).isEqualTo(2);

        // Verify double-entry balance: 1 DEBIT on Cash Clearing, 1 CREDIT on Customer
        BigDecimal debitSum = jdbcTemplate.queryForObject(
            "SELECT sum(amount) FROM ledger_entries WHERE transaction_id = ? AND direction = 'DEBIT'",
            BigDecimal.class,
            txnId
        );
        BigDecimal creditSum = jdbcTemplate.queryForObject(
            "SELECT sum(amount) FROM ledger_entries WHERE transaction_id = ? AND direction = 'CREDIT'",
            BigDecimal.class,
            txnId
        );
        assertThat(debitSum).isEqualByComparingTo(new BigDecimal("1500.00"));
        assertThat(creditSum).isEqualByComparingTo(new BigDecimal("1500.00"));
    }

    @Test
    @DisplayName("2. Successful withdrawal debits customer account and credits Cash Clearing")
    void successfulWithdrawal() throws Exception {
        TestCustomer customer = registerCustomer();
        Long accountId = openAccount(customer, "CURRENT");

        // Deposit 2000 first
        mockMvc.perform(post("/api/v1/accounts/" + accountId + "/deposits")
                .header("Authorization", "Bearer " + customer.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"amount": 2000.00}
                    """))
            .andExpect(status().isCreated());

        // Withdraw 750
        mockMvc.perform(post("/api/v1/accounts/" + accountId + "/withdrawals")
                .header("Authorization", "Bearer " + customer.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {
                        "amount": 750.00,
                        "description": "ATM withdrawal"
                    }
                    """))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.type").value("WITHDRAWAL"))
            .andExpect(jsonPath("$.amount").value(750.00))
            .andExpect(jsonPath("$.balanceAfter").value(1250.00));

        AccountRecord acc = accountRepository.findById(accountId).orElseThrow();
        assertThat(acc.balance()).isEqualByComparingTo(new BigDecimal("1250.00"));
    }

    // -------------------------------------------------------------------------
    // 2. Failure Cases & Invariant Rollbacks
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("3. Insufficient funds rejects withdrawal with 422 and leaves ledger unchanged")
    void insufficientFundsRejection() throws Exception {
        TestCustomer customer = registerCustomer();
        Long accountId = openAccount(customer, "SAVINGS");

        // Deposit 100
        mockMvc.perform(post("/api/v1/accounts/" + accountId + "/deposits")
                .header("Authorization", "Bearer " + customer.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"amount": 100.00}
                    """))
            .andExpect(status().isCreated());

        int initialEntries = jdbcTemplate.queryForObject(
            "SELECT count(*) FROM ledger_entries WHERE account_id = ?",
            Integer.class,
            accountId
        );

        String failKey = UUID.randomUUID().toString();

        // Attempt withdrawal of 150 -> 422
        mockMvc.perform(post("/api/v1/accounts/" + accountId + "/withdrawals")
                .header("Authorization", "Bearer " + customer.token())
                .header("Idempotency-Key", failKey)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"amount": 150.00}
                    """))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.code").value("INSUFFICIENT_FUNDS"));

        // Balance remains 100.00
        AccountRecord acc = accountRepository.findById(accountId).orElseThrow();
        assertThat(acc.balance()).isEqualByComparingTo(new BigDecimal("100.00"));

        // Ledger entries unchanged
        int finalEntries = jdbcTemplate.queryForObject(
            "SELECT count(*) FROM ledger_entries WHERE account_id = ?",
            Integer.class,
            accountId
        );
        assertThat(finalEntries).isEqualTo(initialEntries);

        // Rollback verification: idempotency record for failKey rolled back
        int idempCount = jdbcTemplate.queryForObject(
            "SELECT count(*) FROM idempotency_records WHERE idempotency_key = ?",
            Integer.class,
            failKey
        );
        assertThat(idempCount).isEqualTo(0);
    }

    @Test
    @DisplayName("4. Invalid amounts (0, negative, 3 decimals, over max) are rejected with 400")
    void invalidAmountsRejected() throws Exception {
        TestCustomer customer = registerCustomer();
        Long accountId = openAccount(customer, "SAVINGS");

        // Zero amount
        mockMvc.perform(post("/api/v1/accounts/" + accountId + "/deposits")
                .header("Authorization", "Bearer " + customer.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"amount": 0}
                    """))
            .andExpect(status().isBadRequest());

        // Negative amount
        mockMvc.perform(post("/api/v1/accounts/" + accountId + "/deposits")
                .header("Authorization", "Bearer " + customer.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"amount": -50.00}
                    """))
            .andExpect(status().isBadRequest());

        // 3 decimals
        mockMvc.perform(post("/api/v1/accounts/" + accountId + "/deposits")
                .header("Authorization", "Bearer " + customer.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"amount": 10.555}
                    """))
            .andExpect(status().isBadRequest());

        // Over max limit (200,000.00)
        mockMvc.perform(post("/api/v1/accounts/" + accountId + "/deposits")
                .header("Authorization", "Bearer " + customer.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"amount": 200000.01}
                    """))
            .andExpect(status().isBadRequest());
    }

    @Test
    @DisplayName("5. Non-active accounts (FROZEN and CLOSED) reject transactions with 422")
    void nonActiveAccountsRejectTransactions() throws Exception {
        TestCustomer customer = registerCustomer();
        Long accountId = openAccount(customer, "SAVINGS");

        // Freeze account
        jdbcTemplate.update("UPDATE accounts SET status = 'FROZEN' WHERE id = ?", accountId);

        mockMvc.perform(post("/api/v1/accounts/" + accountId + "/deposits")
                .header("Authorization", "Bearer " + customer.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"amount": 100.00}
                    """))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.code").value("ACCOUNT_INACTIVE"));

        // Close account
        jdbcTemplate.update("UPDATE accounts SET status = 'CLOSED', closed_at = now() WHERE id = ?", accountId);

        mockMvc.perform(post("/api/v1/accounts/" + accountId + "/withdrawals")
                .header("Authorization", "Bearer " + customer.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"amount": 50.00}
                    """))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.code").value("ACCOUNT_INACTIVE"));
    }

    @Test
    @DisplayName("6. Transactions on another customer's account or system account return 404")
    void unauthorizedAccountAccessReturns404() throws Exception {
        TestCustomer custA = registerCustomer();
        TestCustomer custB = registerCustomer();

        Long bAccountId = openAccount(custB, "SAVINGS");

        // Customer A attempts deposit on Customer B's account
        mockMvc.perform(post("/api/v1/accounts/" + bAccountId + "/deposits")
                .header("Authorization", "Bearer " + custA.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"amount": 100.00}
                    """))
            .andExpect(status().isNotFound())
            .andExpect(jsonPath("$.code").value("ACCOUNT_NOT_FOUND"));

        // Customer attempts deposit on system cash clearing account
        Long sysId = jdbcTemplate.queryForObject(
            "SELECT id FROM accounts WHERE kind = 'SYSTEM' LIMIT 1",
            Long.class
        );
        mockMvc.perform(post("/api/v1/accounts/" + sysId + "/deposits")
                .header("Authorization", "Bearer " + custA.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"amount": 100.00}
                    """))
            .andExpect(status().isNotFound())
            .andExpect(jsonPath("$.code").value("ACCOUNT_NOT_FOUND"));
    }

    // -------------------------------------------------------------------------
    // 3. Idempotency Tests
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("7. Missing or invalid Idempotency-Key returns 400 Bad Request")
    void missingOrInvalidIdempotencyKeyReturns400() throws Exception {
        TestCustomer customer = registerCustomer();
        Long accountId = openAccount(customer, "SAVINGS");

        // Missing header
        mockMvc.perform(post("/api/v1/accounts/" + accountId + "/deposits")
                .header("Authorization", "Bearer " + customer.token())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"amount": 100.00}
                    """))
            .andExpect(status().isBadRequest());

        // Invalid UUID format
        mockMvc.perform(post("/api/v1/accounts/" + accountId + "/deposits")
                .header("Authorization", "Bearer " + customer.token())
                .header("Idempotency-Key", "not-a-valid-uuid")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"amount": 100.00}
                    """))
            .andExpect(status().isBadRequest());
    }

    @Test
    @DisplayName("8. Replaying with identical key returns cached 200 response without second transaction")
    void duplicateIdempotencyKeyReturnsReplay() throws Exception {
        TestCustomer customer = registerCustomer();
        Long accountId = openAccount(customer, "SAVINGS");
        String key = UUID.randomUUID().toString();

        String payload = """
            {
                "amount": 500.00,
                "description": "Salary deposit"
            }
            """;

        // Initial request -> 201 Created
        MvcResult firstResult = mockMvc.perform(post("/api/v1/accounts/" + accountId + "/deposits")
                .header("Authorization", "Bearer " + customer.token())
                .header("Idempotency-Key", key)
                .contentType(MediaType.APPLICATION_JSON)
                .content(payload))
            .andExpect(status().isCreated())
            .andReturn();

        Long txnId1 = objectMapper.readTree(firstResult.getResponse().getContentAsString()).get("transactionId").asLong();

        int txnCountBefore = jdbcTemplate.queryForObject("SELECT count(*) FROM transactions", Integer.class);
        int ledgerCountBefore = jdbcTemplate.queryForObject("SELECT count(*) FROM ledger_entries", Integer.class);

        // Replay with identical key and payload -> 200 OK + Idempotent-Replay header
        MvcResult replayResult = mockMvc.perform(post("/api/v1/accounts/" + accountId + "/deposits")
                .header("Authorization", "Bearer " + customer.token())
                .header("Idempotency-Key", key)
                .contentType(MediaType.APPLICATION_JSON)
                .content(payload))
            .andExpect(status().isOk())
            .andExpect(header().string("Idempotent-Replay", "true"))
            .andReturn();

        Long txnId2 = objectMapper.readTree(replayResult.getResponse().getContentAsString()).get("transactionId").asLong();
        assertThat(txnId2).isEqualTo(txnId1);

        // Verify no second transaction or ledger entries were created
        int txnCountAfter = jdbcTemplate.queryForObject("SELECT count(*) FROM transactions", Integer.class);
        int ledgerCountAfter = jdbcTemplate.queryForObject("SELECT count(*) FROM ledger_entries", Integer.class);

        assertThat(txnCountAfter).isEqualTo(txnCountBefore);
        assertThat(ledgerCountAfter).isEqualTo(ledgerCountBefore);
    }

    @Test
    @DisplayName("9. Reusing an idempotency key with different request parameters returns 422 IDEMPOTENCY_KEY_REUSED")
    void reusingKeyWithDifferentParametersFails() throws Exception {
        TestCustomer customer = registerCustomer();
        Long accountId = openAccount(customer, "SAVINGS");
        String key = UUID.randomUUID().toString();

        // 1st request with 300.00
        mockMvc.perform(post("/api/v1/accounts/" + accountId + "/deposits")
                .header("Authorization", "Bearer " + customer.token())
                .header("Idempotency-Key", key)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"amount": 300.00}
                    """))
            .andExpect(status().isCreated());

        // 2nd request with SAME key but 400.00 -> 422
        mockMvc.perform(post("/api/v1/accounts/" + accountId + "/deposits")
                .header("Authorization", "Bearer " + customer.token())
                .header("Idempotency-Key", key)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"amount": 400.00}
                    """))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.code").value("IDEMPOTENCY_KEY_REUSED"));
    }

    @Test
    @DisplayName("10. Daily withdrawal limit (100,000.00) is enforced per business day")
    void dailyWithdrawalLimitEnforced() throws Exception {
        TestCustomer customer = registerCustomer();
        Long accountId = openAccount(customer, "CURRENT");

        // Deposit 150,000
        mockMvc.perform(post("/api/v1/accounts/" + accountId + "/deposits")
                .header("Authorization", "Bearer " + customer.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"amount": 150000.00}
                    """))
            .andExpect(status().isCreated());

        // Withdraw 70,000 -> OK (cumulative: 70,000)
        mockMvc.perform(post("/api/v1/accounts/" + accountId + "/withdrawals")
                .header("Authorization", "Bearer " + customer.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"amount": 70000.00}
                    """))
            .andExpect(status().isCreated());

        // Attempt to withdraw another 40,000 -> 70,000 + 40,000 = 110,000 > 100,000 -> 422
        mockMvc.perform(post("/api/v1/accounts/" + accountId + "/withdrawals")
                .header("Authorization", "Bearer " + customer.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"amount": 40000.00}
                    """))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.code").value("DAILY_WITHDRAWAL_LIMIT_EXCEEDED"));

        // Balance remains 80,000
        AccountRecord acc = accountRepository.findById(accountId).orElseThrow();
        assertThat(acc.balance()).isEqualByComparingTo(new BigDecimal("80000.00"));
    }

    // -------------------------------------------------------------------------
    // 4. Concurrency & Stress Tests
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("11. 20 concurrent withdrawals allow exactly N successes; balance never negative")
    void concurrentWithdrawalsNSuccesses() throws Exception {
        TestCustomer customer = registerCustomer();
        Long accountId = openAccount(customer, "CURRENT");

        // Initial deposit: 500.00 (permits exactly 5 withdrawals of 100.00)
        mockMvc.perform(post("/api/v1/accounts/" + accountId + "/deposits")
                .header("Authorization", "Bearer " + customer.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"amount": 500.00}
                    """))
            .andExpect(status().isCreated());

        int totalRequests = 20;
        ExecutorService executor = Executors.newFixedThreadPool(10);
        CountDownLatch startLatch = new CountDownLatch(1);
        CountDownLatch doneLatch = new CountDownLatch(totalRequests);

        AtomicInteger successes = new AtomicInteger(0);
        AtomicInteger failures = new AtomicInteger(0);

        for (int i = 0; i < totalRequests; i++) {
            executor.submit(() -> {
                try {
                    startLatch.await();
                    MvcResult res = mockMvc.perform(post("/api/v1/accounts/" + accountId + "/withdrawals")
                            .header("Authorization", "Bearer " + customer.token())
                            .header("Idempotency-Key", UUID.randomUUID().toString())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                {"amount": 100.00}
                                """))
                        .andReturn();

                    int code = res.getResponse().getStatus();
                    if (code == 201) {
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

        // Release all threads simultaneously
        startLatch.countDown();
        doneLatch.await();
        executor.shutdown();

        // Exactly 5 must succeed
        assertThat(successes.get()).isEqualTo(5);
        assertThat(failures.get()).isEqualTo(15);

        // Final balance must be exactly 0.00 and never negative
        AccountRecord acc = accountRepository.findById(accountId).orElseThrow();
        assertThat(acc.balance()).isEqualByComparingTo(BigDecimal.ZERO);

        // Invariant: balance == sum of credits - sum of debits in ledger_entries
        BigDecimal totalDebits = jdbcTemplate.queryForObject(
            "SELECT COALESCE(SUM(amount), 0) FROM ledger_entries WHERE account_id = ? AND direction = 'DEBIT'",
            BigDecimal.class,
            accountId
        );
        BigDecimal totalCredits = jdbcTemplate.queryForObject(
            "SELECT COALESCE(SUM(amount), 0) FROM ledger_entries WHERE account_id = ? AND direction = 'CREDIT'",
            BigDecimal.class,
            accountId
        );
        assertThat(totalCredits.subtract(totalDebits)).isEqualByComparingTo(acc.balance());
    }

    @Test
    @DisplayName("12. Concurrent duplicate requests with same key produce exactly one transaction")
    void concurrentDuplicateRequestsSameKey() throws Exception {
        TestCustomer customer = registerCustomer();
        Long accountId = openAccount(customer, "SAVINGS");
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
                    MvcResult res = mockMvc.perform(post("/api/v1/accounts/" + accountId + "/deposits")
                            .header("Authorization", "Bearer " + customer.token())
                            .header("Idempotency-Key", sharedKey)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                {"amount": 250.00}
                                """))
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

        // Exactly one created (201), others are replays (200) or concurrent conflicts (409)
        long createdCount = statusCodes.stream().filter(c -> c == 201).count();
        assertThat(createdCount).isEqualTo(1);

        // Verify only ONE transaction created in DB for this key
        int idempTxnCount = jdbcTemplate.queryForObject(
            "SELECT count(*) FROM idempotency_records WHERE idempotency_key = ? AND status = 'COMPLETED'",
            Integer.class,
            sharedKey
        );
        assertThat(idempTxnCount).isEqualTo(1);

        // Balance is exactly 250.00
        AccountRecord acc = accountRepository.findById(accountId).orElseThrow();
        assertThat(acc.balance()).isEqualByComparingTo(new BigDecimal("250.00"));
    }
}

