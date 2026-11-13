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
    @Autowired UserRepository userRepository;
    @Autowired AccountRepository accountRepository;
    @Autowired JwtTokenProvider jwtTokenProvider;
    @Autowired RateLimitFilter rateLimitFilter;
    @Autowired JdbcTemplate jdbcTemplate;

    @BeforeEach
    void resetRateLimiter() {
        rateLimitFilter.clear();
    }

    private record TestCustomer(Long userId, Long customerId, String token) {}

    private String uniqueEmail() {
        return "transfer." + UUID.randomUUID().toString().substring(0, 8) + "@example.com";
    }

    private String uniquePhone() {
        return "9" + String.format("%09d", Math.abs(UUID.randomUUID().getLeastSignificantBits()) % 1_000_000_000L);
    }

    private TestCustomer registerCustomer() throws Exception {
        String email = uniqueEmail();
        String phone = uniquePhone();
        String json = """
            {
                "email": "%s",
                "password": "StrongPassword123!",
                "fullName": "Transfer Customer",
                "phone": "%s",
                "dateOfBirth": "1992-06-15",
                "address": "12 MG Road, Bengaluru"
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

    private void deposit(TestCustomer customer, Long accountId, String amount) throws Exception {
        mockMvc.perform(post("/api/v1/accounts/" + accountId + "/deposits")
                .header("Authorization", "Bearer " + customer.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"amount": %s}
                    """.formatted(amount)))
            .andExpect(status().isCreated());
    }

    private String accountNumberFor(Long accountId) {
        return accountRepository.findById(accountId).orElseThrow().accountNumber();
    }

    // -------------------------------------------------------------------------
    // 1. Successful transfer
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("T1. Successful transfer: balances updated, 2 ledger entries, balanced")
    void successfulTransfer() throws Exception {
        TestCustomer src = registerCustomer();
        TestCustomer dst = registerCustomer();
        Long srcId = openAccount(src, "SAVINGS");
        Long dstId = openAccount(dst, "SAVINGS");
        deposit(src, srcId, "5000.00");

        String dstNumber = accountNumberFor(dstId);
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
                        "description": "Rent payment"
                    }
                    """.formatted(srcId, dstNumber)))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.transactionId").isNumber())
            .andExpect(jsonPath("$.reference").value(org.hamcrest.Matchers.startsWith("TXN-")))
            .andExpect(jsonPath("$.type").value("TRANSFER"))
            .andExpect(jsonPath("$.amount").value(1500.00))
            .andExpect(jsonPath("$.fromAccountId").value(srcId))
            .andExpect(jsonPath("$.balanceAfter").value(3500.00))
            .andReturn();

        Long txnId = objectMapper.readTree(result.getResponse().getContentAsString()).get("transactionId").asLong();

        // toMaskedAccount must be "****" + last 4 of destination
        String masked = objectMapper.readTree(result.getResponse().getContentAsString()).get("toMaskedAccount").asText();
        assertThat(masked).startsWith("****");
        assertThat(masked.substring(4)).isEqualTo(dstNumber.substring(dstNumber.length() - 4));

        // Verify DB balances
        AccountRecord srcAcc = accountRepository.findById(srcId).orElseThrow();
        AccountRecord dstAcc = accountRepository.findById(dstId).orElseThrow();
        assertThat(srcAcc.balance()).isEqualByComparingTo(new BigDecimal("3500.00"));
        assertThat(dstAcc.balance()).isEqualByComparingTo(new BigDecimal("1500.00"));

        // Double-entry invariant: exactly 2 entries, balanced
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
        TestCustomer src = registerCustomer();
        TestCustomer dst = registerCustomer();
        Long srcId = openAccount(src, "SAVINGS");
        Long dstId = openAccount(dst, "SAVINGS");
        deposit(src, srcId, "100.00");
        String dstNumber = accountNumberFor(dstId);
        String failKey = UUID.randomUUID().toString();

        int ledgerBefore = jdbcTemplate.queryForObject("SELECT count(*) FROM ledger_entries WHERE account_id=?",
            Integer.class, srcId);

        mockMvc.perform(post("/api/v1/transfers")
                .header("Authorization", "Bearer " + src.token())
                .header("Idempotency-Key", failKey)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"fromAccountId":%d,"toAccountNumber":"%s","amount":500.00}
                    """.formatted(srcId, dstNumber)))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.code").value("INSUFFICIENT_FUNDS"));

        // Balance unchanged
        assertThat(accountRepository.findById(srcId).orElseThrow().balance())
            .isEqualByComparingTo(new BigDecimal("100.00"));

        // Ledger unchanged
        int ledgerAfter = jdbcTemplate.queryForObject("SELECT count(*) FROM ledger_entries WHERE account_id=?",
            Integer.class, srcId);
        assertThat(ledgerAfter).isEqualTo(ledgerBefore);

        // Idempotency record rolled back
        int idempCount = jdbcTemplate.queryForObject(
            "SELECT count(*) FROM idempotency_records WHERE idempotency_key=?", Integer.class, failKey);
        assertThat(idempCount).isEqualTo(0);
    }

    @Test
    @DisplayName("T3. Transfer to self returns 422 INVALID_ACCOUNT")
    void transferToSelf() throws Exception {
        TestCustomer src = registerCustomer();
        Long srcId = openAccount(src, "SAVINGS");
        deposit(src, srcId, "1000.00");
        String srcNumber = accountNumberFor(srcId);

        mockMvc.perform(post("/api/v1/transfers")
                .header("Authorization", "Bearer " + src.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"fromAccountId":%d,"toAccountNumber":"%s","amount":100.00}
                    """.formatted(srcId, srcNumber)))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.code").value("INVALID_ACCOUNT"));
    }

    @Test
    @DisplayName("T4. Invalid account number format returns 422 INVALID_ACCOUNT")
    void invalidAccountNumberFormat() throws Exception {
        TestCustomer src = registerCustomer();
        Long srcId = openAccount(src, "SAVINGS");
        deposit(src, srcId, "1000.00");

        // Too short
        mockMvc.perform(post("/api/v1/transfers")
                .header("Authorization", "Bearer " + src.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"fromAccountId":%d,"toAccountNumber":"12345","amount":100.00}
                    """.formatted(srcId)))
            .andExpect(status().isBadRequest());

        // Non-numeric (letters)
        mockMvc.perform(post("/api/v1/transfers")
                .header("Authorization", "Bearer " + src.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"fromAccountId":%d,"toAccountNumber":"ABCD12345678","amount":100.00}
                    """.formatted(srcId)))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.code").value("INVALID_ACCOUNT"));
    }

    @Test
    @DisplayName("T5. Bad Luhn check digit returns 422 INVALID_ACCOUNT")
    void badLuhnCheckDigit() throws Exception {
        TestCustomer src = registerCustomer();
        Long srcId = openAccount(src, "SAVINGS");
        deposit(src, srcId, "1000.00");

        // Find a 12-digit number that is all-numeric but fails Luhn
        // 000000000000 → check digit 0 is valid Luhn; use 000000000001 which has last digit 1
        // but let's compute: take a known invalid number
        String invalidLuhn = "000000000001"; // likely not valid Luhn unless by chance
        // validate ourselves to pick a definitely bad one
        // We'll just use "123456789012" and check
        String badNumber = "123456789012"; // digits 12, need to verify not valid luhn
        // Actually let's just use a known-wrong-checkdigit by computing right digit and using wrong
        // We know LuhnUtils.generateAccountNumber is used. Let's use a number with wrong check digit.
        // 100000000000: Luhn check on 10000000000 (11 digits) gives some check digit; we'll flip the last digit
        // For safety we use a number that is definitely wrong - all zeros except last digit is wrong
        // 000000000003 - almost certainly wrong
        // Let's just trust that at least one of these is wrong:
        for (String candidate : List.of("000000000003", "111111111115", "987654321099")) {
            if (!LuhnUtils.validateLuhn(candidate)) {
                mockMvc.perform(post("/api/v1/transfers")
                        .header("Authorization", "Bearer " + src.token())
                        .header("Idempotency-Key", UUID.randomUUID().toString())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                            {"fromAccountId":%d,"toAccountNumber":"%s","amount":100.00}
                            """.formatted(srcId, candidate)))
                    .andExpect(status().isUnprocessableEntity())
                    .andExpect(jsonPath("$.code").value("INVALID_ACCOUNT"));
                return;
            }
        }
        // Fallback: generate a valid number and corrupt the last digit
        Long seq = jdbcTemplate.queryForObject("SELECT nextval('account_number_seq')", Long.class);
        String valid = LuhnUtils.generateAccountNumber(seq);
        char badDigit = (char) ('0' + ((valid.charAt(11) - '0' + 1) % 10));
        String corrupted = valid.substring(0, 11) + badDigit;
        mockMvc.perform(post("/api/v1/transfers")
                .header("Authorization", "Bearer " + src.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"fromAccountId":%d,"toAccountNumber":"%s","amount":100.00}
                    """.formatted(srcId, corrupted)))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.code").value("INVALID_ACCOUNT"));
    }

    @Test
    @DisplayName("T6. Nonexistent account (valid format+Luhn, not in DB) returns 422 INVALID_ACCOUNT")
    void nonexistentDestinationAccount() throws Exception {
        TestCustomer src = registerCustomer();
        Long srcId = openAccount(src, "SAVINGS");
        deposit(src, srcId, "1000.00");

        // Generate a valid account number from a very high sequence that won't exist in DB
        String validButMissing = LuhnUtils.generateAccountNumber(999999999L);

        mockMvc.perform(post("/api/v1/transfers")
                .header("Authorization", "Bearer " + src.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"fromAccountId":%d,"toAccountNumber":"%s","amount":100.00}
                    """.formatted(srcId, validButMissing)))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.code").value("INVALID_ACCOUNT"));
    }

    @Test
    @DisplayName("T7. Frozen destination returns 422 ACCOUNT_INACTIVE")
    void frozenDestination() throws Exception {
        TestCustomer src = registerCustomer();
        TestCustomer dst = registerCustomer();
        Long srcId = openAccount(src, "SAVINGS");
        Long dstId = openAccount(dst, "SAVINGS");
        deposit(src, srcId, "1000.00");
        jdbcTemplate.update("UPDATE accounts SET status='FROZEN' WHERE id=?", dstId);
        String dstNumber = accountNumberFor(dstId);

        mockMvc.perform(post("/api/v1/transfers")
                .header("Authorization", "Bearer " + src.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"fromAccountId":%d,"toAccountNumber":"%s","amount":100.00}
                    """.formatted(srcId, dstNumber)))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.code").value("ACCOUNT_INACTIVE"));
    }

    @Test
    @DisplayName("T8. Frozen source returns 422 ACCOUNT_INACTIVE")
    void frozenSource() throws Exception {
        TestCustomer src = registerCustomer();
        TestCustomer dst = registerCustomer();
        Long srcId = openAccount(src, "SAVINGS");
        Long dstId = openAccount(dst, "SAVINGS");
        deposit(src, srcId, "1000.00");
        jdbcTemplate.update("UPDATE accounts SET status='FROZEN' WHERE id=?", srcId);
        String dstNumber = accountNumberFor(dstId);

        mockMvc.perform(post("/api/v1/transfers")
                .header("Authorization", "Bearer " + src.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"fromAccountId":%d,"toAccountNumber":"%s","amount":100.00}
                    """.formatted(srcId, dstNumber)))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.code").value("ACCOUNT_INACTIVE"));
    }

    @Test
    @DisplayName("T9. Closed source returns 422 ACCOUNT_INACTIVE")
    void closedSource() throws Exception {
        TestCustomer src = registerCustomer();
        TestCustomer dst = registerCustomer();
        Long srcId = openAccount(src, "SAVINGS");
        Long dstId = openAccount(dst, "SAVINGS");
        deposit(src, srcId, "1000.00");
        jdbcTemplate.update("UPDATE accounts SET status='CLOSED', closed_at=now() WHERE id=?", srcId);
        String dstNumber = accountNumberFor(dstId);

        mockMvc.perform(post("/api/v1/transfers")
                .header("Authorization", "Bearer " + src.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"fromAccountId":%d,"toAccountNumber":"%s","amount":100.00}
                    """.formatted(srcId, dstNumber)))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.code").value("ACCOUNT_INACTIVE"));
    }

    @Test
    @DisplayName("T10. System account as destination returns 422 INVALID_ACCOUNT")
    void systemAccountAsDestination() throws Exception {
        TestCustomer src = registerCustomer();
        Long srcId = openAccount(src, "SAVINGS");
        deposit(src, srcId, "1000.00");

        String sysNumber = jdbcTemplate.queryForObject(
            "SELECT account_number FROM accounts WHERE kind='SYSTEM' LIMIT 1", String.class);

        mockMvc.perform(post("/api/v1/transfers")
                .header("Authorization", "Bearer " + src.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"fromAccountId":%d,"toAccountNumber":"%s","amount":100.00}
                    """.formatted(srcId, sysNumber)))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.code").value("INVALID_ACCOUNT"));
    }

    @Test
    @DisplayName("T11. Another customer's source account returns 404")
    void anotherCustomerSourceReturns404() throws Exception {
        TestCustomer custA = registerCustomer();
        TestCustomer custB = registerCustomer();
        Long bSrcId = openAccount(custB, "SAVINGS");
        deposit(custB, bSrcId, "1000.00");
        Long aDstId = openAccount(custA, "SAVINGS");
        String aDstNumber = accountNumberFor(aDstId);

        mockMvc.perform(post("/api/v1/transfers")
                .header("Authorization", "Bearer " + custA.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"fromAccountId":%d,"toAccountNumber":"%s","amount":100.00}
                    """.formatted(bSrcId, aDstNumber)))
            .andExpect(status().isNotFound());
    }

    @Test
    @DisplayName("T12. Missing Idempotency-Key returns 400")
    void missingIdempotencyKeyReturns400() throws Exception {
        TestCustomer src = registerCustomer();
        TestCustomer dst = registerCustomer();
        Long srcId = openAccount(src, "SAVINGS");
        deposit(src, srcId, "1000.00");
        String dstNumber = accountNumberFor(openAccount(dst, "SAVINGS"));

        mockMvc.perform(post("/api/v1/transfers")
                .header("Authorization", "Bearer " + src.token())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"fromAccountId":%d,"toAccountNumber":"%s","amount":100.00}
                    """.formatted(srcId, dstNumber)))
            .andExpect(status().isBadRequest());
    }

    @Test
    @DisplayName("T13. Duplicate key replay returns 200 + Idempotent-Replay: true, no second transaction")
    void duplicateKeyReturnsReplay() throws Exception {
        TestCustomer src = registerCustomer();
        TestCustomer dst = registerCustomer();
        Long srcId = openAccount(src, "SAVINGS");
        Long dstId = openAccount(dst, "SAVINGS");
        deposit(src, srcId, "5000.00");
        String dstNumber = accountNumberFor(dstId);
        String key = UUID.randomUUID().toString();

        String payload = """
            {"fromAccountId":%d,"toAccountNumber":"%s","amount":200.00,"description":"Test"}
            """.formatted(srcId, dstNumber);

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
        TestCustomer src = registerCustomer();
        TestCustomer dst = registerCustomer();
        Long srcId = openAccount(src, "SAVINGS");
        Long dstId = openAccount(dst, "SAVINGS");
        deposit(src, srcId, "5000.00");
        String dstNumber = accountNumberFor(dstId);
        String key = UUID.randomUUID().toString();

        mockMvc.perform(post("/api/v1/transfers")
                .header("Authorization", "Bearer " + src.token())
                .header("Idempotency-Key", key)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"fromAccountId":%d,"toAccountNumber":"%s","amount":100.00}
                    """.formatted(srcId, dstNumber)))
            .andExpect(status().isCreated());

        mockMvc.perform(post("/api/v1/transfers")
                .header("Authorization", "Bearer " + src.token())
                .header("Idempotency-Key", key)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"fromAccountId":%d,"toAccountNumber":"%s","amount":200.00}
                    """.formatted(srcId, dstNumber)))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.code").value("IDEMPOTENCY_KEY_REUSED"));
    }

    @Test
    @DisplayName("T15. Daily transfer limit (100,000.00) is enforced")
    void dailyTransferLimitEnforced() throws Exception {
        TestCustomer src = registerCustomer();
        TestCustomer dst = registerCustomer();
        Long srcId = openAccount(src, "SAVINGS");
        Long dstId = openAccount(dst, "SAVINGS");
        deposit(src, srcId, "150000.00");
        String dstNumber = accountNumberFor(dstId);

        // Transfer 70,000 -> OK
        mockMvc.perform(post("/api/v1/transfers")
                .header("Authorization", "Bearer " + src.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"fromAccountId":%d,"toAccountNumber":"%s","amount":70000.00}
                    """.formatted(srcId, dstNumber)))
            .andExpect(status().isCreated());

        // Transfer 40,000 more (total 110,000) -> 422
        mockMvc.perform(post("/api/v1/transfers")
                .header("Authorization", "Bearer " + src.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"fromAccountId":%d,"toAccountNumber":"%s","amount":40000.00}
                    """.formatted(srcId, dstNumber)))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.code").value("DAILY_TRANSFER_LIMIT_EXCEEDED"));
    }

    // -------------------------------------------------------------------------
    // 3. Concurrency Tests
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("T16. 50 concurrent opposing A→B and B→A transfers — no deadlock, totals conserved")
    void concurrentOpposingTransfers() throws Exception {
        TestCustomer custA = registerCustomer();
        TestCustomer custB = registerCustomer();
        Long accA = openAccount(custA, "SAVINGS");
        Long accB = openAccount(custB, "SAVINGS");
        deposit(custA, accA, "50000.00");
        deposit(custB, accB, "50000.00");
        String numA = accountNumberFor(accA);
        String numB = accountNumberFor(accB);

        int total = 50;
        ExecutorService executor = Executors.newFixedThreadPool(20);
        CountDownLatch startLatch = new CountDownLatch(1);
        CountDownLatch doneLatch = new CountDownLatch(total);
        AtomicInteger errors = new AtomicInteger(0);

        for (int i = 0; i < total; i++) {
            final boolean aToB = (i % 2 == 0);
            executor.submit(() -> {
                try {
                    startLatch.await();
                    String fromId = aToB ? String.valueOf(accA) : String.valueOf(accB);
                    String toNum = aToB ? numB : numA;
                    String token = aToB ? custA.token() : custB.token();
                    MvcResult res = mockMvc.perform(post("/api/v1/transfers")
                            .header("Authorization", "Bearer " + token)
                            .header("Idempotency-Key", UUID.randomUUID().toString())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                {"fromAccountId":%s,"toAccountNumber":"%s","amount":100.00}
                                """.formatted(fromId, toNum)))
                        .andReturn();
                    int status = res.getResponse().getStatus();
                    // Acceptable: 201 (success), 409 (lock timeout/concurrency), 422 (business rule)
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

        // No unexpected errors
        assertThat(errors.get()).isZero();

        // Total balance across both accounts must equal initial total (100,000.00)
        BigDecimal balA = accountRepository.findById(accA).orElseThrow().balance();
        BigDecimal balB = accountRepository.findById(accB).orElseThrow().balance();
        assertThat(balA.add(balB)).isEqualByComparingTo(new BigDecimal("100000.00"));

        // Neither balance is negative
        assertThat(balA).isGreaterThanOrEqualTo(BigDecimal.ZERO);
        assertThat(balB).isGreaterThanOrEqualTo(BigDecimal.ZERO);
    }

    @Test
    @DisplayName("T17. Concurrent transfers from one source fund only as many as funds allow; balance never negative")
    void concurrentTransfersFromOneSourceNeverNegative() throws Exception {
        TestCustomer src = registerCustomer();
        TestCustomer dst = registerCustomer();
        Long srcId = openAccount(src, "SAVINGS");
        Long dstId = openAccount(dst, "SAVINGS");
        deposit(src, srcId, "500.00"); // 5 transfers of 100 allowed
        String dstNumber = accountNumberFor(dstId);

        int totalRequests = 20;
        ExecutorService executor = Executors.newFixedThreadPool(10);
        CountDownLatch startLatch = new CountDownLatch(1);
        CountDownLatch doneLatch = new CountDownLatch(totalRequests);
        AtomicInteger successes = new AtomicInteger(0);

        for (int i = 0; i < totalRequests; i++) {
            executor.submit(() -> {
                try {
                    startLatch.await();
                    MvcResult res = mockMvc.perform(post("/api/v1/transfers")
                            .header("Authorization", "Bearer " + src.token())
                            .header("Idempotency-Key", UUID.randomUUID().toString())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                {"fromAccountId":%d,"toAccountNumber":"%s","amount":100.00}
                                """.formatted(srcId, dstNumber)))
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

        // Exactly 5 succeed
        assertThat(successes.get()).isEqualTo(5);

        // Source balance = 0, never negative
        BigDecimal srcBalance = accountRepository.findById(srcId).orElseThrow().balance();
        assertThat(srcBalance).isEqualByComparingTo(BigDecimal.ZERO);

        // Dst received exactly 500
        BigDecimal dstBalance = accountRepository.findById(dstId).orElseThrow().balance();
        assertThat(dstBalance).isEqualByComparingTo(new BigDecimal("500.00"));
    }

    @Test
    @DisplayName("T18. Concurrent same-key duplicates create exactly one transaction")
    void concurrentSameKeyDuplicatesCreateOneTransaction() throws Exception {
        TestCustomer src = registerCustomer();
        TestCustomer dst = registerCustomer();
        Long srcId = openAccount(src, "SAVINGS");
        Long dstId = openAccount(dst, "SAVINGS");
        deposit(src, srcId, "5000.00");
        String dstNumber = accountNumberFor(dstId);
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
                                {"fromAccountId":%d,"toAccountNumber":"%s","amount":250.00}
                                """.formatted(srcId, dstNumber)))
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

        // Exactly one 201
        long created = statusCodes.stream().filter(c -> c == 201).count();
        assertThat(created).isEqualTo(1);

        // One completed idempotency record
        int idempCount = jdbcTemplate.queryForObject(
            "SELECT count(*) FROM idempotency_records WHERE idempotency_key=? AND status='COMPLETED'",
            Integer.class, sharedKey);
        assertThat(idempCount).isEqualTo(1);

        // Exactly 250 debited from src
        assertThat(accountRepository.findById(srcId).orElseThrow().balance())
            .isEqualByComparingTo(new BigDecimal("4750.00"));
    }
}

