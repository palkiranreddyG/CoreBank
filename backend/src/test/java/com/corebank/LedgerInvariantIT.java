package com.corebank;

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
import java.util.Random;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Ledger invariant tests:
 * - For every account: balance == SUM(CREDIT) - SUM(DEBIT) in ledger_entries
 * - No customer account balance < 0
 * - For every transaction: SUM(DEBIT) == SUM(CREDIT) (double-entry)
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class LedgerInvariantIT {

    @Autowired MockMvc mockMvc;
    @Autowired ObjectMapper objectMapper;
    @Autowired UserRepository userRepository;
    @Autowired AccountRepository accountRepository;
    @Autowired JwtTokenProvider jwtTokenProvider;
    @Autowired RateLimitFilter rateLimitFilter;
    @Autowired JdbcTemplate jdbcTemplate;

    private static final int NUM_CUSTOMERS = 5;
    private static final BigDecimal INITIAL_DEPOSIT = new BigDecimal("10000.00");
    private static final int OPS_PER_RUN = 50; // 50 sequential + 50 concurrent = 100+ total ops

    @BeforeEach
    void resetRateLimiter() {
        rateLimitFilter.clear();
    }

    private record TestCustomer(Long userId, Long customerId, Long accountId, String accountNumber, String token) {}

    private String uniqueEmail(String prefix) {
        return prefix + "." + UUID.randomUUID().toString().substring(0, 8) + "@invariant.test";
    }

    private String uniquePhone() {
        return "9" + String.format("%09d", Math.abs(UUID.randomUUID().getLeastSignificantBits()) % 1_000_000_000L);
    }

    private TestCustomer createCustomerWithAccount(String prefix) throws Exception {
        String email = uniqueEmail(prefix);
        String phone = uniquePhone();
        MvcResult regResult = mockMvc.perform(post("/api/v1/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"email":"%s","password":"StrongPassword123!","fullName":"Invariant User","phone":"%s","dateOfBirth":"1990-01-01"}
                    """.formatted(email, phone)))
            .andExpect(status().isCreated())
            .andReturn();
        JsonNode reg = objectMapper.readTree(regResult.getResponse().getContentAsString());
        Long userId = reg.get("userId").asLong();
        Long customerId = reg.get("customerId").asLong();
        var user = userRepository.findById(userId).orElseThrow();
        String token = jwtTokenProvider.generateAccessToken(user.id(), user.email(), user.roles());

        MvcResult accResult = mockMvc.perform(post("/api/v1/accounts")
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"type\":\"SAVINGS\"}"))
            .andExpect(status().isCreated())
            .andReturn();
        Long accountId = objectMapper.readTree(accResult.getResponse().getContentAsString()).get("id").asLong();
        String accountNumber = accountRepository.findById(accountId).orElseThrow().accountNumber();

        // Seed initial deposit
        mockMvc.perform(post("/api/v1/accounts/" + accountId + "/deposits")
                .header("Authorization", "Bearer " + token)
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"amount\":\"" + INITIAL_DEPOSIT.toPlainString() + "\"}"))
            .andExpect(status().isCreated());

        return new TestCustomer(userId, customerId, accountId, accountNumber, token);
    }

    private void executeRandomOp(List<TestCustomer> customers, Random rng) throws Exception {
        int srcIdx = rng.nextInt(customers.size());
        TestCustomer src = customers.get(srcIdx);

        int opType = rng.nextInt(3); // 0=deposit, 1=withdrawal, 2=transfer
        // Choose amounts: mix of valid and some that might fail (too large)
        String[] amounts = {"50.00", "100.00", "500.00", "1000.00", "5000.00", "20000.00"};
        String amount = amounts[rng.nextInt(amounts.length)];

        if (opType == 0) {
            // Deposit
            mockMvc.perform(post("/api/v1/accounts/" + src.accountId() + "/deposits")
                    .header("Authorization", "Bearer " + src.token())
                    .header("Idempotency-Key", UUID.randomUUID().toString())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"amount\":" + amount + "}"))
                .andReturn(); // ignore status – some may fail
        } else if (opType == 1) {
            // Withdrawal
            mockMvc.perform(post("/api/v1/accounts/" + src.accountId() + "/withdrawals")
                    .header("Authorization", "Bearer " + src.token())
                    .header("Idempotency-Key", UUID.randomUUID().toString())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"amount\":" + amount + "}"))
                .andReturn();
        } else {
            // Transfer to a different customer
            int dstIdx = (srcIdx + 1 + rng.nextInt(customers.size() - 1)) % customers.size();
            TestCustomer dst = customers.get(dstIdx);
            mockMvc.perform(post("/api/v1/transfers")
                    .header("Authorization", "Bearer " + src.token())
                    .header("Idempotency-Key", UUID.randomUUID().toString())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("""
                        {"fromAccountId":%d,"toAccountNumber":"%s","amount":%s}
                        """.formatted(src.accountId(), dst.accountNumber(), amount)))
                .andReturn();
        }
    }

    private void assertInvariants(List<TestCustomer> customers) {
        for (TestCustomer c : customers) {
            Long accountId = c.accountId();

            // Current balance from DB
            BigDecimal dbBalance = accountRepository.findById(accountId).orElseThrow().balance();

            // SUM(CREDIT) - SUM(DEBIT) from ledger_entries
            BigDecimal totalCredits = jdbcTemplate.queryForObject(
                "SELECT COALESCE(SUM(amount), 0) FROM ledger_entries WHERE account_id=? AND direction='CREDIT'",
                BigDecimal.class, accountId);
            BigDecimal totalDebits = jdbcTemplate.queryForObject(
                "SELECT COALESCE(SUM(amount), 0) FROM ledger_entries WHERE account_id=? AND direction='DEBIT'",
                BigDecimal.class, accountId);

            BigDecimal ledgerBalance = totalCredits.subtract(totalDebits);

            assertThat(dbBalance)
                .as("Account %d: DB balance should equal ledger balance (credits - debits)", accountId)
                .isEqualByComparingTo(ledgerBalance);

            assertThat(dbBalance)
                .as("Account %d: balance must not be negative", accountId)
                .isGreaterThanOrEqualTo(BigDecimal.ZERO);
        }

        // For every transaction touching our accounts: SUM(DEBIT) == SUM(CREDIT)
        List<Long> accountIds = customers.stream().map(TestCustomer::accountId).toList();
        String inClause = accountIds.stream().map(String::valueOf).reduce((a, b) -> a + "," + b).orElse("0");
        List<Long> txnIds = jdbcTemplate.queryForList(
            "SELECT DISTINCT transaction_id FROM ledger_entries WHERE account_id IN (" + inClause + ")",
            Long.class);

        for (Long txnId : txnIds) {
            BigDecimal debitSum = jdbcTemplate.queryForObject(
                "SELECT COALESCE(SUM(amount), 0) FROM ledger_entries WHERE transaction_id=? AND direction='DEBIT'",
                BigDecimal.class, txnId);
            BigDecimal creditSum = jdbcTemplate.queryForObject(
                "SELECT COALESCE(SUM(amount), 0) FROM ledger_entries WHERE transaction_id=? AND direction='CREDIT'",
                BigDecimal.class, txnId);
            assertThat(debitSum)
                .as("Transaction %d: total DEBIT must equal total CREDIT", txnId)
                .isEqualByComparingTo(creditSum);
        }
    }

    @Test
    @DisplayName("INV1. Sequential: ≥50 ops maintain ledger invariants across 5 accounts")
    void sequentialInvariantTest() throws Exception {
        List<TestCustomer> customers = new ArrayList<>();
        for (int i = 0; i < NUM_CUSTOMERS; i++) {
            customers.add(createCustomerWithAccount("seq" + i));
        }

        Random rng = new Random(12345);
        for (int i = 0; i < OPS_PER_RUN; i++) {
            executeRandomOp(customers, rng);
        }

        assertInvariants(customers);
    }

    @Test
    @DisplayName("INV2. Concurrent: ≥50 ops maintain ledger invariants across 5 accounts")
    void concurrentInvariantTest() throws Exception {
        List<TestCustomer> customers = new ArrayList<>();
        for (int i = 0; i < NUM_CUSTOMERS; i++) {
            customers.add(createCustomerWithAccount("con" + i));
        }

        // Run concurrent ops
        int concurrentOps = OPS_PER_RUN;
        ExecutorService executor = Executors.newFixedThreadPool(10);
        CountDownLatch startLatch = new CountDownLatch(1);
        CountDownLatch doneLatch = new CountDownLatch(concurrentOps);
        Random rng = new Random(99999);
        List<int[]> opParams = new ArrayList<>();
        for (int i = 0; i < concurrentOps; i++) {
            opParams.add(new int[]{rng.nextInt(3),
                rng.nextInt(customers.size()),
                rng.nextInt(customers.size()),
                rng.nextInt(6)});
        }
        String[] amounts = {"50.00", "100.00", "500.00", "1000.00", "5000.00", "20000.00"};

        List<Future<?>> futures = new ArrayList<>();
        for (int[] params : opParams) {
            int opType = params[0];
            int srcIdx = params[1];
            int dstIdx = (params[2] == params[1]) ? (params[2] + 1) % customers.size() : params[2];
            String amount = amounts[params[3]];
            futures.add(executor.submit(() -> {
                try {
                    startLatch.await();
                    TestCustomer src = customers.get(srcIdx);
                    if (opType == 0) {
                        mockMvc.perform(post("/api/v1/accounts/" + src.accountId() + "/deposits")
                                .header("Authorization", "Bearer " + src.token())
                                .header("Idempotency-Key", UUID.randomUUID().toString())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("{\"amount\":" + amount + "}"))
                            .andReturn();
                    } else if (opType == 1) {
                        mockMvc.perform(post("/api/v1/accounts/" + src.accountId() + "/withdrawals")
                                .header("Authorization", "Bearer " + src.token())
                                .header("Idempotency-Key", UUID.randomUUID().toString())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("{\"amount\":" + amount + "}"))
                            .andReturn();
                    } else {
                        TestCustomer dst = customers.get(dstIdx);
                        mockMvc.perform(post("/api/v1/transfers")
                                .header("Authorization", "Bearer " + src.token())
                                .header("Idempotency-Key", UUID.randomUUID().toString())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("""
                                    {"fromAccountId":%d,"toAccountNumber":"%s","amount":%s}
                                    """.formatted(src.accountId(), dst.accountNumber(), amount)))
                            .andReturn();
                    }
                } catch (Exception ignored) {
                } finally {
                    doneLatch.countDown();
                }
            }));
        }

        startLatch.countDown();
        doneLatch.await();
        executor.shutdown();

        assertInvariants(customers);
    }
}

