package com.corebank;

import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.postgresql.util.PSQLException;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.test.context.ActiveProfiles;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Integration tests for Module M1a — Core Schema (V1__core_schema.sql).
 * Runs against real PostgreSQL corebank_test. No Docker, no H2.
 *
 * <p>{@code jdbc} is the Spring-managed JdbcTemplate connected as {@code corebank_app}
 * (the runtime role). {@code ownerJdbc} is manually constructed as {@code corebank_owner}
 * and used only for test-row cleanup and trigger tests that require DML the app role
 * cannot issue (no DELETE privilege on most tables; audit_logs DELETE blocked by trigger
 * which only fires when the caller has the DELETE privilege).
 *
 * <p>Migration seed rows (roles, the two system accounts) are never deleted.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.NONE)
@ActiveProfiles("test")
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class SchemaCoreIT {

    /** Runtime-role JdbcTemplate (corebank_app) — auto-configured by Spring Boot. */
    @Autowired
    private JdbcTemplate jdbc;

    /**
     * Owner-role JdbcTemplate (corebank_owner) — built manually so it does not interfere
     * with Spring Boot's DataSource auto-configuration.
     */
    private JdbcTemplate ownerJdbc;

    @Value("${spring.flyway.url:jdbc:postgresql://${DB_HOST:localhost}:${DB_PORT:5432}/${DB_NAME:corebank_test}}")
    private String ownerUrl;

    @Value("${spring.flyway.user:${DB_OWNER_USER:corebank_owner}}")
    private String ownerUser;

    @Value("${spring.flyway.password:${DB_OWNER_PASSWORD}}")
    private String ownerPassword;

    @BeforeAll
    void initOwnerJdbc() {
        DriverManagerDataSource ds = new DriverManagerDataSource();
        ds.setDriverClassName("org.postgresql.Driver");
        ds.setUrl(ownerUrl);
        ds.setUsername(ownerUser);
        ds.setPassword(ownerPassword);
        ownerJdbc = new JdbcTemplate(ds);
    }

    // -------------------------------------------------------------------------
    // Helpers
    // -------------------------------------------------------------------------
    private long insertUser(String email) {
        jdbc.update(
            "INSERT INTO users (email, password_hash) VALUES (?, ?)",
            email, "$2a$10$placeholderHashValueXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX"
        );
        return jdbc.queryForObject("SELECT id FROM users WHERE email = ?", Long.class, email);
    }

    private long insertCustomer(long userId, String phone) {
        jdbc.update(
            "INSERT INTO customers (user_id, full_name, phone, date_of_birth) VALUES (?, ?, ?, ?)",
            userId, "Test User", phone, LocalDate.of(1990, 1, 1)
        );
        return jdbc.queryForObject(
            "SELECT id FROM customers WHERE user_id = ?", Long.class, userId
        );
    }

    private void cleanupCustomerAndUser(long customerId, long userId) {
        ownerJdbc.update("DELETE FROM customers WHERE id = ?", customerId);
        ownerJdbc.update("DELETE FROM users WHERE id = ?", userId);
    }

    private void cleanupUser(long userId) {
        ownerJdbc.update("DELETE FROM users WHERE id = ?", userId);
    }

    // -------------------------------------------------------------------------
    // 1. Migration applied — roles seeded
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("1. V1+V5 migrations applied and CUSTOMER/ADMIN/TELLER roles seeded")
    void v1MigrationAppliedAndRolesSeeded() {
        List<String> names = jdbc.queryForList(
            "SELECT name FROM roles ORDER BY id", String.class
        );
        assertThat(names).containsExactly("CUSTOMER", "ADMIN", "TELLER");
    }

    // -------------------------------------------------------------------------
    // 2. Two system accounts exist (seeded by migration)
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("2. Two system accounts seeded (CASH_CLEARING and INTEREST_EXPENSE)")
    void twoSystemAccountsExist() {
        // Filter to the exact seed account numbers to isolate from any test-inserted system accounts
        List<String> numbers = jdbc.queryForList(
            "SELECT account_number FROM accounts WHERE account_number IN ('000000000001','000000000002') " +
            "ORDER BY account_number",
            String.class
        );
        assertThat(numbers).containsExactly("000000000001", "000000000002");

        List<String> types = jdbc.queryForList(
            "SELECT type FROM accounts WHERE account_number IN ('000000000001','000000000002') " +
            "ORDER BY account_number",
            String.class
        );
        assertThat(types).containsExactly("CASH_CLEARING", "INTEREST_EXPENSE");
    }

    // -------------------------------------------------------------------------
    // 3. Duplicate email (different case) rejected
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("3. Duplicate email (case-insensitive) is rejected by unique index")
    void duplicateEmailDifferentCaseRejected() {
        String email = "uniq." + UUID.randomUUID().toString().substring(0, 8) + "@example.com";
        long userId = insertUser(email);
        try {
            assertThatThrownBy(() ->
                jdbc.update(
                    "INSERT INTO users (email, password_hash) VALUES (?, ?)",
                    email.toUpperCase(),
                    "$2a$10$placeholderHashValueXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX"
                )
            ).isInstanceOf(DataAccessException.class);
        } finally {
            cleanupUser(userId);
        }
    }

    // -------------------------------------------------------------------------
    // 4. Negative customer account balance rejected
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("4. Negative balance on CUSTOMER account is rejected by check constraint")
    void negativeCustomerBalanceRejected() {
        String email = "neg.bal." + UUID.randomUUID().toString().substring(0, 8) + "@example.com";
        long userId = insertUser(email);
        long customerId = insertCustomer(userId, "5" + String.format("%09d", System.nanoTime() % 1_000_000_000L));
        try {
            assertThatThrownBy(() ->
                jdbc.update(
                    "INSERT INTO accounts (account_number, customer_id, kind, type, balance) " +
                    "VALUES (?, ?, 'CUSTOMER', 'SAVINGS', -1.00)",
                    String.format("%012d", 100000001000L + customerId),
                    customerId
                )
            ).isInstanceOf(DataAccessException.class);
        } finally {
            cleanupCustomerAndUser(customerId, userId);
        }
    }

    // -------------------------------------------------------------------------
    // 5. Non-INR currency rejected
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("5. Non-INR currency on account is rejected by check constraint")
    void nonInrCurrencyRejected() {
        String email = "non.inr." + UUID.randomUUID().toString().substring(0, 8) + "@example.com";
        long userId = insertUser(email);
        long customerId = insertCustomer(userId, "6" + String.format("%09d", System.nanoTime() % 1_000_000_000L));
        try {
            assertThatThrownBy(() ->
                jdbc.update(
                    "INSERT INTO accounts (account_number, customer_id, kind, type, currency) " +
                    "VALUES (?, ?, 'CUSTOMER', 'SAVINGS', 'USD')",
                    String.format("%012d", 100000002000L + customerId),
                    customerId
                )
            ).isInstanceOf(DataAccessException.class);
        } finally {
            cleanupCustomerAndUser(customerId, userId);
        }
    }

    // -------------------------------------------------------------------------
    // 6. Bad account_number (not 12 digits) rejected
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("6. Account number not matching ^[0-9]{12}$ is rejected")
    void badAccountNumberRejected() {
        String email = "bad.acno." + UUID.randomUUID().toString().substring(0, 8) + "@example.com";
        long userId = insertUser(email);
        long customerId = insertCustomer(userId, "7" + String.format("%09d", System.nanoTime() % 1_000_000_000L));
        try {
            // 11 digits — too short
            assertThatThrownBy(() ->
                jdbc.update(
                    "INSERT INTO accounts (account_number, customer_id, kind, type) " +
                    "VALUES ('12345678901', ?, 'CUSTOMER', 'SAVINGS')",
                    customerId
                )
            ).isInstanceOf(DataAccessException.class);

            // Contains letters
            assertThatThrownBy(() ->
                jdbc.update(
                    "INSERT INTO accounts (account_number, customer_id, kind, type) " +
                    "VALUES ('1234567890AB', ?, 'CUSTOMER', 'SAVINGS')",
                    customerId
                )
            ).isInstanceOf(DataAccessException.class);
        } finally {
            cleanupCustomerAndUser(customerId, userId);
        }
    }

    // -------------------------------------------------------------------------
    // 7. CUSTOMER account without customer_id rejected
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("7. CUSTOMER kind account without customer_id is rejected")
    void customerAccountWithoutCustomerIdRejected() {
        assertThatThrownBy(() ->
            jdbc.update(
                "INSERT INTO accounts (account_number, customer_id, kind, type) " +
                "VALUES ('100000000099', NULL, 'CUSTOMER', 'SAVINGS')"
            )
        ).isInstanceOf(DataAccessException.class);
    }

    // -------------------------------------------------------------------------
    // 8. SYSTEM account allowed to have negative balance
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("8. SYSTEM account is allowed to have a negative balance")
    void systemAccountAllowedNegativeBalance() {
        String accNum = "000000011111";
        ownerJdbc.update("DELETE FROM accounts WHERE account_number = ?", accNum);
        jdbc.update(
            "INSERT INTO accounts (account_number, customer_id, kind, type, balance) " +
            "VALUES (?, NULL, 'SYSTEM', 'CASH_CLEARING', -500.00)",
            accNum
        );
        try {
            Long count = jdbc.queryForObject(
                "SELECT count(*) FROM accounts WHERE account_number = ?",
                Long.class, accNum
            );
            assertThat(count).isEqualTo(1L);
        } finally {
            ownerJdbc.update("DELETE FROM accounts WHERE account_number = ?", accNum);
        }
    }

    // -------------------------------------------------------------------------
    // 9. Duplicate phone rejected
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("9. Duplicate phone number on customers is rejected")
    void duplicatePhoneRejected() {
        String email1 = "phone1." + UUID.randomUUID().toString().substring(0, 8) + "@example.com";
        String email2 = "phone2." + UUID.randomUUID().toString().substring(0, 8) + "@example.com";
        String sharedPhone = "9" + String.format("%09d", System.nanoTime() % 1_000_000_000L);

        long userId1 = insertUser(email1);
        long userId2 = insertUser(email2);
        long customerId1 = -1;

        try {
            customerId1 = insertCustomer(userId1, sharedPhone);
            assertThatThrownBy(() -> insertCustomer(userId2, sharedPhone))
                .isInstanceOf(DataAccessException.class);
        } finally {
            if (customerId1 > 0) ownerJdbc.update("DELETE FROM customers WHERE id = ?", customerId1);
            ownerJdbc.update("DELETE FROM users WHERE id = ?", userId2);
            ownerJdbc.update("DELETE FROM users WHERE id = ?", userId1);
        }
    }

    // -------------------------------------------------------------------------
    // 10. audit_logs UPDATE rejected (trigger fires for owner role with UPDATE privilege)
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("10. UPDATE on audit_logs is rejected by append-only trigger")
    void auditLogsUpdateRejected() {
        String corrId = "corr-upd-" + UUID.randomUUID().toString().substring(0, 8);
        jdbc.update(
            "INSERT INTO audit_logs (action, entity_type, correlation_id) " +
            "VALUES ('TEST_UPDATE', 'USER', ?)", corrId
        );
        // Owner role has UPDATE on audit_logs; trigger fires before the DML completes
        assertThatThrownBy(() ->
            ownerJdbc.update(
                "UPDATE audit_logs SET action = 'MUTATED' WHERE correlation_id = ?", corrId
            )
        ).isInstanceOf(DataAccessException.class)
         .hasRootCauseInstanceOf(PSQLException.class)
         .rootCause()
         .hasMessageContaining("append-only");
    }

    // -------------------------------------------------------------------------
    // 11. audit_logs DELETE rejected (trigger fires for owner role with DELETE privilege)
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("11. DELETE on audit_logs is rejected by append-only trigger")
    void auditLogsDeleteRejected() {
        String corrId = "corr-del-" + UUID.randomUUID().toString().substring(0, 8);
        jdbc.update(
            "INSERT INTO audit_logs (action, entity_type, correlation_id) " +
            "VALUES ('TEST_DELETE', 'ACCOUNT', ?)", corrId
        );
        // Owner role has DELETE; trigger fires before the DELETE completes
        assertThatThrownBy(() ->
            ownerJdbc.update(
                "DELETE FROM audit_logs WHERE correlation_id = ?", corrId
            )
        ).isInstanceOf(DataAccessException.class)
         .hasRootCauseInstanceOf(PSQLException.class)
         .rootCause()
         .hasMessageContaining("append-only");
    }

    // -------------------------------------------------------------------------
    // 12. App role cannot DELETE from accounts (privilege enforcement)
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("12. corebank_app role cannot DELETE from accounts (least-privilege)")
    void appRoleCannotDeleteFromAccounts() {
        // jdbc connects as corebank_app which has no DELETE privilege on accounts
        assertThatThrownBy(() ->
            jdbc.update("DELETE FROM accounts WHERE account_number = '000000000001'")
        ).isInstanceOf(DataAccessException.class)
         .hasRootCauseInstanceOf(PSQLException.class)
         .rootCause()
         .hasMessageFindingMatch("(?i)permission denied for table accounts");

        Long count = jdbc.queryForObject(
            "SELECT count(*) FROM accounts WHERE account_number = '000000000001'",
            Long.class
        );
        assertThat(count).isEqualTo(1L);
    }
}
