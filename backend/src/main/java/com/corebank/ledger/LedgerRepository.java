package com.corebank.ledger;

import com.corebank.account.AccountRecord;
import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.Optional;

/**
 * Data access layer for ledger entries, transactions, row-level locking, and idempotency records.
 */
@Repository
public class LedgerRepository {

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

    private final RowMapper<IdempotencyRecord> idempotencyRowMapper = (rs, rowNum) -> new IdempotencyRecord(
        rs.getLong("id"),
        rs.getObject("user_id") != null ? rs.getLong("user_id") : null,
        rs.getString("idempotency_key"),
        rs.getString("request_hash"),
        rs.getString("status"),
        rs.getObject("transaction_id") != null ? rs.getLong("transaction_id") : null,
        rs.getObject("response_status") != null ? rs.getInt("response_status") : null,
        rs.getString("response_body"),
        rs.getObject("created_at", OffsetDateTime.class),
        rs.getObject("expires_at", OffsetDateTime.class)
    );

    public LedgerRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public void setLockTimeout(String timeout) {
        jdbc.execute("SET LOCAL lock_timeout = '" + timeout + "'");
    }

    public Optional<AccountRecord> findAccountByIdForUpdate(Long accountId) {
        try {
            return Optional.ofNullable(jdbc.queryForObject(
                "SELECT id, account_number, customer_id, kind, type, status, currency, balance, version, " +
                "created_at, updated_at, last_transaction_at, closed_at FROM accounts WHERE id = ? FOR UPDATE",
                accountRowMapper,
                accountId
            ));
        } catch (EmptyResultDataAccessException e) {
            return Optional.empty();
        }
    }

    public Optional<AccountRecord> findSystemAccountByNumber(String accountNumber) {
        try {
            return Optional.ofNullable(jdbc.queryForObject(
                "SELECT id, account_number, customer_id, kind, type, status, currency, balance, version, " +
                "created_at, updated_at, last_transaction_at, closed_at FROM accounts " +
                "WHERE account_number = ? AND kind = 'SYSTEM'",
                accountRowMapper,
                accountNumber
            ));
        } catch (EmptyResultDataAccessException e) {
            return Optional.empty();
        }
    }

    public BigDecimal getDailyWithdrawalSum(Long accountId, OffsetDateTime startOfDay) {
        BigDecimal sum = jdbc.queryForObject(
            "SELECT COALESCE(SUM(amount), 0) FROM ledger_entries " +
            "WHERE account_id = ? AND direction = 'DEBIT' AND posted_at >= ?",
            BigDecimal.class,
            accountId,
            startOfDay
        );
        return sum != null ? sum : BigDecimal.ZERO;
    }

    public BigDecimal getDailyTransferSum(Long accountId, OffsetDateTime startOfDay) {
        BigDecimal sum = jdbc.queryForObject(
            "SELECT COALESCE(SUM(le.amount), 0) FROM ledger_entries le " +
            "JOIN transactions t ON t.id = le.transaction_id " +
            "WHERE le.account_id = ? AND le.direction = 'DEBIT' AND t.type = 'TRANSFER' AND le.posted_at >= ?",
            BigDecimal.class,
            accountId,
            startOfDay
        );
        return sum != null ? sum : BigDecimal.ZERO;
    }

    public Long createTransaction(
            String reference,
            String type,
            BigDecimal amount,
            String description,
            Long initiatedBy) {
        return jdbc.queryForObject(
            "INSERT INTO transactions (reference, type, status, amount, description, initiated_by, created_at) " +
            "VALUES (?, ?, 'POSTED', ?, ?, ?, now()) RETURNING id",
            Long.class,
            reference,
            type,
            amount,
            description,
            initiatedBy
        );
    }

    public Long createLedgerEntry(
            Long transactionId,
            Long accountId,
            String direction,
            BigDecimal amount,
            BigDecimal balanceAfter) {
        return jdbc.queryForObject(
            "INSERT INTO ledger_entries (transaction_id, account_id, direction, amount, balance_after, posted_at) " +
            "VALUES (?, ?, ?, ?, ?, now()) RETURNING entry_id",
            Long.class,
            transactionId,
            accountId,
            direction,
            amount,
            balanceAfter
        );
    }

    public void updateAccountBalance(Long accountId, BigDecimal newBalance) {
        jdbc.update(
            "UPDATE accounts SET balance = ?, last_transaction_at = now(), updated_at = now(), version = version + 1 " +
            "WHERE id = ?",
            newBalance,
            accountId
        );
    }

    public Optional<IdempotencyRecord> findIdempotencyRecordForUpdate(Long userId, String idempotencyKey) {
        try {
            return Optional.ofNullable(jdbc.queryForObject(
                "SELECT id, user_id, idempotency_key, request_hash, status, transaction_id, response_status, " +
                "response_body::text, created_at, expires_at FROM idempotency_records " +
                "WHERE user_id = ? AND idempotency_key = ? FOR UPDATE",
                idempotencyRowMapper,
                userId,
                idempotencyKey
            ));
        } catch (EmptyResultDataAccessException e) {
            return Optional.empty();
        }
    }

    public boolean insertIdempotencyInProgress(
            Long userId,
            String idempotencyKey,
            String requestHash,
            OffsetDateTime expiresAt) {
        int inserted = jdbc.update(
            "INSERT INTO idempotency_records (user_id, idempotency_key, request_hash, status, created_at, expires_at) " +
            "VALUES (?, ?, ?, 'IN_PROGRESS', now(), ?) " +
            "ON CONFLICT (user_id, idempotency_key) DO NOTHING",
            userId,
            idempotencyKey,
            requestHash,
            expiresAt
        );
        return inserted > 0;
    }

    public void updateIdempotencyCompleted(
            Long userId,
            String idempotencyKey,
            Long transactionId,
            int responseStatus,
            String responseBodyJson) {
        jdbc.update(
            "UPDATE idempotency_records SET status = 'COMPLETED', transaction_id = ?, response_status = ?, " +
            "response_body = ?::jsonb WHERE user_id = ? AND idempotency_key = ?",
            transactionId,
            responseStatus,
            responseBodyJson,
            userId,
            idempotencyKey
        );
    }

    public boolean existsBranchOperationByTypeAndReceipt(String operationType, String receiptReference) {
        Integer count = jdbc.queryForObject(
            "SELECT COUNT(*) FROM branch_operations WHERE operation_type = ? AND receipt_reference = ?",
            Integer.class,
            operationType,
            receiptReference
        );
        return count != null && count > 0;
    }

    public Long insertBranchOperation(
            Long transactionId,
            Long accountId,
            String operationType,
            String paymentMethod,
            String receiptReference,
            String remarks,
            Long performedBy) {
        return jdbc.queryForObject(
            "INSERT INTO branch_operations (transaction_id, account_id, operation_type, payment_method, " +
            "receipt_reference, remarks, performed_by, created_at) " +
            "VALUES (?, ?, ?, ?, ?, ?, ?, now()) RETURNING id",
            Long.class,
            transactionId,
            accountId,
            operationType,
            paymentMethod,
            receiptReference,
            remarks,
            performedBy
        );
    }
}

