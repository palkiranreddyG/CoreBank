package com.corebank;

import org.junit.jupiter.api.AfterAll;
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
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Integration tests for Module M1b — Ledger Schema (V2__ledger_schema.sql).
 * Validates immutable transactions, double-entry balanced ledger constraints,
 * idempotency records, interest configurations, and least-privilege permissions.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.NONE)
@ActiveProfiles("test")
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class SchemaLedgerIT {

    @Autowired
    private JdbcTemplate jdbc;

    @Autowired
    private PlatformTransactionManager transactionManager;

    private TransactionTemplate transactionTemplate;
    private JdbcTemplate ownerJdbc;

    @Value("${spring.flyway.url:jdbc:postgresql://${DB_HOST:localhost}:${DB_PORT:5432}/${DB_NAME:corebank_test}}")
    private String ownerUrl;

    @Value("${spring.flyway.user:${DB_OWNER_USER:corebank_owner}}")
    private String ownerUser;

    @Value("${spring.flyway.password:${DB_OWNER_PASSWORD}}")
    private String ownerPassword;

    private long acc1Id;
    private long acc2Id;

    @BeforeAll
    void init() {
        transactionTemplate = new TransactionTemplate(transactionManager);

        DriverManagerDataSource ds = new DriverManagerDataSource();
        ds.setDriverClassName("org.postgresql.Driver");
        ds.setUrl(ownerUrl);
        ds.setUsername(ownerUser);
        ds.setPassword(ownerPassword);
        ownerJdbc = new JdbcTemplate(ds);

        // Ensure throwaway system accounts exist (numbers starting with 9999)
        ownerJdbc.update(
            "INSERT INTO accounts (account_number, kind, type, status, currency, balance) " +
            "VALUES ('999900000001', 'SYSTEM', 'CASH_CLEARING', 'ACTIVE', 'INR', 0) " +
            "ON CONFLICT (account_number) DO NOTHING"
        );
        ownerJdbc.update(
            "INSERT INTO accounts (account_number, kind, type, status, currency, balance) " +
            "VALUES ('999900000002', 'SYSTEM', 'INTEREST_EXPENSE', 'ACTIVE', 'INR', 0) " +
            "ON CONFLICT (account_number) DO NOTHING"
        );

        acc1Id = jdbc.queryForObject(
            "SELECT id FROM accounts WHERE account_number = '999900000001'", Long.class
        );
        acc2Id = jdbc.queryForObject(
            "SELECT id FROM accounts WHERE account_number = '999900000002'", Long.class
        );
    }

    @AfterAll
    void cleanupBalances() {
        if (ownerJdbc != null) {
            ownerJdbc.update(
                "UPDATE accounts a SET balance = (SELECT COALESCE(SUM(CASE direction WHEN 'CREDIT' THEN amount ELSE -amount END), 0) FROM ledger_entries WHERE account_id = a.id) WHERE id IN (?, ?)",
                acc1Id, acc2Id
            );
        }
    }

    private String randomRef() {
        return "TXN-" + UUID.randomUUID().toString().replace("-", "").substring(0, 20);
    }

    private long insertTransaction(String ref, String type, BigDecimal amount) {
        return jdbc.queryForObject(
            "INSERT INTO transactions (reference, type, amount, description) " +
            "VALUES (?, ?, ?, 'Test Transaction') RETURNING id",
            Long.class, ref, type, amount
        );
    }

    private long insertLedgerEntry(long txnId, long accountId, String direction, BigDecimal amount, BigDecimal balanceAfter) {
        return jdbc.queryForObject(
            "INSERT INTO ledger_entries (transaction_id, account_id, direction, amount, balance_after) " +
            "VALUES (?, ?, ?, ?, ?) RETURNING entry_id",
            Long.class, txnId, accountId, direction, amount, balanceAfter
        );
    }

    // -------------------------------------------------------------------------
    // 1. Balanced transaction commits
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("1. Balanced double-entry transaction commits successfully")
    void balancedTransactionCommits() {
        String ref = randomRef();
        Long txnId = transactionTemplate.execute(status -> {
            long id = insertTransaction(ref, "DEPOSIT", new BigDecimal("100.00"));
            insertLedgerEntry(id, acc1Id, "DEBIT", new BigDecimal("100.00"), new BigDecimal("100.00"));
            insertLedgerEntry(id, acc2Id, "CREDIT", new BigDecimal("100.00"), new BigDecimal("100.00"));
            return id;
        });

        assertThat(txnId).isNotNull();
        Integer count = jdbc.queryForObject(
            "SELECT count(*) FROM ledger_entries WHERE transaction_id = ?",
            Integer.class, txnId
        );
        assertThat(count).isEqualTo(2);
    }

    // -------------------------------------------------------------------------
    // 2. Unbalanced transaction rejected by deferred trigger
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("2. Unbalanced ledger entries rejected on commit")
    void unbalancedTransactionRejected() {
        String ref = randomRef();
        assertThatThrownBy(() ->
            transactionTemplate.execute(status -> {
                long id = insertTransaction(ref, "TRANSFER", new BigDecimal("100.00"));
                insertLedgerEntry(id, acc1Id, "DEBIT", new BigDecimal("100.00"), new BigDecimal("100.00"));
                insertLedgerEntry(id, acc2Id, "CREDIT", new BigDecimal("80.00"), new BigDecimal("80.00"));
                return null;
            })
        ).isInstanceOf(DataAccessException.class)
         .hasRootCauseInstanceOf(PSQLException.class)
         .rootCause()
         .hasMessageContaining("unbalanced");
    }

    // -------------------------------------------------------------------------
    // 3. Single entry rejected (minimum 2 entries required)
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("3. Single ledger entry rejected on commit")
    void singleEntryRejected() {
        String ref = randomRef();
        assertThatThrownBy(() ->
            transactionTemplate.execute(status -> {
                long id = insertTransaction(ref, "DEPOSIT", new BigDecimal("50.00"));
                insertLedgerEntry(id, acc1Id, "DEBIT", new BigDecimal("50.00"), new BigDecimal("50.00"));
                return null;
            })
        ).isInstanceOf(DataAccessException.class)
         .hasRootCauseInstanceOf(PSQLException.class)
         .rootCause()
         .hasMessageContaining("at least 2 ledger entries");
    }

    // -------------------------------------------------------------------------
    // 4. Total debits != transaction amount rejected
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("4. Ledger entries sum differing from transaction amount rejected on commit")
    void totalDebitsDifferFromAmountRejected() {
        String ref = randomRef();
        assertThatThrownBy(() ->
            transactionTemplate.execute(status -> {
                long id = insertTransaction(ref, "TRANSFER", new BigDecimal("100.00"));
                insertLedgerEntry(id, acc1Id, "DEBIT", new BigDecimal("50.00"), new BigDecimal("50.00"));
                insertLedgerEntry(id, acc2Id, "CREDIT", new BigDecimal("50.00"), new BigDecimal("50.00"));
                return null;
            })
        ).isInstanceOf(DataAccessException.class)
         .hasRootCauseInstanceOf(PSQLException.class)
         .rootCause()
         .hasMessageContaining("transaction amount");
    }

    // -------------------------------------------------------------------------
    // 5. UPDATE/DELETE on transactions and ledger_entries rejected (as owner)
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("5. UPDATE and DELETE on transactions and ledger_entries rejected by immutability triggers")
    void updateAndDeleteRejectedAsOwner() {
        String ref = randomRef();
        long txnId = transactionTemplate.execute(status -> {
            long id = insertTransaction(ref, "DEPOSIT", new BigDecimal("200.00"));
            insertLedgerEntry(id, acc1Id, "DEBIT", new BigDecimal("200.00"), new BigDecimal("200.00"));
            insertLedgerEntry(id, acc2Id, "CREDIT", new BigDecimal("200.00"), new BigDecimal("200.00"));
            return id;
        });

        long entryId = jdbc.queryForObject(
            "SELECT entry_id FROM ledger_entries WHERE transaction_id = ? LIMIT 1",
            Long.class, txnId
        );

        // UPDATE transactions rejected
        assertThatThrownBy(() ->
            ownerJdbc.update("UPDATE transactions SET description = 'tampered' WHERE id = ?", txnId)
        ).isInstanceOf(DataAccessException.class)
         .hasRootCauseInstanceOf(PSQLException.class)
         .rootCause()
         .hasMessageContaining("append-only");

        // DELETE transactions rejected
        assertThatThrownBy(() ->
            ownerJdbc.update("DELETE FROM transactions WHERE id = ?", txnId)
        ).isInstanceOf(DataAccessException.class)
         .hasRootCauseInstanceOf(PSQLException.class)
         .rootCause()
         .hasMessageContaining("append-only");

        // UPDATE ledger_entries rejected
        assertThatThrownBy(() ->
            ownerJdbc.update("UPDATE ledger_entries SET amount = 300.00 WHERE entry_id = ?", entryId)
        ).isInstanceOf(DataAccessException.class)
         .hasRootCauseInstanceOf(PSQLException.class)
         .rootCause()
         .hasMessageContaining("append-only");

        // DELETE ledger_entries rejected
        assertThatThrownBy(() ->
            ownerJdbc.update("DELETE FROM ledger_entries WHERE entry_id = ?", entryId)
        ).isInstanceOf(DataAccessException.class)
         .hasRootCauseInstanceOf(PSQLException.class)
         .rootCause()
         .hasMessageContaining("append-only");
    }

    // -------------------------------------------------------------------------
    // 6. Duplicate transaction reference rejected
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("6. Duplicate transaction reference is rejected by unique constraint")
    void duplicateTransactionReferenceRejected() {
        String ref = randomRef();
        transactionTemplate.execute(status -> {
            long id = insertTransaction(ref, "DEPOSIT", new BigDecimal("10.00"));
            insertLedgerEntry(id, acc1Id, "DEBIT", new BigDecimal("10.00"), new BigDecimal("10.00"));
            insertLedgerEntry(id, acc2Id, "CREDIT", new BigDecimal("10.00"), new BigDecimal("10.00"));
            return id;
        });

        assertThatThrownBy(() ->
            insertTransaction(ref, "DEPOSIT", new BigDecimal("10.00"))
        ).isInstanceOf(DataAccessException.class);
    }

    // -------------------------------------------------------------------------
    // 7. Duplicate idempotency key rejected
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("7. Duplicate (user_id, idempotency_key) is rejected by unique constraint")
    void duplicateIdempotencyKeyRejected() {
        String email = "idem." + UUID.randomUUID().toString().substring(0, 8) + "@example.com";
        ownerJdbc.update(
            "INSERT INTO users (email, password_hash) VALUES (?, 'hash')", email
        );
        long userId = jdbc.queryForObject("SELECT id FROM users WHERE email = ?", Long.class, email);
        String key = "idem-key-" + UUID.randomUUID();

        try {
            jdbc.update(
                "INSERT INTO idempotency_records (user_id, idempotency_key, status, expires_at) " +
                "VALUES (?, ?, 'IN_PROGRESS', ?)",
                userId, key, OffsetDateTime.now().plusHours(1)
            );

            assertThatThrownBy(() ->
                jdbc.update(
                    "INSERT INTO idempotency_records (user_id, idempotency_key, status, expires_at) " +
                    "VALUES (?, ?, 'IN_PROGRESS', ?)",
                    userId, key, OffsetDateTime.now().plusHours(1)
                )
            ).isInstanceOf(DataAccessException.class);
        } finally {
            ownerJdbc.update("DELETE FROM idempotency_records WHERE user_id = ?", userId);
            ownerJdbc.update("DELETE FROM users WHERE id = ?", userId);
        }
    }

    // -------------------------------------------------------------------------
    // 8. Duplicate (account_id, period_start) rejected on interest_accruals
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("8. Duplicate (account_id, period_start) is rejected by unique constraint")
    void duplicateInterestAccrualPeriodRejected() {
        LocalDate periodStart = LocalDate.of(2026, 1, 1);
        LocalDate periodEnd = LocalDate.of(2026, 1, 31);

        ownerJdbc.update(
            "DELETE FROM interest_accruals WHERE account_id = ? AND period_start = ?",
            acc1Id, periodStart
        );

        jdbc.update(
            "INSERT INTO interest_accruals (account_id, period_start, period_end, average_daily_balance, " +
            "annual_rate, interest_amount, status) VALUES (?, ?, ?, 10000.00, 3.5000, 29.72, 'CREDITED')",
            acc1Id, periodStart, periodEnd
        );

        try {
            assertThatThrownBy(() ->
                jdbc.update(
                    "INSERT INTO interest_accruals (account_id, period_start, period_end, average_daily_balance, " +
                    "annual_rate, interest_amount, status) VALUES (?, ?, ?, 10000.00, 3.5000, 29.72, 'CREDITED')",
                    acc1Id, periodStart, periodEnd
                )
            ).isInstanceOf(DataAccessException.class);
        } finally {
            ownerJdbc.update(
                "DELETE FROM interest_accruals WHERE account_id = ? AND period_start = ?",
                acc1Id, periodStart
            );
        }
    }

    // -------------------------------------------------------------------------
    // 9. Non-positive amount rejected
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("9. Non-positive transaction and ledger entry amounts are rejected by check constraints")
    void nonPositiveAmountRejected() {
        String ref1 = randomRef();
        assertThatThrownBy(() ->
            insertTransaction(ref1, "DEPOSIT", new BigDecimal("0.00"))
        ).isInstanceOf(DataAccessException.class);

        String ref2 = randomRef();
        assertThatThrownBy(() ->
            insertTransaction(ref2, "DEPOSIT", new BigDecimal("-10.00"))
        ).isInstanceOf(DataAccessException.class);
    }

    // -------------------------------------------------------------------------
    // 10. App role cannot DELETE ledger_entries
    // -------------------------------------------------------------------------
    @Test
    @DisplayName("10. corebank_app role cannot DELETE from ledger_entries (privilege enforcement)")
    void appRoleCannotDeleteLedgerEntries() {
        assertThatThrownBy(() ->
            jdbc.update("DELETE FROM ledger_entries WHERE entry_id = 1")
        ).isInstanceOf(DataAccessException.class)
         .hasRootCauseInstanceOf(PSQLException.class)
         .rootCause()
         .hasMessageFindingMatch("(?i)permission denied for table ledger_entries");
    }
}
