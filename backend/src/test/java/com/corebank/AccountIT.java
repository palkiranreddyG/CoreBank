package com.corebank;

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

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class AccountIT {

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

    @BeforeEach
    void resetRateLimiter() {
        rateLimitFilter.clear();
    }

    private String uniqueEmail() {
        return "cust." + UUID.randomUUID().toString().substring(0, 8) + "@example.com";
    }

    private String uniquePhone() {
        return "9" + String.format("%09d", Math.abs(UUID.randomUUID().getLeastSignificantBits()) % 1_000_000_000L);
    }

    private record RegisteredCustomer(Long userId, Long customerId, String email, String phone, String token) {}

    private RegisteredCustomer registerCustomer(String fullName, String rawPassword) throws Exception {
        String email = uniqueEmail();
        String phone = uniquePhone();
        String json = """
            {
                "email": "%s",
                "password": "%s",
                "fullName": "%s",
                "phone": "%s",
                "dateOfBirth": "1994-06-20",
                "address": "100 MG Road, Bengaluru"
            }
            """.formatted(email, rawPassword, fullName, phone);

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

        return new RegisteredCustomer(userId, customerId, email, phone, token);
    }

    private String getAdminToken() {
        var adminUser = userRepository.findByEmail("admin@corebank.local")
            .orElseThrow(() -> new IllegalStateException("Admin bootstrap user not found"));
        return jwtTokenProvider.generateAccessToken(adminUser.id(), adminUser.email(), adminUser.roles());
    }

    // -------------------------------------------------------------------------
    // 1. Customer Profile Tests
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("1. GET and PUT /api/v1/customers/me retrieves and updates customer profile")
    void customerProfileGetAndPut() throws Exception {
        RegisteredCustomer customer = registerCustomer("Johnathan Doe", "StrongPass123!");

        // GET /api/v1/customers/me
        mockMvc.perform(get("/api/v1/customers/me")
                .header("Authorization", "Bearer " + customer.token()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.id").value(customer.customerId()))
            .andExpect(jsonPath("$.fullName").value("Johnathan Doe"))
            .andExpect(jsonPath("$.phone").value(customer.phone()))
            .andExpect(jsonPath("$.status").value("ACTIVE"));

        // PUT /api/v1/customers/me with updated address and name
        String updatedPhone = uniquePhone();
        String updateJson = """
            {
                "fullName": "John Doe Jr",
                "phone": "%s",
                "address": "200 Indiranagar, Bengaluru"
            }
            """.formatted(updatedPhone);

        mockMvc.perform(put("/api/v1/customers/me")
                .header("Authorization", "Bearer " + customer.token())
                .contentType(MediaType.APPLICATION_JSON)
                .content(updateJson))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.fullName").value("John Doe Jr"))
            .andExpect(jsonPath("$.phone").value(updatedPhone))
            .andExpect(jsonPath("$.address").value("200 Indiranagar, Bengaluru"));
    }

    @Test
    @DisplayName("2. PUT /api/v1/customers/me with duplicate phone returns 409 Conflict")
    void customerProfileDuplicatePhoneReturns409() throws Exception {
        RegisteredCustomer cust1 = registerCustomer("Alice Smith", "StrongPass123!");
        RegisteredCustomer cust2 = registerCustomer("Bob Jones", "StrongPass123!");

        // Cust2 attempts to change phone to Cust1's phone
        String conflictJson = """
            {
                "fullName": "Bob Jones",
                "phone": "%s",
                "address": "Some Street"
            }
            """.formatted(cust1.phone());

        mockMvc.perform(put("/api/v1/customers/me")
                .header("Authorization", "Bearer " + cust2.token())
                .contentType(MediaType.APPLICATION_JSON)
                .content(conflictJson))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.code").value("RESOURCE_ALREADY_EXISTS"));
    }

    // -------------------------------------------------------------------------
    // 2. Account Opening & Format Tests
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("3. Open SAVINGS and CURRENT accounts with valid 12-digit Luhn check digit")
    void openSavingsAndCurrentAccounts() throws Exception {
        RegisteredCustomer customer = registerCustomer("Charlie Brown", "StrongPass123!");

        // Open SAVINGS
        MvcResult savingsResult = mockMvc.perform(post("/api/v1/accounts")
                .header("Authorization", "Bearer " + customer.token())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"type":"SAVINGS"}
                    """))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.id").isNumber())
            .andExpect(jsonPath("$.type").value("SAVINGS"))
            .andExpect(jsonPath("$.status").value("ACTIVE"))
            .andExpect(jsonPath("$.currency").value("INR"))
            .andExpect(jsonPath("$.balance").value(0))
            .andReturn();

        String savingsAccNum = objectMapper.readTree(savingsResult.getResponse().getContentAsString())
            .get("accountNumber").asText();
        assertThat(savingsAccNum).matches("^[0-9]{12}$");
        assertThat(LuhnUtils.validateLuhn(savingsAccNum)).isTrue();

        // Open CURRENT
        MvcResult currentResult = mockMvc.perform(post("/api/v1/accounts")
                .header("Authorization", "Bearer " + customer.token())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"type":"CURRENT"}
                    """))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.type").value("CURRENT"))
            .andReturn();

        String currentAccNum = objectMapper.readTree(currentResult.getResponse().getContentAsString())
            .get("accountNumber").asText();
        assertThat(currentAccNum).matches("^[0-9]{12}$");
        assertThat(LuhnUtils.validateLuhn(currentAccNum)).isTrue();
    }

    @Test
    @DisplayName("4. Opening a sixth non-closed account is rejected with 422")
    void sixthAccountRejectedWith422() throws Exception {
        RegisteredCustomer customer = registerCustomer("David Miller", "StrongPass123!");

        // Open 5 accounts successfully
        for (int i = 0; i < 5; i++) {
            mockMvc.perform(post("/api/v1/accounts")
                    .header("Authorization", "Bearer " + customer.token())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("""
                        {"type":"SAVINGS"}
                        """))
                .andExpect(status().isCreated());
        }

        // 6th account opening attempt must fail with 422
        mockMvc.perform(post("/api/v1/accounts")
                .header("Authorization", "Bearer " + customer.token())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"type":"CURRENT"}
                    """))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.code").value("ACCOUNT_LIMIT_EXCEEDED"));
    }

    // -------------------------------------------------------------------------
    // 3. Ownership & Isolation Tests
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("5. Account listing returns only caller's own accounts")
    void accountListingIsolation() throws Exception {
        RegisteredCustomer custA = registerCustomer("Customer A", "StrongPass123!");
        RegisteredCustomer custB = registerCustomer("Customer B", "StrongPass123!");

        // CustA opens 2 accounts
        mockMvc.perform(post("/api/v1/accounts")
                .header("Authorization", "Bearer " + custA.token())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"type":"SAVINGS"}
                    """))
            .andExpect(status().isCreated());

        mockMvc.perform(post("/api/v1/accounts")
                .header("Authorization", "Bearer " + custA.token())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"type":"CURRENT"}
                    """))
            .andExpect(status().isCreated());

        // CustB opens 1 account
        mockMvc.perform(post("/api/v1/accounts")
                .header("Authorization", "Bearer " + custB.token())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"type":"SAVINGS"}
                    """))
            .andExpect(status().isCreated());

        // CustA lists accounts -> exactly 2
        mockMvc.perform(get("/api/v1/accounts")
                .header("Authorization", "Bearer " + custA.token()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(2));

        // CustB lists accounts -> exactly 1
        mockMvc.perform(get("/api/v1/accounts")
                .header("Authorization", "Bearer " + custB.token()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(1));
    }

    @Test
    @DisplayName("6. Customer A accessing Customer B's account returns 404 (never 403)")
    void customerAccessingOtherAccountReturns404() throws Exception {
        RegisteredCustomer custA = registerCustomer("Customer A", "StrongPass123!");
        RegisteredCustomer custB = registerCustomer("Customer B", "StrongPass123!");

        MvcResult bAccResult = mockMvc.perform(post("/api/v1/accounts")
                .header("Authorization", "Bearer " + custB.token())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"type":"SAVINGS"}
                    """))
            .andExpect(status().isCreated())
            .andReturn();

        Long bAccountId = objectMapper.readTree(bAccResult.getResponse().getContentAsString())
            .get("id").asLong();

        // Customer A attempts to access Customer B's account
        mockMvc.perform(get("/api/v1/accounts/" + bAccountId)
                .header("Authorization", "Bearer " + custA.token()))
            .andExpect(status().isNotFound())
            .andExpect(jsonPath("$.code").value("ACCOUNT_NOT_FOUND"));
    }

    @Test
    @DisplayName("7. Unauthenticated calls to customer and account endpoints return 401")
    void unauthenticatedCallsReturn401() throws Exception {
        mockMvc.perform(get("/api/v1/customers/me"))
            .andExpect(status().isUnauthorized());

        mockMvc.perform(get("/api/v1/accounts"))
            .andExpect(status().isUnauthorized());

        mockMvc.perform(post("/api/v1/accounts")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"type":"SAVINGS"}
                    """))
            .andExpect(status().isUnauthorized());
    }

    // -------------------------------------------------------------------------
    // 4. Admin Account Status Lifecycle Tests
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("8. Admin freeze, unfreeze, and close lifecycle success")
    void adminFreezeUnfreezeCloseSuccess() throws Exception {
        RegisteredCustomer customer = registerCustomer("Eva Green", "StrongPass123!");
        String adminToken = getAdminToken();

        MvcResult accResult = mockMvc.perform(post("/api/v1/accounts")
                .header("Authorization", "Bearer " + customer.token())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"type":"SAVINGS"}
                    """))
            .andExpect(status().isCreated())
            .andReturn();

        Long accId = objectMapper.readTree(accResult.getResponse().getContentAsString())
            .get("id").asLong();

        // Admin freeze
        mockMvc.perform(post("/api/v1/admin/accounts/" + accId + "/freeze")
                .header("Authorization", "Bearer " + adminToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"reason":"Suspicious rapid deposits flagged for audit"}
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("FROZEN"));

        // Frozen account remains visible to its owner
        MvcResult frozenResult = mockMvc.perform(get("/api/v1/accounts/" + accId)
                .header("Authorization", "Bearer " + customer.token()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("FROZEN"))
            .andExpect(jsonPath("$.accountNumber").isString())
            .andReturn();

        String visibleAccNum = objectMapper.readTree(frozenResult.getResponse().getContentAsString())
            .get("accountNumber").asText();
        assertThat(visibleAccNum).matches("^[0-9]{12}$");

        // Admin unfreeze
        mockMvc.perform(post("/api/v1/admin/accounts/" + accId + "/unfreeze")
                .header("Authorization", "Bearer " + adminToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"reason":"Customer submitted valid KYC documentation"}
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("ACTIVE"));

        // Admin close (balance is 0)
        mockMvc.perform(post("/api/v1/admin/accounts/" + accId + "/close")
                .header("Authorization", "Bearer " + adminToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"reason":"Customer requested account closure"}
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("CLOSED"));
    }

    @Test
    @DisplayName("9. Close account with non-zero balance is rejected with 422")
    void closeAccountWithNonZeroBalanceRejected() throws Exception {
        RegisteredCustomer customer = registerCustomer("Frank Castle", "StrongPass123!");
        String adminToken = getAdminToken();

        MvcResult accResult = mockMvc.perform(post("/api/v1/accounts")
                .header("Authorization", "Bearer " + customer.token())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"type":"CURRENT"}
                    """))
            .andExpect(status().isCreated())
            .andReturn();

        Long accId = objectMapper.readTree(accResult.getResponse().getContentAsString())
            .get("id").asLong();

        // Update balance directly via test connection
        try {
            jdbcTemplate.update("UPDATE accounts SET balance = 250.75 WHERE id = ?", accId);

            // Attempt close with non-zero balance
            mockMvc.perform(post("/api/v1/admin/accounts/" + accId + "/close")
                    .header("Authorization", "Bearer " + adminToken)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("""
                        {"reason":"Closing customer account"}
                        """))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("ACCOUNT_CLOSURE_NON_ZERO_BALANCE"));
        } finally {
            jdbcTemplate.update("UPDATE accounts SET balance = 0.00 WHERE id = ?", accId);
        }
    }

    @Test
    @DisplayName("10. Customer calling admin account endpoint returns 403 Forbidden")
    void customerCallingAdminEndpointReturns403() throws Exception {
        RegisteredCustomer customer = registerCustomer("Grace Hopper", "StrongPass123!");

        mockMvc.perform(post("/api/v1/admin/accounts/1/freeze")
                .header("Authorization", "Bearer " + customer.token())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"reason":"Unauthorized attempt"}
                    """))
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    }

    @Test
    @DisplayName("11. Admin acting on system account returns 422 Unprocessable Entity")
    void adminActingOnSystemAccountReturns422() throws Exception {
        String adminToken = getAdminToken();

        // Look up seeded system account ID
        Long sysAccId = jdbcTemplate.queryForObject(
            "SELECT id FROM accounts WHERE kind = 'SYSTEM' LIMIT 1",
            Long.class
        );

        mockMvc.perform(post("/api/v1/admin/accounts/" + sysAccId + "/freeze")
                .header("Authorization", "Bearer " + adminToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"reason":"Attempting to freeze internal system account"}
                    """))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.code").value("SYSTEM_ACCOUNT_IMMUTABLE"));
    }

    @Test
    @DisplayName("12. Suspended customer cannot open new accounts (returns 422)")
    void suspendedCustomerCannotOpenAccount() throws Exception {
        RegisteredCustomer customer = registerCustomer("Henry Ford", "StrongPass123!");

        // Set customer status to SUSPENDED via test connection
        jdbcTemplate.update("UPDATE customers SET status = 'SUSPENDED' WHERE id = ?", customer.customerId());

        mockMvc.perform(post("/api/v1/accounts")
                .header("Authorization", "Bearer " + customer.token())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"type":"SAVINGS"}
                    """))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.code").value("CUSTOMER_NOT_ACTIVE"));
    }
}
