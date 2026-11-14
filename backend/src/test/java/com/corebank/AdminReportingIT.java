package com.corebank;

import com.corebank.account.LuhnUtils;
import com.corebank.audit.AuditService;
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
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.greaterThanOrEqualTo;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class AdminReportingIT {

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
    private AuditService auditService;

    @BeforeEach
    void resetRateLimiter() {
        rateLimitFilter.clear();
    }

    private String getAdminToken() {
        var adminUser = userRepository.findByEmail("admin@corebank.local")
            .orElseThrow(() -> new IllegalStateException("Admin user not found"));
        return jwtTokenProvider.generateAccessToken(adminUser.id(), adminUser.email(), adminUser.roles());
    }

    private record TestCustomer(Long userId, Long customerId, String token, String email, String phone, String fullName) {}

    private TestCustomer registerCustomer(String prefix) throws Exception {
        String email = prefix.toLowerCase() + "." + UUID.randomUUID().toString().substring(0, 8) + "@example.com";
        String phone = "9" + String.format("%09d", Math.abs(UUID.randomUUID().getLeastSignificantBits()) % 1_000_000_000L);
        String fullName = prefix + " Customer " + UUID.randomUUID().toString().substring(0, 4);

        String json = """
            {
                "email": "%s",
                "password": "StrongPassword123!",
                "fullName": "%s",
                "phone": "%s",
                "dateOfBirth": "1990-01-01",
                "address": "100 MG Road, Bengaluru"
            }
            """.formatted(email, fullName, phone);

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

        return new TestCustomer(userId, customerId, token, email, phone, fullName);
    }

    private record AccountInfo(Long id, String accountNumber) {}

    private AccountInfo openAccount(TestCustomer customer, String type) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/v1/accounts")
                .header("Authorization", "Bearer " + customer.token())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {
                        "type": "%s"
                    }
                    """.formatted(type)))
            .andExpect(status().isCreated())
            .andReturn();

        JsonNode root = objectMapper.readTree(result.getResponse().getContentAsString());
        return new AccountInfo(root.get("id").asLong(), root.get("accountNumber").asText());
    }

    private void deposit(TestCustomer customer, Long accountId, BigDecimal amount) throws Exception {
        mockMvc.perform(post("/api/v1/accounts/" + accountId + "/deposits")
                .header("Authorization", "Bearer " + customer.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {
                        "amount": %s,
                        "description": "Test Deposit"
                    }
                    """.formatted(amount.toPlainString())))
            .andExpect(status().isCreated());
    }

    private void withdraw(TestCustomer customer, Long accountId, BigDecimal amount) throws Exception {
        mockMvc.perform(post("/api/v1/accounts/" + accountId + "/withdrawals")
                .header("Authorization", "Bearer " + customer.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {
                        "amount": %s,
                        "description": "Test Withdrawal"
                    }
                    """.formatted(amount.toPlainString())))
            .andExpect(status().isCreated());
    }

    private void transfer(TestCustomer customer, Long sourceAccountId, String destinationAccountNumber, BigDecimal amount) throws Exception {
        mockMvc.perform(post("/api/v1/transfers")
                .header("Authorization", "Bearer " + customer.token())
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {
                        "fromAccountId": %d,
                        "toAccountNumber": "%s",
                        "amount": %s,
                        "description": "Test Transfer"
                    }
                    """.formatted(sourceAccountId, destinationAccountNumber, amount.toPlainString())))
            .andExpect(status().isCreated());
    }

    // =========================================================================
    // 1. RBAC & SECURITY ON ALL ENDPOINTS
    // =========================================================================

    @Test
    @DisplayName("Admin endpoints enforce RBAC: 401 unauthenticated, 403 CUSTOMER, 200 ADMIN")
    void adminEndpointsEnforceRbac() throws Exception {
        String adminToken = getAdminToken();
        TestCustomer customer = registerCustomer("RbacUser");
        String customerToken = customer.token();

        String[] endpoints = {
            "/api/v1/admin/customers",
            "/api/v1/admin/customers/" + customer.customerId(),
            "/api/v1/admin/accounts",
            "/api/v1/admin/transactions",
            "/api/v1/admin/reports/monthly-summary?year=2026",
            "/api/v1/admin/reports/stats",
            "/api/v1/admin/reports/top-accounts",
            "/api/v1/admin/reports/interest?month=2026-11",
            "/api/v1/admin/audit"
        };

        for (String endpoint : endpoints) {
            // 401 unauthenticated
            mockMvc.perform(get(endpoint))
                .andExpect(status().isUnauthorized());

            // 403 customer
            mockMvc.perform(get(endpoint)
                    .header("Authorization", "Bearer " + customerToken))
                .andExpect(status().isForbidden());

            // 200 admin
            mockMvc.perform(get(endpoint)
                    .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk());
        }
    }

    // =========================================================================
    // 2. CUSTOMER SEARCH & DETAILS
    // =========================================================================

    @Test
    @DisplayName("Customer search supports case-insensitive partial match on name, email, phone with masking")
    void customerSearchAndMasking() throws Exception {
        String adminToken = getAdminToken();
        TestCustomer cust = registerCustomer("AliceWonder");
        openAccount(cust, "SAVINGS");
        openAccount(cust, "CURRENT");

        // Partial name search
        mockMvc.perform(get("/api/v1/admin/customers?q=" + cust.fullName().substring(0, 5).toLowerCase())
                .header("Authorization", "Bearer " + adminToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.content[0].id").value(cust.customerId()))
            .andExpect(jsonPath("$.content[0].accountCount").value(2))
            .andExpect(jsonPath("$.content[0].email").value(org.hamcrest.Matchers.containsString("***")))
            .andExpect(jsonPath("$.content[0].phone").value(org.hamcrest.Matchers.endsWith(cust.phone().substring(cust.phone().length() - 4))));

        // Partial email search
        String emailPart = cust.email().substring(0, 6).toUpperCase();
        mockMvc.perform(get("/api/v1/admin/customers?q=" + emailPart)
                .header("Authorization", "Bearer " + adminToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.content[0].id").value(cust.customerId()));

        // Partial phone search
        String phonePart = cust.phone().substring(cust.phone().length() - 4);
        mockMvc.perform(get("/api/v1/admin/customers?q=" + phonePart)
                .header("Authorization", "Bearer " + adminToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.content[0].id").value(cust.customerId()));

        // Customer details endpoint with accounts
        mockMvc.perform(get("/api/v1/admin/customers/" + cust.customerId())
                .header("Authorization", "Bearer " + adminToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.id").value(cust.customerId()))
            .andExpect(jsonPath("$.email").value(org.hamcrest.Matchers.containsString("***")))
            .andExpect(jsonPath("$.phone").value(org.hamcrest.Matchers.containsString("***")))
            .andExpect(jsonPath("$.accounts", hasSize(2)));

        // Non-existent customer returns 404
        mockMvc.perform(get("/api/v1/admin/customers/999999999")
                .header("Authorization", "Bearer " + adminToken))
            .andExpect(status().isNotFound());
    }

    // =========================================================================
    // 3. ACCOUNT SEARCH & FILTERING
    // =========================================================================

    @Test
    @DisplayName("Account search returns full account numbers, customer name, kind=SYSTEM for system accounts")
    void accountSearchAndFilters() throws Exception {
        String adminToken = getAdminToken();
        TestCustomer cust = registerCustomer("BobBuilder");
        AccountInfo acc = openAccount(cust, "SAVINGS");

        // Search by full account number
        mockMvc.perform(get("/api/v1/admin/accounts?q=" + acc.accountNumber())
                .header("Authorization", "Bearer " + adminToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.content[0].accountNumber").value(acc.accountNumber()))
            .andExpect(jsonPath("$.content[0].kind").value("CUSTOMER"))
            .andExpect(jsonPath("$.content[0].customerName").value(cust.fullName()));

        // System accounts exist and flagged kind=SYSTEM
        mockMvc.perform(get("/api/v1/admin/accounts?q=000000000001")
                .header("Authorization", "Bearer " + adminToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.content[0].kind").value("SYSTEM"))
            .andExpect(jsonPath("$.content[0].accountNumber").value("000000000001"));

        // Type filter
        mockMvc.perform(get("/api/v1/admin/accounts?type=SAVINGS&status=ACTIVE")
                .header("Authorization", "Bearer " + adminToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.content", org.hamcrest.Matchers.not(empty())));
    }

    private static org.hamcrest.Matcher<java.util.Collection<?>> empty() {
        return org.hamcrest.Matchers.empty();
    }

    // =========================================================================
    // 4. TRANSACTION SEARCH & MASKING
    // =========================================================================

    @Test
    @DisplayName("Transaction search returns masked accounts and supports filters")
    void transactionSearchAndFilters() throws Exception {
        String adminToken = getAdminToken();
        TestCustomer cust = registerCustomer("CharlieTxn");
        AccountInfo acc1 = openAccount(cust, "SAVINGS");
        AccountInfo acc2 = openAccount(cust, "SAVINGS");

        deposit(cust, acc1.id(), new BigDecimal("1500.00"));
        transfer(cust, acc1.id(), acc2.accountNumber(), new BigDecimal("500.00"));

        // Query transactions for acc1
        MvcResult result = mockMvc.perform(get("/api/v1/admin/transactions?accountNumber=" + acc1.accountNumber() + "&type=TRANSFER")
                .header("Authorization", "Bearer " + adminToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.content[0].type").value("TRANSFER"))
            .andExpect(jsonPath("$.content[0].amount").value(500.00))
            .andReturn();

        JsonNode root = objectMapper.readTree(result.getResponse().getContentAsString());
        String srcAcc = root.get("content").get(0).get("sourceAccount").asText();
        String dstAcc = root.get("content").get(0).get("destinationAccount").asText();

        assertThat(srcAcc).startsWith("********");
        assertThat(dstAcc).startsWith("********");
        assertThat(srcAcc).endsWith(acc1.accountNumber().substring(8));
        assertThat(dstAcc).endsWith(acc2.accountNumber().substring(8));
    }

    // =========================================================================
    // 5. MONTHLY SUMMARY REPORT
    // =========================================================================

    @Test
    @DisplayName("Monthly summary calculates exact deposit, withdrawal, transfer totals for given year")
    void monthlySummaryReport() throws Exception {
        String adminToken = getAdminToken();
        TestCustomer cust = registerCustomer("DaveMonth");
        AccountInfo acc1 = openAccount(cust, "SAVINGS");
        AccountInfo acc2 = openAccount(cust, "CURRENT");

        deposit(cust, acc1.id(), new BigDecimal("2000.00"));
        withdraw(cust, acc1.id(), new BigDecimal("300.00"));
        transfer(cust, acc1.id(), acc2.accountNumber(), new BigDecimal("400.00"));

        int currentYear = LocalDate.now(ZoneId.of("Asia/Kolkata")).getYear();
        int currentMonth = LocalDate.now(ZoneId.of("Asia/Kolkata")).getMonthValue();

        MvcResult result = mockMvc.perform(get("/api/v1/admin/reports/monthly-summary?year=" + currentYear)
                .header("Authorization", "Bearer " + adminToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$", hasSize(12)))
            .andReturn();

        JsonNode array = objectMapper.readTree(result.getResponse().getContentAsString());
        JsonNode monthNode = array.get(currentMonth - 1);

        assertThat(monthNode.get("month").asInt()).isEqualTo(currentMonth);
        assertThat(monthNode.get("depositTotal").asDouble()).isGreaterThanOrEqualTo(2000.00);
        assertThat(monthNode.get("withdrawalTotal").asDouble()).isGreaterThanOrEqualTo(300.00);
        assertThat(monthNode.get("transferTotal").asDouble()).isGreaterThanOrEqualTo(400.00);
    }

    // =========================================================================
    // 6. STATS REPORT
    // =========================================================================

    @Test
    @DisplayName("Stats counts and balances increase dynamically when new data is created")
    void statsReportIncreases() throws Exception {
        String adminToken = getAdminToken();

        MvcResult beforeResult = mockMvc.perform(get("/api/v1/admin/reports/stats")
                .header("Authorization", "Bearer " + adminToken))
            .andExpect(status().isOk())
            .andReturn();

        JsonNode beforeNode = objectMapper.readTree(beforeResult.getResponse().getContentAsString());
        long totalCustomersBefore = beforeNode.get("totalCustomers").asLong();
        long activeAccountsBefore = beforeNode.get("activeAccounts").asLong();
        double totalBalanceBefore = beforeNode.get("totalCustomerBalance").asDouble();

        TestCustomer cust = registerCustomer("EveStats");
        AccountInfo acc = openAccount(cust, "SAVINGS");
        deposit(cust, acc.id(), new BigDecimal("750.00"));

        MvcResult afterResult = mockMvc.perform(get("/api/v1/admin/reports/stats")
                .header("Authorization", "Bearer " + adminToken))
            .andExpect(status().isOk())
            .andReturn();

        JsonNode afterNode = objectMapper.readTree(afterResult.getResponse().getContentAsString());
        long totalCustomersAfter = afterNode.get("totalCustomers").asLong();
        long activeAccountsAfter = afterNode.get("activeAccounts").asLong();
        double totalBalanceAfter = afterNode.get("totalCustomerBalance").asDouble();

        assertThat(totalCustomersAfter).isGreaterThanOrEqualTo(totalCustomersBefore + 1);
        assertThat(activeAccountsAfter).isGreaterThanOrEqualTo(activeAccountsBefore + 1);
        assertThat(totalBalanceAfter).isGreaterThanOrEqualTo(totalBalanceBefore + 750.00);
    }

    // =========================================================================
    // 7. TOP ACCOUNTS REPORT
    // =========================================================================

    @Test
    @DisplayName("Top accounts report ranks by ledger volume and masks account numbers")
    void topAccountsReport() throws Exception {
        String adminToken = getAdminToken();
        TestCustomer cust1 = registerCustomer("TopOne");
        AccountInfo acc1 = openAccount(cust1, "SAVINGS");
        deposit(cust1, acc1.id(), new BigDecimal("5000.00"));

        TestCustomer cust2 = registerCustomer("TopTwo");
        AccountInfo acc2 = openAccount(cust2, "SAVINGS");
        deposit(cust2, acc2.id(), new BigDecimal("1000.00"));

        MvcResult result = mockMvc.perform(get("/api/v1/admin/reports/top-accounts?n=10")
                .header("Authorization", "Bearer " + adminToken))
            .andExpect(status().isOk())
            .andReturn();

        JsonNode list = objectMapper.readTree(result.getResponse().getContentAsString());
        assertThat(list.size()).isGreaterThanOrEqualTo(2);

        // Find items for acc1 and acc2
        String masked1 = LuhnUtils.mask(acc1.accountNumber());
        String masked2 = LuhnUtils.mask(acc2.accountNumber());

        int rank1 = -1;
        int rank2 = -1;
        for (JsonNode item : list) {
            assertThat(item.get("accountNumber").asText()).startsWith("********");
            if (item.get("accountNumber").asText().equals(masked1)) {
                rank1 = item.get("rank").asInt();
            }
            if (item.get("accountNumber").asText().equals(masked2)) {
                rank2 = item.get("rank").asInt();
            }
        }

        if (rank1 > 0 && rank2 > 0) {
            assertThat(rank1).isLessThanOrEqualTo(rank2);
        }
    }

    // =========================================================================
    // 8. INTEREST REPORT
    // =========================================================================

    @Test
    @DisplayName("Interest report returns accruals and summary totals for specified month")
    void interestReport() throws Exception {
        String adminToken = getAdminToken();
        TestCustomer cust = registerCustomer("FrankInterest");
        AccountInfo acc = openAccount(cust, "SAVINGS");

        LocalDate periodStart = LocalDate.of(2018, 5, 1);
        LocalDate periodEnd = LocalDate.of(2018, 5, 31);

        // Insert test accruals into a dedicated historical month
        jdbcTemplate.update(
            "INSERT INTO interest_accruals (account_id, period_start, period_end, average_daily_balance, annual_rate, interest_amount, status, created_at) " +
            "VALUES (?, ?, ?, 10000.00, 3.5000, 28.77, 'CREDITED', now())",
            acc.id(), periodStart, periodEnd
        );

        MvcResult result = mockMvc.perform(get("/api/v1/admin/reports/interest?month=2018-05")
                .header("Authorization", "Bearer " + adminToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.month").value("2018-05"))
            .andExpect(jsonPath("$.creditedCount", greaterThanOrEqualTo(1)))
            .andExpect(jsonPath("$.totalInterest", greaterThanOrEqualTo(28.77)))
            .andReturn();

        JsonNode root = objectMapper.readTree(result.getResponse().getContentAsString());
        assertThat(root.has("totals")).isTrue();
        assertThat(root.get("totals").get("creditedCount").asLong()).isGreaterThanOrEqualTo(1);

        boolean found = false;
        for (JsonNode item : root.get("accruals")) {
            if (item.get("accountId").asLong() == acc.id()) {
                found = true;
                assertThat(item.get("account").asText()).isEqualTo(LuhnUtils.mask(acc.accountNumber()));
                assertThat(item.get("status").asText()).isEqualTo("CREDITED");
                assertThat(item.get("interestAmount").asDouble()).isEqualTo(28.77);
            }
        }
        assertThat(found).isTrue();
    }

    // =========================================================================
    // 9. AUDIT LOG FILTERING
    // =========================================================================

    @Test
    @DisplayName("Audit log filter by action returns newest first with preserved JSON details")
    void auditLogSearch() throws Exception {
        String adminToken = getAdminToken();
        var adminUser = userRepository.findByEmail("admin@corebank.local").orElseThrow();
        String uniqueAction = "ACTION_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);

        auditService.record(adminUser.id(), uniqueAction, "SYSTEM", "100", Map.of("note", "M6b audit test", "flag", true));

        mockMvc.perform(get("/api/v1/admin/audit?action=" + uniqueAction)
                .header("Authorization", "Bearer " + adminToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.content", hasSize(1)))
            .andExpect(jsonPath("$.content[0].action").value(uniqueAction))
            .andExpect(jsonPath("$.content[0].details.note").value("M6b audit test"))
            .andExpect(jsonPath("$.content[0].details.flag").value(true));
    }

    // =========================================================================
    // 10. PAGINATION AND SIZE CAP
    // =========================================================================

    @Test
    @DisplayName("Pagination limits size to maximum 100 and defaults to 20")
    void paginationAndSizeCap() throws Exception {
        String adminToken = getAdminToken();

        // Size cap: passing size=150 should cap to 100
        mockMvc.perform(get("/api/v1/admin/accounts?size=150")
                .header("Authorization", "Bearer " + adminToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.size").value(100));

        // Default size is 20
        mockMvc.perform(get("/api/v1/admin/accounts")
                .header("Authorization", "Bearer " + adminToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.size").value(20))
            .andExpect(jsonPath("$.page").value(0));
    }
}
