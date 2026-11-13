package com.corebank;

import com.corebank.common.security.JwtTokenProvider;
import com.corebank.common.security.RateLimitFilter;
import com.corebank.identity.UserRepository;
import com.corebank.interest.InterestRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.YearMonth;
import java.time.ZoneId;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.greaterThanOrEqualTo;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class InterestIT {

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
    private InterestRepository interestRepository;

    @Value("${spring.datasource.url}")
    private String dbUrl;

    @Value("${spring.flyway.user}")
    private String ownerUser;

    @Value("${spring.flyway.password}")
    private String ownerPassword;

    private JdbcTemplate ownerJdbc;

    private final ZoneId zone = ZoneId.of("Asia/Kolkata");

    @BeforeEach
    void setUp() {
        rateLimitFilter.clear();
        DriverManagerDataSource ds = new DriverManagerDataSource(dbUrl, ownerUser, ownerPassword);
        ownerJdbc = new JdbcTemplate(ds);
    }

    private String getAdminToken() {
        var adminUser = userRepository.findByEmail("admin@corebank.local")
            .orElseThrow(() -> new IllegalStateException("Admin bootstrap user not found"));
        return jwtTokenProvider.generateAccessToken(adminUser.id(), adminUser.email(), adminUser.roles());
    }

    private record TestCustomer(Long userId, Long customerId, String token) {}

    private TestCustomer registerCustomer() throws Exception {
        String email = "interest." + UUID.randomUUID().toString().substring(0, 8) + "@example.com";
        String phone = "9" + String.format("%09d", Math.abs(UUID.randomUUID().getLeastSignificantBits()) % 1_000_000_000L);
        String json = """
            {
                "email": "%s",
                "password": "StrongPassword123!",
                "fullName": "Interest Test Customer",
                "phone": "%s",
                "dateOfBirth": "1990-01-01",
                "address": "123 Banking Street, Mumbai"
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

    private void performDeposit(TestCustomer customer, Long accountId, BigDecimal amount, String description) throws Exception {
        mockMvc.perform(post("/api/v1/accounts/" + accountId + "/deposits")
                .header("Authorization", "Bearer " + customer.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {
                        "amount": %s,
                        "description": "%s"
                    }
                    """.formatted(amount.toPlainString(), description)))
            .andExpect(status().isCreated());
    }

    private void updatePostedAtAsOwner(Long entryId, OffsetDateTime postedAt) {
        ownerJdbc.execute("ALTER TABLE ledger_entries DISABLE TRIGGER trg_ledger_entries_no_update_delete");
        try {
            ownerJdbc.update("UPDATE ledger_entries SET posted_at = ? WHERE entry_id = ?", postedAt, entryId);
        } finally {
            ownerJdbc.execute("ALTER TABLE ledger_entries ENABLE TRIGGER trg_ledger_entries_no_update_delete");
        }
    }

    private void backdateAccountAndEntries(Long accountId, OffsetDateTime accountCreatedAt, OffsetDateTime entryPostedAt) {
        jdbcTemplate.update("UPDATE accounts SET created_at = ? WHERE id = ?", accountCreatedAt, accountId);
        List<Long> entryIds = jdbcTemplate.queryForList(
            "SELECT entry_id FROM ledger_entries WHERE account_id = ? ORDER BY entry_id ASC",
            Long.class, accountId
        );
        for (Long eid : entryIds) {
            updatePostedAtAsOwner(eid, entryPostedAt);
        }
    }

    @Test
    @DisplayName("Admin endpoint validation: current month -> 422")
    void currentMonthReturns422() throws Exception {
        String adminToken = getAdminToken();
        YearMonth current = YearMonth.now(zone);

        mockMvc.perform(post("/api/v1/admin/interest/run")
                .header("Authorization", "Bearer " + adminToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"month":"%s"}
                    """.formatted(current)))
            .andExpect(status().isUnprocessableEntity());
    }

    @Test
    @DisplayName("Security: customer calling admin interest endpoints -> 403")
    void customerForbiddenFromAdminEndpoints() throws Exception {
        TestCustomer customer = registerCustomer();

        // POST /api/v1/admin/interest/run
        mockMvc.perform(post("/api/v1/admin/interest/run")
                .header("Authorization", "Bearer " + customer.token())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"month":"2024-01"}
                    """))
            .andExpect(status().isForbidden());

        // GET /api/v1/admin/interest/config
        mockMvc.perform(get("/api/v1/admin/interest/config")
                .header("Authorization", "Bearer " + customer.token()))
            .andExpect(status().isForbidden());

        // POST /api/v1/admin/interest/config
        mockMvc.perform(post("/api/v1/admin/interest/config")
                .header("Authorization", "Bearer " + customer.token())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"annualRate": 4.5, "effectiveFrom": "2099-01-01"}
                    """))
            .andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("Config: GET and POST interest configuration works and validates future date")
    void configEndpointsWork() throws Exception {
        String adminToken = getAdminToken();

        // 1. GET configs -> contains at least default 3.5000%
        mockMvc.perform(get("/api/v1/admin/interest/config")
                .header("Authorization", "Bearer " + adminToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()", greaterThanOrEqualTo(1)));

        // 2. POST past date -> 422
        mockMvc.perform(post("/api/v1/admin/interest/config")
                .header("Authorization", "Bearer " + adminToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"annualRate": 5.0, "effectiveFrom": "2019-01-01"}
                    """))
            .andExpect(status().isUnprocessableEntity());

        // 3. POST future date -> 201 Created
        LocalDate futureDate = LocalDate.now(zone).plusDays(1000 + (long) (Math.random() * 50000));
        ownerJdbc.update("DELETE FROM interest_configurations WHERE effective_from = ?", futureDate);
        mockMvc.perform(post("/api/v1/admin/interest/config")
                .header("Authorization", "Bearer " + adminToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"annualRate": 4.2500, "effectiveFrom": "%s"}
                    """.formatted(futureDate)))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.annualRate").value(4.2500))
            .andExpect(jsonPath("$.effectiveFrom").value(futureDate.toString()));
    }

    @Test
    @DisplayName("Eligibility: frozen, closed, current-account and zero balance accounts are skipped")
    void ineligibleAccountsSkipped() throws Exception {
        String adminToken = getAdminToken();
        TestCustomer customer = registerCustomer();

        // 1. Frozen account with balance
        Long frozenAcc = openAccount(customer, "SAVINGS");
        performDeposit(customer, frozenAcc, new BigDecimal("10000.00"), "Deposit");
        jdbcTemplate.update("UPDATE accounts SET status = 'FROZEN', created_at = '2024-01-01 00:00:00+05:30' WHERE id = ?", frozenAcc);

        // 2. Closed account
        Long closedAcc = openAccount(customer, "SAVINGS");
        jdbcTemplate.update("UPDATE accounts SET status = 'CLOSED', closed_at = now(), created_at = '2024-01-01 00:00:00+05:30' WHERE id = ?", closedAcc);

        // 3. Current account
        Long currentAcc = openAccount(customer, "CURRENT");
        performDeposit(customer, currentAcc, new BigDecimal("10000.00"), "Deposit");
        jdbcTemplate.update("UPDATE accounts SET created_at = '2024-01-01 00:00:00+05:30' WHERE id = ?", currentAcc);

        // 4. Zero balance savings account
        Long zeroAcc = openAccount(customer, "SAVINGS");
        jdbcTemplate.update("UPDATE accounts SET created_at = '2024-01-01 00:00:00+05:30' WHERE id = ?", zeroAcc);

        // Backdate ledger entries for frozen and current accounts
        List<Long> frozenEntries = jdbcTemplate.queryForList("SELECT entry_id FROM ledger_entries WHERE account_id = ?", Long.class, frozenAcc);
        for (Long eid : frozenEntries) {
            updatePostedAtAsOwner(eid, LocalDate.of(2024, 1, 1).atTime(10, 0).atZone(zone).toOffsetDateTime());
        }
        List<Long> currentEntries = jdbcTemplate.queryForList("SELECT entry_id FROM ledger_entries WHERE account_id = ?", Long.class, currentAcc);
        for (Long eid : currentEntries) {
            updatePostedAtAsOwner(eid, LocalDate.of(2024, 1, 1).atTime(10, 0).atZone(zone).toOffsetDateTime());
        }

        // Run interest job for 2024-01
        mockMvc.perform(post("/api/v1/admin/interest/run")
                .header("Authorization", "Bearer " + adminToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"month":"2024-01"}
                    """))
            .andExpect(status().isOk());

        // Verify accruals are all SKIPPED
        var frozenAccrual = interestRepository.findAccrual(frozenAcc, LocalDate.of(2024, 1, 1)).orElseThrow();
        assertThat(frozenAccrual.status()).isEqualTo("SKIPPED");
        assertThat(frozenAccrual.failureReason()).isEqualTo("ACCOUNT_FROZEN");

        var closedAccrual = interestRepository.findAccrual(closedAcc, LocalDate.of(2024, 1, 1)).orElseThrow();
        assertThat(closedAccrual.status()).isEqualTo("SKIPPED");
        assertThat(closedAccrual.failureReason()).isEqualTo("ACCOUNT_CLOSED");

        var currentAccrual = interestRepository.findAccrual(currentAcc, LocalDate.of(2024, 1, 1)).orElseThrow();
        assertThat(currentAccrual.status()).isEqualTo("SKIPPED");
        assertThat(currentAccrual.failureReason()).isEqualTo("NOT_SAVINGS_ACCOUNT");

        var zeroAccrual = interestRepository.findAccrual(zeroAcc, LocalDate.of(2024, 1, 1)).orElseThrow();
        assertThat(zeroAccrual.status()).isEqualTo("SKIPPED");
        assertThat(zeroAccrual.failureReason()).isEqualTo("ZERO_BALANCE");

        // Verify no interest transactions posted for these accounts
        Integer txnCount = jdbcTemplate.queryForObject(
            "SELECT COUNT(*) FROM transactions WHERE reference LIKE 'INT-%-202401' AND reference IN (?, ?, ?, ?)",
            Integer.class,
            "INT-" + frozenAcc + "-202401",
            "INT-" + closedAcc + "-202401",
            "INT-" + currentAcc + "-202401",
            "INT-" + zeroAcc + "-202401"
        );
        assertThat(txnCount).isEqualTo(0);
    }

    @Test
    @DisplayName("Rate change picks the right rate: effective_from <= period_start")
    void rateChangePicksRightRate() throws Exception {
        String adminToken = getAdminToken();
        TestCustomer customer = registerCustomer();

        Long accId = openAccount(customer, "SAVINGS");
        performDeposit(customer, accId, new BigDecimal("10000.00"), "Deposit");
        backdateAccountAndEntries(
            accId,
            LocalDate.of(2024, 3, 1).atStartOfDay(zone).toOffsetDateTime(),
            LocalDate.of(2024, 3, 1).atTime(10, 0).atZone(zone).toOffsetDateTime()
        );

        // Insert rate 5.5000% effective 2024-04-01
        ownerJdbc.update(
            "INSERT INTO interest_configurations (annual_rate, effective_from) " +
            "VALUES (5.5000, '2024-04-01') ON CONFLICT (effective_from) DO UPDATE SET annual_rate = 5.5000"
        );

        // Run for 2024-03 -> should pick 3.5000% (effective 2020-01-01)
        mockMvc.perform(post("/api/v1/admin/interest/run")
                .header("Authorization", "Bearer " + adminToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"month":"2024-03"}
                    """))
            .andExpect(status().isOk());

        var marchAccrual = interestRepository.findAccrual(accId, LocalDate.of(2024, 3, 1)).orElseThrow();
        assertThat(marchAccrual.annualRate()).isEqualByComparingTo("3.5000");

        // Run for 2024-04 -> should pick 5.5000% (effective 2024-04-01)
        mockMvc.perform(post("/api/v1/admin/interest/run")
                .header("Authorization", "Bearer " + adminToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"month":"2024-04"}
                    """))
            .andExpect(status().isOk());

        var aprilAccrual = interestRepository.findAccrual(accId, LocalDate.of(2024, 4, 1)).orElseThrow();
        assertThat(aprilAccrual.annualRate()).isEqualByComparingTo("5.5000");
    }

    @Test
    @DisplayName("Duplicate run credits exactly once: assert one transaction, one accrual, balance up once")
    void duplicateRunCreditsExactlyOnce() throws Exception {
        String adminToken = getAdminToken();
        TestCustomer customer = registerCustomer();

        Long accId = openAccount(customer, "SAVINGS");
        performDeposit(customer, accId, new BigDecimal("20000.00"), "Deposit");
        backdateAccountAndEntries(
            accId,
            LocalDate.of(2024, 5, 1).atStartOfDay(zone).toOffsetDateTime(),
            LocalDate.of(2024, 5, 1).atTime(10, 0).atZone(zone).toOffsetDateTime()
        );

        BigDecimal balBefore = jdbcTemplate.queryForObject(
            "SELECT balance FROM accounts WHERE id = ?", BigDecimal.class, accId
        );

        // First run
        mockMvc.perform(post("/api/v1/admin/interest/run")
                .header("Authorization", "Bearer " + adminToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"month":"2024-05"}
                    """))
            .andExpect(status().isOk());

        BigDecimal balAfterFirst = jdbcTemplate.queryForObject(
            "SELECT balance FROM accounts WHERE id = ?", BigDecimal.class, accId
        );
        assertThat(balAfterFirst).isGreaterThan(balBefore);

        // Second run
        mockMvc.perform(post("/api/v1/admin/interest/run")
                .header("Authorization", "Bearer " + adminToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"month":"2024-05"}
                    """))
            .andExpect(status().isOk());

        BigDecimal balAfterSecond = jdbcTemplate.queryForObject(
            "SELECT balance FROM accounts WHERE id = ?", BigDecimal.class, accId
        );
        // Balance must not change on duplicate run
        assertThat(balAfterSecond).isEqualByComparingTo(balAfterFirst);

        // Exactly one accrual row
        Integer accrualCount = jdbcTemplate.queryForObject(
            "SELECT COUNT(*) FROM interest_accruals WHERE account_id = ? AND period_start = '2024-05-01'",
            Integer.class, accId
        );
        assertThat(accrualCount).isEqualTo(1);

        // Exactly one transaction row
        Integer txnCount = jdbcTemplate.queryForObject(
            "SELECT COUNT(*) FROM transactions WHERE reference = ?",
            Integer.class, "INT-" + accId + "-202405"
        );
        assertThat(txnCount).isEqualTo(1);
    }

    @Test
    @DisplayName("Failure isolation and retry: one account fails, others succeed, retry fixes FAILED")
    void failureIsolationAndRetry() throws Exception {
        String adminToken = getAdminToken();
        TestCustomer customer = registerCustomer();

        // Account A (will fail)
        Long accA = openAccount(customer, "SAVINGS");
        performDeposit(customer, accA, new BigDecimal("10000.00"), "Deposit A");
        backdateAccountAndEntries(
            accA,
            LocalDate.of(2024, 7, 1).atStartOfDay(zone).toOffsetDateTime(),
            LocalDate.of(2024, 7, 1).atTime(10, 0).atZone(zone).toOffsetDateTime()
        );

        // Account B (will succeed)
        Long accB = openAccount(customer, "SAVINGS");
        performDeposit(customer, accB, new BigDecimal("10000.00"), "Deposit B");
        backdateAccountAndEntries(
            accB,
            LocalDate.of(2024, 7, 1).atStartOfDay(zone).toOffsetDateTime(),
            LocalDate.of(2024, 7, 1).atTime(10, 0).atZone(zone).toOffsetDateTime()
        );

        // Install a trigger that simulates a failure specifically on accA
        ownerJdbc.execute(
            "CREATE OR REPLACE FUNCTION sim_fail_trg() RETURNS trigger AS $$ " +
            "BEGIN " +
            "  IF NEW.account_id = " + accA + " AND NEW.direction = 'CREDIT' THEN " +
            "    RAISE EXCEPTION 'SIMULATED_TEST_FAILURE'; " +
            "  END IF; " +
            "  RETURN NEW; " +
            "END; $$ LANGUAGE plpgsql;"
        );
        ownerJdbc.execute(
            "CREATE TRIGGER trg_test_sim_fail BEFORE INSERT ON ledger_entries " +
            "FOR EACH ROW EXECUTE FUNCTION sim_fail_trg();"
        );

        try {
            // First run: accA fails, accB succeeds
            MvcResult res1 = mockMvc.perform(post("/api/v1/admin/interest/run")
                    .header("Authorization", "Bearer " + adminToken)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("""
                        {"month":"2024-07"}
                        """))
                .andExpect(status().isOk())
                .andReturn();

            JsonNode node1 = objectMapper.readTree(res1.getResponse().getContentAsString());
            assertThat(node1.get("failed").asInt()).isGreaterThanOrEqualTo(1);
            assertThat(node1.get("credited").asInt()).isGreaterThanOrEqualTo(1);

            // Accrual for accA should be FAILED with failure reason
            var accrualA = interestRepository.findAccrual(accA, LocalDate.of(2024, 7, 1)).orElseThrow();
            assertThat(accrualA.status()).isEqualTo("FAILED");
            assertThat(accrualA.failureReason()).contains("SIMULATED_TEST_FAILURE");

            // Accrual for accB should be CREDITED
            var accrualB = interestRepository.findAccrual(accB, LocalDate.of(2024, 7, 1)).orElseThrow();
            assertThat(accrualB.status()).isEqualTo("CREDITED");

        } finally {
            // Drop the failure trigger
            ownerJdbc.execute("DROP TRIGGER IF EXISTS trg_test_sim_fail ON ledger_entries;");
            ownerJdbc.execute("DROP FUNCTION IF EXISTS sim_fail_trg();");
        }

        // Second run: retry fixes accA, while accB remains CREDITED
        mockMvc.perform(post("/api/v1/admin/interest/run")
                .header("Authorization", "Bearer " + adminToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"month":"2024-07"}
                    """))
            .andExpect(status().isOk());

        var accrualARetried = interestRepository.findAccrual(accA, LocalDate.of(2024, 7, 1)).orElseThrow();
        assertThat(accrualARetried.status()).isEqualTo("CREDITED");
        assertThat(accrualARetried.transactionId()).isNotNull();

        var accrualBRetried = interestRepository.findAccrual(accB, LocalDate.of(2024, 7, 1)).orElseThrow();
        assertThat(accrualBRetried.status()).isEqualTo("CREDITED");
    }

    @Test
    @DisplayName("Concurrency: concurrent interest run and deposit on the same account stays consistent")
    void concurrentRunAndDepositStaysConsistent() throws Exception {
        String adminToken = getAdminToken();
        TestCustomer customer = registerCustomer();

        Long accId = openAccount(customer, "SAVINGS");
        performDeposit(customer, accId, new BigDecimal("10000.00"), "Initial deposit");
        backdateAccountAndEntries(
            accId,
            LocalDate.of(2024, 8, 1).atStartOfDay(zone).toOffsetDateTime(),
            LocalDate.of(2024, 8, 1).atTime(10, 0).atZone(zone).toOffsetDateTime()
        );

        BigDecimal balBefore = jdbcTemplate.queryForObject(
            "SELECT balance FROM accounts WHERE id = ?", BigDecimal.class, accId
        );

        CompletableFuture<Void> depositFuture = CompletableFuture.runAsync(() -> {
            try {
                performDeposit(customer, accId, new BigDecimal("5000.00"), "Concurrent deposit");
            } catch (Exception e) {
                throw new RuntimeException(e);
            }
        });

        CompletableFuture<Void> interestFuture = CompletableFuture.runAsync(() -> {
            try {
                mockMvc.perform(post("/api/v1/admin/interest/run")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                            {"month":"2024-08"}
                            """))
                    .andExpect(status().isOk());
            } catch (Exception e) {
                throw new RuntimeException(e);
            }
        });

        CompletableFuture.allOf(depositFuture, interestFuture).join();

        BigDecimal balAfter = jdbcTemplate.queryForObject(
            "SELECT balance FROM accounts WHERE id = ?", BigDecimal.class, accId
        );

        var accrual = interestRepository.findAccrual(accId, LocalDate.of(2024, 8, 1)).orElseThrow();
        assertThat(accrual.status()).isEqualTo("CREDITED");
        BigDecimal interestAmount = accrual.interestAmount();

        // Final balance must equal initial (10000) + deposit (5000) + interest
        assertThat(balAfter).isEqualByComparingTo(balBefore.add(new BigDecimal("5000.00")).add(interestAmount));
    }

    @Test
    @DisplayName("Reconciliation: endpoint returns OK after interest run")
    void reconciliationOkAfterInterestRun() throws Exception {
        String adminToken = getAdminToken();
        TestCustomer customer = registerCustomer();

        Long accId = openAccount(customer, "SAVINGS");
        performDeposit(customer, accId, new BigDecimal("15000.00"), "Deposit for reconciliation");
        backdateAccountAndEntries(
            accId,
            LocalDate.of(2024, 9, 1).atStartOfDay(zone).toOffsetDateTime(),
            LocalDate.of(2024, 9, 1).atTime(10, 0).atZone(zone).toOffsetDateTime()
        );

        // Run interest job
        mockMvc.perform(post("/api/v1/admin/interest/run")
                .header("Authorization", "Bearer " + adminToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"month":"2024-09"}
                    """))
            .andExpect(status().isOk());

        // Call reconciliation endpoint
        mockMvc.perform(get("/api/v1/admin/reconciliation")
                .header("Authorization", "Bearer " + adminToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("OK"))
            .andExpect(jsonPath("$.mismatches").isEmpty());
    }
}

