package com.corebank;

import com.corebank.account.AccountRepository;
import com.corebank.common.security.RateLimitFilter;
import com.corebank.ledger.RecipientVerificationRateLimiter;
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
    @Autowired AccountRepository accountRepository;
    @Autowired RateLimitFilter rateLimitFilter;
    @Autowired RecipientVerificationRateLimiter recipientVerificationRateLimiter;
    @Autowired JdbcTemplate jdbcTemplate;
    @Autowired TestSupport testSupport;

    private static final int NUM_CUSTOMERS = 5;
    private static final BigDecimal INITIAL_DEPOSIT = new BigDecimal("10000.00");
    private static final int OPS_PER_RUN = 50;

    @BeforeEach
    void resetRateLimiter() {
        rateLimitFilter.clear();
        recipientVerificationRateLimiter.clear();
    }

    private record TestCustomer(TestSupport.TestCustomer base, Long accountId, String accountNumber, String token) {}

    private TestCustomer createCustomerWithAccount(String prefix) {
        TestSupport.TestCustomer c = testSupport.createApprovedCustomer(prefix);
        testSupport.branchDeposit(c.primaryAccountId(), INITIAL_DEPOSIT, "Initial invariant seed");
        return new TestCustomer(c, c.primaryAccountId(), c.primaryAccountNumber(), c.token());
    }

    private void executeRandomOp(List<TestCustomer> customers, TestSupport.TestEmployee teller, Random rng) throws Exception {
        int srcIdx = rng.nextInt(customers.size());
        TestCustomer src = customers.get(srcIdx);

        int opType = rng.nextInt(3); // 0=branch deposit, 1=branch withdrawal, 2=transfer
        String[] amounts = {"50.00", "100.00", "500.00", "1000.00", "5000.00", "20000.00"};
        String amount = amounts[rng.nextInt(amounts.length)];

        if (opType == 0) {
            mockMvc.perform(post("/api/v1/admin/accounts/" + src.accountId() + "/branch-deposits")
                    .header("Authorization", "Bearer " + teller.token())
                    .header("Idempotency-Key", UUID.randomUUID().toString())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("""
                        {"amount":%s,"paymentMethod":"CASH","receiptReference":"INV-%s"}
                        """.formatted(amount, UUID.randomUUID().toString().substring(0, 12))))
                .andReturn();
        } else if (opType == 1) {
            mockMvc.perform(post("/api/v1/admin/accounts/" + src.accountId() + "/branch-withdrawals")
                    .header("Authorization", "Bearer " + teller.token())
                    .header("Idempotency-Key", UUID.randomUUID().toString())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("""
                        {"amount":%s,"paymentMethod":"CASH","receiptReference":"INV-%s"}
                        """.formatted(amount, UUID.randomUUID().toString().substring(0, 12))))
                .andReturn();
        } else {
            int dstIdx = (srcIdx + 1 + rng.nextInt(customers.size() - 1)) % customers.size();
            TestCustomer dst = customers.get(dstIdx);
            recipientVerificationRateLimiter.clear();
            String vToken = testSupport.verifyRecipientToken(src.base(), dst.accountNumber());
            mockMvc.perform(post("/api/v1/transfers")
                    .header("Authorization", "Bearer " + src.token())
                    .header("Idempotency-Key", UUID.randomUUID().toString())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("""
                        {"fromAccountId":%d,"toAccountNumber":"%s","amount":%s,"verificationToken":"%s","mpin":"%s"}
                        """.formatted(src.accountId(), dst.accountNumber(), amount, vToken, src.base().mpin())))
                .andReturn();
        }
    }

    private void assertInvariants(List<TestCustomer> customers) {
        for (TestCustomer c : customers) {
            Long accountId = c.accountId();
            BigDecimal dbBalance = accountRepository.findById(accountId).orElseThrow().balance();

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
        TestSupport.TestEmployee teller = testSupport.createTeller();
        List<TestCustomer> customers = new ArrayList<>();
        for (int i = 0; i < NUM_CUSTOMERS; i++) {
            customers.add(createCustomerWithAccount("seq" + i));
        }

        Random rng = new Random(12345);
        for (int i = 0; i < OPS_PER_RUN; i++) {
            executeRandomOp(customers, teller, rng);
        }

        assertInvariants(customers);
    }

    @Test
    @DisplayName("INV2. Concurrent: ≥50 ops maintain ledger invariants across 5 accounts")
    void concurrentInvariantTest() throws Exception {
        TestSupport.TestEmployee teller = testSupport.createTeller();
        List<TestCustomer> customers = new ArrayList<>();
        for (int i = 0; i < NUM_CUSTOMERS; i++) {
            customers.add(createCustomerWithAccount("con" + i));
        }

        int concurrentOps = OPS_PER_RUN;
        ExecutorService executor = Executors.newFixedThreadPool(10);
        CountDownLatch startLatch = new CountDownLatch(1);
        CountDownLatch doneLatch = new CountDownLatch(concurrentOps);
        Random rng = new Random(99999);
        record OpPlan(int opType, int srcIdx, int dstIdx, String amount, String vToken) {}
        List<OpPlan> opPlans = new ArrayList<>();
        String[] amounts = {"50.00", "100.00", "500.00", "1000.00", "5000.00", "20000.00"};
        for (int i = 0; i < concurrentOps; i++) {
            int opType = rng.nextInt(3);
            int srcIdx = rng.nextInt(customers.size());
            int dstIdx = rng.nextInt(customers.size());
            if (dstIdx == srcIdx) {
                dstIdx = (dstIdx + 1) % customers.size();
            }
            String amount = amounts[rng.nextInt(amounts.length)];
            String vToken = null;
            if (opType == 2) {
                recipientVerificationRateLimiter.clear();
                vToken = testSupport.verifyRecipientToken(customers.get(srcIdx).base(), customers.get(dstIdx).accountNumber());
            }
            opPlans.add(new OpPlan(opType, srcIdx, dstIdx, amount, vToken));
        }

        List<Future<?>> futures = new ArrayList<>();
        for (OpPlan plan : opPlans) {
            futures.add(executor.submit(() -> {
                try {
                    startLatch.await();
                    TestCustomer src = customers.get(plan.srcIdx());
                    if (plan.opType() == 0) {
                        mockMvc.perform(post("/api/v1/admin/accounts/" + src.accountId() + "/branch-deposits")
                                .header("Authorization", "Bearer " + teller.token())
                                .header("Idempotency-Key", UUID.randomUUID().toString())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("""
                                    {"amount":%s,"paymentMethod":"CASH","receiptReference":"CON-%s"}
                                    """.formatted(plan.amount(), UUID.randomUUID().toString().substring(0, 12))))
                            .andReturn();
                    } else if (plan.opType() == 1) {
                        mockMvc.perform(post("/api/v1/admin/accounts/" + src.accountId() + "/branch-withdrawals")
                                .header("Authorization", "Bearer " + teller.token())
                                .header("Idempotency-Key", UUID.randomUUID().toString())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("""
                                    {"amount":%s,"paymentMethod":"CASH","receiptReference":"CON-%s"}
                                    """.formatted(plan.amount(), UUID.randomUUID().toString().substring(0, 12))))
                            .andReturn();
                    } else {
                        TestCustomer dst = customers.get(plan.dstIdx());
                        mockMvc.perform(post("/api/v1/transfers")
                                .header("Authorization", "Bearer " + src.token())
                                .header("Idempotency-Key", UUID.randomUUID().toString())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("""
                                    {"fromAccountId":%d,"toAccountNumber":"%s","amount":%s,"verificationToken":"%s","mpin":"%s"}
                                    """.formatted(src.accountId(), dst.accountNumber(), plan.amount(), plan.vToken(), src.base().mpin())))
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
