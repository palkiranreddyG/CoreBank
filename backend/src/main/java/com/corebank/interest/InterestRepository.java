package com.corebank.interest;

import com.corebank.account.AccountRecord;
import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Optional;

/**
 * Data access layer for interest configurations and interest accruals.
 */
@Repository
public class InterestRepository {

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

    private final RowMapper<InterestAccrualRecord> accrualRowMapper = (rs, rowNum) -> new InterestAccrualRecord(
        rs.getLong("id"),
        rs.getLong("account_id"),
        rs.getDate("period_start").toLocalDate(),
        rs.getDate("period_end").toLocalDate(),
        rs.getBigDecimal("average_daily_balance"),
        rs.getBigDecimal("annual_rate"),
        rs.getBigDecimal("interest_amount"),
        rs.getObject("transaction_id") != null ? rs.getLong("transaction_id") : null,
        rs.getString("status"),
        rs.getString("failure_reason"),
        rs.getObject("created_at", OffsetDateTime.class)
    );

    private final RowMapper<InterestConfigResponse> configRowMapper = (rs, rowNum) -> new InterestConfigResponse(
        rs.getLong("id"),
        rs.getBigDecimal("annual_rate"),
        rs.getDate("effective_from").toLocalDate(),
        rs.getObject("created_at", OffsetDateTime.class) != null
            ? rs.getObject("created_at", OffsetDateTime.class).format(DateTimeFormatter.ISO_OFFSET_DATE_TIME)
            : null
    );

    public record EntrySnapshot(
        Long entryId,
        BigDecimal balanceAfter,
        OffsetDateTime postedAt
    ) {}

    private final RowMapper<EntrySnapshot> entrySnapshotRowMapper = (rs, rowNum) -> new EntrySnapshot(
        rs.getLong("entry_id"),
        rs.getBigDecimal("balance_after"),
        rs.getObject("posted_at", OffsetDateTime.class)
    );

    public InterestRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public Optional<BigDecimal> findLatestRate(LocalDate periodStart) {
        try {
            return Optional.ofNullable(jdbc.queryForObject(
                "SELECT annual_rate FROM interest_configurations " +
                "WHERE effective_from <= ? ORDER BY effective_from DESC LIMIT 1",
                BigDecimal.class,
                periodStart
            ));
        } catch (EmptyResultDataAccessException e) {
            return Optional.empty();
        }
    }

    public List<InterestConfigResponse> findAllConfigurations() {
        return jdbc.query(
            "SELECT id, annual_rate, effective_from, created_at " +
            "FROM interest_configurations ORDER BY effective_from DESC",
            configRowMapper
        );
    }

    public boolean existsConfigurationForEffectiveDate(LocalDate effectiveFrom) {
        Integer count = jdbc.queryForObject(
            "SELECT COUNT(*) FROM interest_configurations WHERE effective_from = ?",
            Integer.class,
            effectiveFrom
        );
        return count != null && count > 0;
    }

    public Long createConfiguration(BigDecimal annualRate, LocalDate effectiveFrom, Long createdBy) {
        return jdbc.queryForObject(
            "INSERT INTO interest_configurations (annual_rate, effective_from, created_by, created_at) " +
            "VALUES (?, ?, ?, now()) RETURNING id",
            Long.class,
            annualRate,
            effectiveFrom,
            createdBy
        );
    }

    public List<AccountRecord> findCustomerAccounts() {
        return jdbc.query(
            "SELECT id, account_number, customer_id, kind, type, status, currency, balance, version, " +
            "created_at, updated_at, last_transaction_at, closed_at FROM accounts " +
            "WHERE kind = 'CUSTOMER' ORDER BY id ASC",
            accountRowMapper
        );
    }

    public Optional<InterestAccrualRecord> findAccrual(Long accountId, LocalDate periodStart) {
        try {
            return Optional.ofNullable(jdbc.queryForObject(
                "SELECT id, account_id, period_start, period_end, average_daily_balance, annual_rate, " +
                "interest_amount, transaction_id, status, failure_reason, created_at " +
                "FROM interest_accruals WHERE account_id = ? AND period_start = ?",
                accrualRowMapper,
                accountId,
                periodStart
            ));
        } catch (EmptyResultDataAccessException e) {
            return Optional.empty();
        }
    }

    public Optional<BigDecimal> findBalanceBefore(Long accountId, OffsetDateTime periodStartInstant) {
        try {
            return Optional.ofNullable(jdbc.queryForObject(
                "SELECT balance_after FROM ledger_entries " +
                "WHERE account_id = ? AND posted_at < ? " +
                "ORDER BY posted_at DESC, entry_id DESC LIMIT 1",
                BigDecimal.class,
                accountId,
                periodStartInstant
            ));
        } catch (EmptyResultDataAccessException e) {
            return Optional.empty();
        }
    }

    public List<EntrySnapshot> findPeriodLedgerEntries(
            Long accountId,
            OffsetDateTime periodStartInstant,
            OffsetDateTime periodEndInstant) {
        return jdbc.query(
            "SELECT entry_id, balance_after, posted_at FROM ledger_entries " +
            "WHERE account_id = ? AND posted_at >= ? AND posted_at < ? " +
            "ORDER BY posted_at ASC, entry_id ASC",
            entrySnapshotRowMapper,
            accountId,
            periodStartInstant,
            periodEndInstant
        );
    }

    public Long insertAccrual(
            Long accountId,
            LocalDate periodStart,
            LocalDate periodEnd,
            BigDecimal adb,
            BigDecimal annualRate,
            BigDecimal interestAmount,
            Long transactionId,
            String status,
            String failureReason) {
        return jdbc.queryForObject(
            "INSERT INTO interest_accruals (account_id, period_start, period_end, average_daily_balance, " +
            "annual_rate, interest_amount, transaction_id, status, failure_reason, created_at) " +
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, now()) RETURNING id",
            Long.class,
            accountId,
            periodStart,
            periodEnd,
            adb,
            annualRate,
            interestAmount,
            transactionId,
            status,
            failureReason
        );
    }

    public void updateAccrual(
            Long accrualId,
            BigDecimal adb,
            BigDecimal annualRate,
            BigDecimal interestAmount,
            Long transactionId,
            String status,
            String failureReason) {
        jdbc.update(
            "UPDATE interest_accruals SET average_daily_balance = ?, annual_rate = ?, " +
            "interest_amount = ?, transaction_id = ?, status = ?, failure_reason = ? " +
            "WHERE id = ?",
            adb,
            annualRate,
            interestAmount,
            transactionId,
            status,
            failureReason,
            accrualId
        );
    }

    public void upsertFailedAccrual(
            Long accountId,
            LocalDate periodStart,
            LocalDate periodEnd,
            BigDecimal annualRate,
            String failureReason) {
        jdbc.update(
            "INSERT INTO interest_accruals (account_id, period_start, period_end, average_daily_balance, " +
            "annual_rate, interest_amount, transaction_id, status, failure_reason, created_at) " +
            "VALUES (?, ?, ?, 0.00, ?, 0.00, NULL, 'FAILED', ?, now()) " +
            "ON CONFLICT (account_id, period_start) " +
            "DO UPDATE SET status = 'FAILED', failure_reason = EXCLUDED.failure_reason " +
            "WHERE interest_accruals.status != 'CREDITED'",
            accountId,
            periodStart,
            periodEnd,
            annualRate != null ? annualRate : BigDecimal.ZERO,
            failureReason
        );
    }
}

