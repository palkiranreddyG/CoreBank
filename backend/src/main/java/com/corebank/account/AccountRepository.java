package com.corebank.account;

import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;

/**
 * Data access layer for accounts.
 */
@Repository
public class AccountRepository {

    private final JdbcTemplate jdbc;

    private final RowMapper<AccountRecord> accountRowMapper = (rs, rowNum) -> new AccountRecord(
        rs.getLong("id"),
        rs.getString("account_number"),
        rs.getObject("customer_id") != null ? rs.getLong("customer_id") : null,
        rs.getString("kind"),
        rs.getString("type"),
        rs.getString("status"),
        rs.getString("currency"),
        rs.getBigDecimal("balance"),
        rs.getLong("version"),
        rs.getObject("created_at", OffsetDateTime.class),
        rs.getObject("updated_at", OffsetDateTime.class),
        rs.getObject("last_transaction_at", OffsetDateTime.class),
        rs.getObject("closed_at", OffsetDateTime.class)
    );

    public AccountRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public Long getNextAccountNumberSequence() {
        return jdbc.queryForObject("SELECT nextval('account_number_seq')", Long.class);
    }

    public int countNonClosedAccountsByCustomerId(Long customerId) {
        Integer count = jdbc.queryForObject(
            "SELECT COUNT(*) FROM accounts WHERE customer_id = ? AND status != 'CLOSED'",
            Integer.class,
            customerId
        );
        return count != null ? count : 0;
    }

    public Long createAccount(
            String accountNumber,
            Long customerId,
            String kind,
            String type,
            String status,
            String currency,
            BigDecimal balance) {
        return jdbc.queryForObject(
            "INSERT INTO accounts (account_number, customer_id, kind, type, status, currency, balance, created_at, updated_at) " +
            "VALUES (?, ?, ?, ?, ?, ?, ?, now(), now()) RETURNING id",
            Long.class,
            accountNumber,
            customerId,
            kind,
            type,
            status,
            currency,
            balance
        );
    }

    public List<AccountRecord> findByCustomerId(Long customerId) {
        return jdbc.query(
            "SELECT id, account_number, customer_id, kind, type, status, currency, balance, version, " +
            "created_at, updated_at, last_transaction_at, closed_at FROM accounts WHERE customer_id = ? ORDER BY id ASC",
            accountRowMapper,
            customerId
        );
    }

    public Optional<AccountRecord> findById(Long id) {
        try {
            return Optional.ofNullable(jdbc.queryForObject(
                "SELECT id, account_number, customer_id, kind, type, status, currency, balance, version, " +
                "created_at, updated_at, last_transaction_at, closed_at FROM accounts WHERE id = ?",
                accountRowMapper,
                id
            ));
        } catch (EmptyResultDataAccessException e) {
            return Optional.empty();
        }
    }

    public Optional<AccountRecord> findByIdForUpdate(Long id) {
        try {
            return Optional.ofNullable(jdbc.queryForObject(
                "SELECT id, account_number, customer_id, kind, type, status, currency, balance, version, " +
                "created_at, updated_at, last_transaction_at, closed_at FROM accounts WHERE id = ? FOR UPDATE",
                accountRowMapper,
                id
            ));
        } catch (EmptyResultDataAccessException e) {
            return Optional.empty();
        }
    }

    public Optional<AccountRecord> findByAccountNumber(String accountNumber) {
        try {
            return Optional.ofNullable(jdbc.queryForObject(
                "SELECT id, account_number, customer_id, kind, type, status, currency, balance, version, " +
                "created_at, updated_at, last_transaction_at, closed_at FROM accounts WHERE account_number = ?",
                accountRowMapper,
                accountNumber
            ));
        } catch (EmptyResultDataAccessException e) {
            return Optional.empty();
        }
    }

    public void updateStatus(Long id, String status, boolean isClosed) {
        if (isClosed) {
            jdbc.update(
                "UPDATE accounts SET status = ?, closed_at = now(), updated_at = now(), version = version + 1 WHERE id = ?",
                status,
                id
            );
        } else {
            jdbc.update(
                "UPDATE accounts SET status = ?, updated_at = now(), version = version + 1 WHERE id = ?",
                status,
                id
            );
        }
    }
}

