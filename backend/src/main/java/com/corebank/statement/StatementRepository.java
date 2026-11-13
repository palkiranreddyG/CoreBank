package com.corebank.statement;

import com.corebank.account.LuhnUtils;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;

/**
 * Data access repository for transaction history, mini-statements, and
 * window-computed running balance statements.
 */
@Repository
public class StatementRepository {

    private final JdbcTemplate jdbc;

    private final RowMapper<TransactionItemResponse> transactionItemRowMapper = (rs, rowNum) -> {
        String counterpartyRaw = rs.getString("counterparty_account_number");
        String counterparty = counterpartyRaw != null ? LuhnUtils.mask(counterpartyRaw) : null;
        return new TransactionItemResponse(
            rs.getLong("transaction_id"),
            rs.getString("reference"),
            rs.getString("type"),
            rs.getString("direction"),
            rs.getBigDecimal("amount"),
            rs.getBigDecimal("balance_after"),
            rs.getString("description"),
            counterparty,
            rs.getObject("posted_at", OffsetDateTime.class)
        );
    };

    private final RowMapper<StatementEntryResponse> statementEntryRowMapper = (rs, rowNum) -> {
        String direction = rs.getString("direction");
        BigDecimal amount = rs.getBigDecimal("amount");
        BigDecimal debit = "DEBIT".equalsIgnoreCase(direction) ? amount : BigDecimal.ZERO.setScale(2);
        BigDecimal credit = "CREDIT".equalsIgnoreCase(direction) ? amount : BigDecimal.ZERO.setScale(2);
        return new StatementEntryResponse(
            rs.getInt("line_number"),
            rs.getObject("posted_at", OffsetDateTime.class),
            rs.getString("reference"),
            rs.getString("description"),
            debit,
            credit,
            rs.getBigDecimal("running_balance")
        );
    };

    public StatementRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public List<TransactionItemResponse> findTransactions(
            Long accountId,
            OffsetDateTime fromTime,
            OffsetDateTime toTime,
            String type,
            String sortDirection,
            int limit,
            int offset) {

        StringBuilder sql = new StringBuilder("""
            SELECT
                le.transaction_id,
                t.reference,
                t.type,
                le.direction,
                le.amount,
                le.balance_after,
                t.description,
                le.posted_at,
                (
                    SELECT a2.account_number
                    FROM ledger_entries le2
                    JOIN accounts a2 ON a2.id = le2.account_id
                    WHERE le2.transaction_id = le.transaction_id
                      AND le2.account_id <> le.account_id
                    LIMIT 1
                ) AS counterparty_account_number
            FROM ledger_entries le
            JOIN transactions t ON t.id = le.transaction_id
            WHERE le.account_id = ?
        """);

        List<Object> params = new ArrayList<>();
        params.add(accountId);

        if (fromTime != null) {
            sql.append(" AND le.posted_at >= ?");
            params.add(fromTime);
        }
        if (toTime != null) {
            sql.append(" AND le.posted_at < ?");
            params.add(toTime);
        }
        if (type != null && !type.isBlank()) {
            sql.append(" AND t.type = ?");
            params.add(type.toUpperCase());
        }

        if ("asc".equalsIgnoreCase(sortDirection)) {
            sql.append(" ORDER BY le.posted_at ASC, le.entry_id ASC");
        } else {
            sql.append(" ORDER BY le.posted_at DESC, le.entry_id DESC");
        }

        sql.append(" LIMIT ? OFFSET ?");
        params.add(limit);
        params.add(offset);

        return jdbc.query(sql.toString(), transactionItemRowMapper, params.toArray());
    }

    public long countTransactions(
            Long accountId,
            OffsetDateTime fromTime,
            OffsetDateTime toTime,
            String type) {

        StringBuilder sql = new StringBuilder("""
            SELECT COUNT(*)
            FROM ledger_entries le
            JOIN transactions t ON t.id = le.transaction_id
            WHERE le.account_id = ?
        """);

        List<Object> params = new ArrayList<>();
        params.add(accountId);

        if (fromTime != null) {
            sql.append(" AND le.posted_at >= ?");
            params.add(fromTime);
        }
        if (toTime != null) {
            sql.append(" AND le.posted_at < ?");
            params.add(toTime);
        }
        if (type != null && !type.isBlank()) {
            sql.append(" AND t.type = ?");
            params.add(type.toUpperCase());
        }

        Long count = jdbc.queryForObject(sql.toString(), Long.class, params.toArray());
        return count != null ? count : 0L;
    }

    public List<TransactionItemResponse> getMiniStatement(Long accountId, int limit) {
        String sql = """
            SELECT
                le.transaction_id,
                t.reference,
                t.type,
                le.direction,
                le.amount,
                le.balance_after,
                t.description,
                le.posted_at,
                (
                    SELECT a2.account_number
                    FROM ledger_entries le2
                    JOIN accounts a2 ON a2.id = le2.account_id
                    WHERE le2.transaction_id = le.transaction_id
                      AND le2.account_id <> le.account_id
                    LIMIT 1
                ) AS counterparty_account_number
            FROM ledger_entries le
            JOIN transactions t ON t.id = le.transaction_id
            WHERE le.account_id = ?
            ORDER BY le.posted_at DESC, le.entry_id DESC
            LIMIT ?
        """;
        return jdbc.query(sql, transactionItemRowMapper, accountId, limit);
    }

    public record StatementSummary(
        BigDecimal openingBalance,
        BigDecimal totalDebits,
        BigDecimal totalCredits,
        long countInRange
    ) {}

    public StatementSummary getStatementSummary(
            Long accountId,
            OffsetDateTime fromTime,
            OffsetDateTime toTime) {

        String sql = """
            SELECT
                COALESCE(SUM(CASE WHEN le.posted_at < ? THEN (CASE le.direction WHEN 'CREDIT' THEN le.amount ELSE -le.amount END) ELSE 0 END), 0) AS opening_balance,
                COALESCE(SUM(CASE WHEN le.posted_at >= ? AND le.posted_at < ? AND le.direction = 'DEBIT' THEN le.amount ELSE 0 END), 0) AS total_debits,
                COALESCE(SUM(CASE WHEN le.posted_at >= ? AND le.posted_at < ? AND le.direction = 'CREDIT' THEN le.amount ELSE 0 END), 0) AS total_credits,
                COUNT(CASE WHEN le.posted_at >= ? AND le.posted_at < ? THEN 1 END) AS count_in_range
            FROM ledger_entries le
            WHERE le.account_id = ? AND le.posted_at < ?
        """;

        return jdbc.queryForObject(
            sql,
            (rs, rowNum) -> new StatementSummary(
                rs.getBigDecimal("opening_balance"),
                rs.getBigDecimal("total_debits"),
                rs.getBigDecimal("total_credits"),
                rs.getLong("count_in_range")
            ),
            fromTime,
            fromTime, toTime,
            fromTime, toTime,
            fromTime, toTime,
            accountId, toTime
        );
    }

    public List<StatementEntryResponse> getStatementEntries(
            Long accountId,
            OffsetDateTime fromTime,
            OffsetDateTime toTime,
            Integer limit,
            Integer offset) {

        StringBuilder sql = new StringBuilder("""
            WITH account_history AS (
                SELECT
                    le.entry_id,
                    le.account_id,
                    le.transaction_id,
                    le.direction,
                    le.amount,
                    le.posted_at,
                    t.reference,
                    t.description,
                    SUM(CASE le.direction WHEN 'CREDIT' THEN le.amount ELSE -le.amount END) OVER (
                        PARTITION BY le.account_id
                        ORDER BY le.posted_at, le.entry_id
                    ) AS running_balance,
                    ROW_NUMBER() OVER (
                        PARTITION BY le.account_id
                        ORDER BY le.posted_at, le.entry_id
                    ) AS line_number
                FROM ledger_entries le
                JOIN transactions t ON t.id = le.transaction_id
                WHERE le.account_id = ?
            )
            SELECT
                entry_id,
                posted_at,
                reference,
                description,
                direction,
                amount,
                running_balance,
                line_number
            FROM account_history
            WHERE posted_at >= ? AND posted_at < ?
            ORDER BY posted_at ASC, entry_id ASC
        """);

        List<Object> params = new ArrayList<>();
        params.add(accountId);
        params.add(fromTime);
        params.add(toTime);

        if (limit != null && offset != null) {
            sql.append(" LIMIT ? OFFSET ?");
            params.add(limit);
            params.add(offset);
        }

        return jdbc.query(sql.toString(), statementEntryRowMapper, params.toArray());
    }
}

