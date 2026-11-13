package com.corebank;

import com.corebank.account.AccountRecord;
import com.corebank.account.AccountRepository;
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
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class StatementIT {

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

    @Value("${spring.datasource.url}")
    private String dbUrl;

    @Value("${spring.flyway.user}")
    private String ownerUser;

    @Value("${spring.flyway.password}")
    private String ownerPassword;

    private JdbcTemplate ownerJdbc;

    private final ZoneId zone = ZoneId.of("Asia/Kolkata");

    @BeforeEach
    void resetRateLimiter() {
        rateLimitFilter.clear();
        DriverManagerDataSource ds = new DriverManagerDataSource(dbUrl, ownerUser, ownerPassword);
        ownerJdbc = new JdbcTemplate(ds);
    }

    private void updatePostedAtAsOwner(Long entryId, OffsetDateTime postedAt) {
        ownerJdbc.execute("ALTER TABLE ledger_entries DISABLE TRIGGER trg_ledger_entries_no_update_delete");
        try {
            ownerJdbc.update("UPDATE ledger_entries SET posted_at = ? WHERE entry_id = ?", postedAt, entryId);
        } finally {
            ownerJdbc.execute("ALTER TABLE ledger_entries ENABLE TRIGGER trg_ledger_entries_no_update_delete");
        }
    }

    private String uniqueEmail() {
        return "stmt." + UUID.randomUUID().toString().substring(0, 8) + "@example.com";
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
                "fullName": "Statement Customer",
                "phone": "%s",
                "dateOfBirth": "1992-05-15",
                "address": "45 MG Road, Bengaluru"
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

    private void performWithdrawal(TestCustomer customer, Long accountId, BigDecimal amount, String description) throws Exception {
        mockMvc.perform(post("/api/v1/accounts/" + accountId + "/withdrawals")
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

    private void performTransfer(TestCustomer sender, Long fromAccountId, String toAccountNumber, BigDecimal amount, String description) throws Exception {
        mockMvc.perform(post("/api/v1/transfers")
                .header("Authorization", "Bearer " + sender.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {
                        "fromAccountId": %d,
                        "toAccountNumber": "%s",
                        "amount": %s,
                        "description": "%s"
                    }
                    """.formatted(fromAccountId, toAccountNumber, amount.toPlainString(), description)))
            .andExpect(status().isCreated());
    }

    // -------------------------------------------------------------------------
    // 1. History pagination, sorting, date, and type filters
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("1. Transaction history supports pagination, sorting asc/desc, and date/type filters")
    void historyPaginationSortingAndFilters() throws Exception {
        TestCustomer customer = registerCustomer();
        Long accountId = openAccount(customer, "SAVINGS");

        performDeposit(customer, accountId, new BigDecimal("1000.00"), "Initial Deposit");
        performDeposit(customer, accountId, new BigDecimal("500.00"), "Second Deposit");
        performWithdrawal(customer, accountId, new BigDecimal("200.00"), "ATM Withdrawal");

        // 1a. Default descending sort (most recent first)
        mockMvc.perform(get("/api/v1/accounts/" + accountId + "/transactions")
                .header("Authorization", "Bearer " + customer.token()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.page").value(0))
            .andExpect(jsonPath("$.size").value(20))
            .andExpect(jsonPath("$.totalElements").value(3))
            .andExpect(jsonPath("$.totalPages").value(1))
            .andExpect(jsonPath("$.content", hasSize(3)))
            .andExpect(jsonPath("$.content[0].type").value("WITHDRAWAL"))
            .andExpect(jsonPath("$.content[0].direction").value("DEBIT"))
            .andExpect(jsonPath("$.content[0].amount").value(200.00))
            .andExpect(jsonPath("$.content[0].balanceAfter").value(1300.00))
            .andExpect(jsonPath("$.content[0].counterparty").isString());

        // 1b. Ascending sort (oldest first)
        mockMvc.perform(get("/api/v1/accounts/" + accountId + "/transactions?sort=asc")
                .header("Authorization", "Bearer " + customer.token()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.content[0].type").value("DEPOSIT"))
            .andExpect(jsonPath("$.content[0].amount").value(1000.00))
            .andExpect(jsonPath("$.content[0].balanceAfter").value(1000.00));

        // 1c. Pagination (page 0, size 2)
        mockMvc.perform(get("/api/v1/accounts/" + accountId + "/transactions?page=0&size=2")
                .header("Authorization", "Bearer " + customer.token()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.page").value(0))
            .andExpect(jsonPath("$.size").value(2))
            .andExpect(jsonPath("$.totalElements").value(3))
            .andExpect(jsonPath("$.totalPages").value(2))
            .andExpect(jsonPath("$.content", hasSize(2)));

        // 1d. Type filter (DEPOSIT only)
        mockMvc.perform(get("/api/v1/accounts/" + accountId + "/transactions?type=DEPOSIT")
                .header("Authorization", "Bearer " + customer.token()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.totalElements").value(2))
            .andExpect(jsonPath("$.content", hasSize(2)))
            .andExpect(jsonPath("$.content[0].type").value("DEPOSIT"))
            .andExpect(jsonPath("$.content[1].type").value("DEPOSIT"));

        // 1e. Type filter (WITHDRAWAL only)
        mockMvc.perform(get("/api/v1/accounts/" + accountId + "/transactions?type=WITHDRAWAL")
                .header("Authorization", "Bearer " + customer.token()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.totalElements").value(1))
            .andExpect(jsonPath("$.content[0].type").value("WITHDRAWAL"));

        // 1f. Date filter: today
        LocalDate today = LocalDate.now(zone);
        mockMvc.perform(get("/api/v1/accounts/" + accountId + "/transactions?from=" + today + "&to=" + today)
                .header("Authorization", "Bearer " + customer.token()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.totalElements").value(3));

        // 1g. Date filter: future (should return empty)
        LocalDate future = today.plusDays(5);
        mockMvc.perform(get("/api/v1/accounts/" + accountId + "/transactions?from=" + future + "&to=" + future)
                .header("Authorization", "Bearer " + customer.token()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.totalElements").value(0))
            .andExpect(jsonPath("$.content", hasSize(0)));
    }

    // -------------------------------------------------------------------------
    // 2. Ownership enforcement (other customer's account -> 404)
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("2. Accessing another customer's account returns 404 Not Found")
    void ownershipEnforcementReturns404() throws Exception {
        TestCustomer customerA = registerCustomer();
        TestCustomer customerB = registerCustomer();

        Long accountA = openAccount(customerA, "SAVINGS");
        Long accountB = openAccount(customerB, "SAVINGS");

        // Customer A querying Customer B's account
        mockMvc.perform(get("/api/v1/accounts/" + accountB + "/transactions")
                .header("Authorization", "Bearer " + customerA.token()))
            .andExpect(status().isNotFound())
            .andExpect(jsonPath("$.code").value("ACCOUNT_NOT_FOUND"));

        mockMvc.perform(get("/api/v1/accounts/" + accountB + "/mini-statement")
                .header("Authorization", "Bearer " + customerA.token()))
            .andExpect(status().isNotFound())
            .andExpect(jsonPath("$.code").value("ACCOUNT_NOT_FOUND"));

        LocalDate today = LocalDate.now(zone);
        mockMvc.perform(get("/api/v1/accounts/" + accountB + "/statement?from=" + today + "&to=" + today)
                .header("Authorization", "Bearer " + customerA.token()))
            .andExpect(status().isNotFound())
            .andExpect(jsonPath("$.code").value("ACCOUNT_NOT_FOUND"));
    }

    // -------------------------------------------------------------------------
    // 3. Mini-statement size: exactly 10 entries in desc order
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("3. Mini-statement returns at most 10 most recent entries in descending order")
    void miniStatementSize() throws Exception {
        TestCustomer customer = registerCustomer();
        Long accountId = openAccount(customer, "SAVINGS");

        for (int i = 1; i <= 12; i++) {
            performDeposit(customer, accountId, new BigDecimal("100.00"), "Deposit #" + i);
        }

        mockMvc.perform(get("/api/v1/accounts/" + accountId + "/mini-statement")
                .header("Authorization", "Bearer " + customer.token()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$", hasSize(10)))
            .andExpect(jsonPath("$[0].description").value("Deposit #12"))
            .andExpect(jsonPath("$[9].description").value("Deposit #3"));
    }

    // -------------------------------------------------------------------------
    // 4. Statement opening/closing balances against hand-computed expected values
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("4. Statement opening and closing balances match hand-computed expected values")
    void statementOpeningAndClosingBalances() throws Exception {
        TestCustomer customerA = registerCustomer();
        TestCustomer customerB = registerCustomer();

        Long accountA = openAccount(customerA, "SAVINGS");
        Long accountB = openAccount(customerB, "SAVINGS");
        String accNumB = accountRepository.findById(accountB).orElseThrow().accountNumber();

        LocalDate d1 = LocalDate.of(2026, 1, 10);
        LocalDate d2 = LocalDate.of(2026, 1, 11);
        LocalDate d3 = LocalDate.of(2026, 1, 12);
        LocalDate d4 = LocalDate.of(2026, 1, 13);

        // Perform real transactions, then backdate timestamps to test date ranges
        performDeposit(customerA, accountA, new BigDecimal("1000.00"), "Day 1 Deposit");
        performWithdrawal(customerA, accountA, new BigDecimal("200.00"), "Day 2 Withdrawal");
        performDeposit(customerA, accountA, new BigDecimal("500.00"), "Day 3 Deposit");
        performTransfer(customerA, accountA, accNumB, new BigDecimal("300.00"), "Day 4 Transfer");

        var entries = jdbcTemplate.queryForList(
            "SELECT entry_id FROM ledger_entries WHERE account_id = ? ORDER BY entry_id ASC",
            Long.class, accountA
        );
        assertThat(entries).hasSize(4);

        OffsetDateTime t1 = d1.atTime(10, 0).atZone(zone).toOffsetDateTime();
        OffsetDateTime t2 = d2.atTime(11, 0).atZone(zone).toOffsetDateTime();
        OffsetDateTime t3 = d3.atTime(12, 0).atZone(zone).toOffsetDateTime();
        OffsetDateTime t4 = d4.atTime(14, 0).atZone(zone).toOffsetDateTime();

        // Update posted_at using owner connection
        updatePostedAtAsOwner(entries.get(0), t1);
        updatePostedAtAsOwner(entries.get(1), t2);
        updatePostedAtAsOwner(entries.get(2), t3);
        updatePostedAtAsOwner(entries.get(3), t4);

        // Range: d2 to d3 (Day 2 to Day 3)
        // Opening balance = balance after Day 1 = 1000.00
        // Entries in range: Day 2 (Debit 200.00, runningBalance 800.00), Day 3 (Credit 500.00, runningBalance 1300.00)
        // totalDebits = 200.00, totalCredits = 500.00, closingBalance = 1300.00
        mockMvc.perform(get("/api/v1/accounts/" + accountA + "/statement?from=" + d2 + "&to=" + d3)
                .header("Authorization", "Bearer " + customerA.token()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.from").value("2026-01-11"))
            .andExpect(jsonPath("$.to").value("2026-01-12"))
            .andExpect(jsonPath("$.openingBalance").value(1000.00))
            .andExpect(jsonPath("$.closingBalance").value(1300.00))
            .andExpect(jsonPath("$.totalDebits").value(200.00))
            .andExpect(jsonPath("$.totalCredits").value(500.00))
            .andExpect(jsonPath("$.entries", hasSize(2)))
            .andExpect(jsonPath("$.entries[0].debit").value(200.00))
            .andExpect(jsonPath("$.entries[0].credit").value(0.00))
            .andExpect(jsonPath("$.entries[0].runningBalance").value(800.00))
            .andExpect(jsonPath("$.entries[0].lineNumber").value(2))
            .andExpect(jsonPath("$.entries[1].debit").value(0.00))
            .andExpect(jsonPath("$.entries[1].credit").value(500.00))
            .andExpect(jsonPath("$.entries[1].runningBalance").value(1300.00))
            .andExpect(jsonPath("$.entries[1].lineNumber").value(3));

        // Range: d1 to d4 (All 4 entries)
        // Opening balance before d1 = 0.00
        // Closing balance = 1000.00
        mockMvc.perform(get("/api/v1/accounts/" + accountA + "/statement?from=" + d1 + "&to=" + d4)
                .header("Authorization", "Bearer " + customerA.token()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.openingBalance").value(0.00))
            .andExpect(jsonPath("$.closingBalance").value(1000.00))
            .andExpect(jsonPath("$.totalDebits").value(500.00))
            .andExpect(jsonPath("$.totalCredits").value(1500.00))
            .andExpect(jsonPath("$.entries", hasSize(4)));
    }

    // -------------------------------------------------------------------------
    // 5. Running balance on page 2 (pagination does not reset running balance)
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("5. Running balance on page 2 reflects whole history without resetting")
    void runningBalanceOnPage2NotReset() throws Exception {
        TestCustomer customer = registerCustomer();
        Long accountId = openAccount(customer, "SAVINGS");

        LocalDate d1 = LocalDate.of(2026, 2, 1);
        LocalDate d2 = LocalDate.of(2026, 2, 2);
        LocalDate d3 = LocalDate.of(2026, 2, 3);
        LocalDate d4 = LocalDate.of(2026, 2, 4);

        performDeposit(customer, accountId, new BigDecimal("1000.00"), "Deposit 1");
        performWithdrawal(customer, accountId, new BigDecimal("200.00"), "Withdrawal 2");
        performDeposit(customer, accountId, new BigDecimal("500.00"), "Deposit 3");
        performWithdrawal(customer, accountId, new BigDecimal("100.00"), "Withdrawal 4");

        var entries = jdbcTemplate.queryForList(
            "SELECT entry_id FROM ledger_entries WHERE account_id = ? ORDER BY entry_id ASC",
            Long.class, accountId
        );
        updatePostedAtAsOwner(entries.get(0), d1.atTime(10, 0).atZone(zone).toOffsetDateTime());
        updatePostedAtAsOwner(entries.get(1), d2.atTime(10, 0).atZone(zone).toOffsetDateTime());
        updatePostedAtAsOwner(entries.get(2), d3.atTime(10, 0).atZone(zone).toOffsetDateTime());
        updatePostedAtAsOwner(entries.get(3), d4.atTime(10, 0).atZone(zone).toOffsetDateTime());

        // Request page 1 with size 2 (Page 2, items 3 and 4)
        mockMvc.perform(get("/api/v1/accounts/" + accountId + "/statement?from=" + d1 + "&to=" + d4 + "&page=1&size=2")
                .header("Authorization", "Bearer " + customer.token()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.page").value(1))
            .andExpect(jsonPath("$.size").value(2))
            .andExpect(jsonPath("$.totalElements").value(4))
            .andExpect(jsonPath("$.totalPages").value(2))
            .andExpect(jsonPath("$.entries", hasSize(2)))
            // Entry 3: runningBalance should be 1000 - 200 + 500 = 1300.00 (NOT 500.00)
            .andExpect(jsonPath("$.entries[0].runningBalance").value(1300.00))
            .andExpect(jsonPath("$.entries[0].lineNumber").value(3))
            // Entry 4: runningBalance should be 1300 - 100 = 1200.00 (NOT -100.00)
            .andExpect(jsonPath("$.entries[1].runningBalance").value(1200.00))
            .andExpect(jsonPath("$.entries[1].lineNumber").value(4));
    }

    // -------------------------------------------------------------------------
    // 6. Empty range statement (opening == closing)
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("6. Empty range statement returns opening == closing balance with zero entries")
    void emptyRangeStatementOpeningEqualsClosing() throws Exception {
        TestCustomer customer = registerCustomer();
        Long accountId = openAccount(customer, "SAVINGS");

        performDeposit(customer, accountId, new BigDecimal("1500.00"), "Deposit");

        // Query future date range with no transactions
        LocalDate tomorrow = LocalDate.now(zone).plusDays(1);
        LocalDate nextWeek = LocalDate.now(zone).plusDays(7);

        mockMvc.perform(get("/api/v1/accounts/" + accountId + "/statement?from=" + tomorrow + "&to=" + nextWeek)
                .header("Authorization", "Bearer " + customer.token()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.openingBalance").value(1500.00))
            .andExpect(jsonPath("$.closingBalance").value(1500.00))
            .andExpect(jsonPath("$.totalDebits").value(0.00))
            .andExpect(jsonPath("$.totalCredits").value(0.00))
            .andExpect(jsonPath("$.entries", hasSize(0)));
    }

    // -------------------------------------------------------------------------
    // 7. Closing balance of open-ended range equals accounts.balance
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("7. Closing balance of open-ended range equals current accounts.balance")
    void openEndedRangeClosingBalanceEqualsAccountBalance() throws Exception {
        TestCustomer customer = registerCustomer();
        Long accountId = openAccount(customer, "SAVINGS");

        performDeposit(customer, accountId, new BigDecimal("2500.00"), "Deposit");
        performWithdrawal(customer, accountId, new BigDecimal("750.00"), "Withdrawal");

        AccountRecord acc = accountRepository.findById(accountId).orElseThrow();
        assertThat(acc.balance()).isEqualByComparingTo(new BigDecimal("1750.00"));

        // Open-ended range (no from/to params specified)
        mockMvc.perform(get("/api/v1/accounts/" + accountId + "/statement")
                .header("Authorization", "Bearer " + customer.token()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.openingBalance").value(0.00))
            .andExpect(jsonPath("$.closingBalance").value(acc.balance().doubleValue()))
            .andExpect(jsonPath("$.entries", hasSize(2)));
    }

    // -------------------------------------------------------------------------
    // 8. Range > 366 days -> 400 Bad Request
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("8. Date range exceeding 366 days or from > to returns 400 Bad Request")
    void rangeExceeding366DaysReturns400() throws Exception {
        TestCustomer customer = registerCustomer();
        Long accountId = openAccount(customer, "SAVINGS");

        LocalDate start = LocalDate.of(2025, 1, 1);
        LocalDate tooFar = start.plusDays(368);

        mockMvc.perform(get("/api/v1/accounts/" + accountId + "/statement?from=" + start + "&to=" + tooFar)
                .header("Authorization", "Bearer " + customer.token()))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.code").value("INVALID_ARGUMENT"));

        // from > to
        mockMvc.perform(get("/api/v1/accounts/" + accountId + "/statement?from=" + tooFar + "&to=" + start)
                .header("Authorization", "Bearer " + customer.token()))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.code").value("INVALID_ARGUMENT"));
    }
}
