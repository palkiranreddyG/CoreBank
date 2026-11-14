package com.corebank.admin;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * Data access repository for administrative queries, reports, and statistics.
 * Uses parameterized SQL strictly, adhering to financial audit and read-only standards.
 */
@Repository
public class AdminRepository {

    private final JdbcTemplate jdbc;
    private final ObjectMapper objectMapper;

    public AdminRepository(JdbcTemplate jdbc, ObjectMapper objectMapper) {
        this.jdbc = jdbc;
        this.objectMapper = objectMapper;
    }

    // =========================================================================
    // 1. CUSTOMERS
    // =========================================================================

    public long countCustomers(String q, String status) {
        StringBuilder sql = new StringBuilder("""
            SELECT count(*)
            FROM customers c
            JOIN users u ON u.id = c.user_id
            WHERE 1=1
        """);
        List<Object> params = new ArrayList<>();

        if (status != null && !status.isBlank()) {
            sql.append(" AND c.status = ?");
            params.add(status.trim().toUpperCase());
        }
        if (q != null && !q.isBlank()) {
            sql.append(" AND (LOWER(c.full_name) LIKE ? OR LOWER(u.email) LIKE ? OR c.phone LIKE ?)");
            String pattern = "%" + q.trim().toLowerCase() + "%";
            params.add(pattern);
            params.add(pattern);
            params.add("%" + q.trim() + "%");
        }

        Long count = jdbc.queryForObject(sql.toString(), Long.class, params.toArray());
        return count != null ? count : 0L;
    }

    public List<AdminCustomerItem> findCustomers(String q, String status, int limit, int offset) {
        StringBuilder sql = new StringBuilder("""
            SELECT
                c.id,
                c.full_name,
                u.email,
                c.phone,
                c.status,
                c.created_at,
                (SELECT count(*) FROM accounts a WHERE a.customer_id = c.id) AS account_count
            FROM customers c
            JOIN users u ON u.id = c.user_id
            WHERE 1=1
        """);
        List<Object> params = new ArrayList<>();

        if (status != null && !status.isBlank()) {
            sql.append(" AND c.status = ?");
            params.add(status.trim().toUpperCase());
        }
        if (q != null && !q.isBlank()) {
            sql.append(" AND (LOWER(c.full_name) LIKE ? OR LOWER(u.email) LIKE ? OR c.phone LIKE ?)");
            String pattern = "%" + q.trim().toLowerCase() + "%";
            params.add(pattern);
            params.add(pattern);
            params.add("%" + q.trim() + "%");
        }

        sql.append(" ORDER BY c.created_at DESC, c.id DESC LIMIT ? OFFSET ?");
        params.add(limit);
        params.add(offset);

        return jdbc.query(sql.toString(), (rs, rowNum) -> new AdminCustomerItem(
            rs.getLong("id"),
            rs.getString("full_name"),
            AdminMaskingUtils.maskEmail(rs.getString("email")),
            AdminMaskingUtils.maskPhone(rs.getString("phone")),
            rs.getString("status"),
            rs.getObject("created_at", OffsetDateTime.class),
            rs.getLong("account_count")
        ), params.toArray());
    }

    public record CustomerRaw(
        Long id,
        String fullName,
        String email,
        String phone,
        LocalDate dateOfBirth,
        String address,
        String status,
        OffsetDateTime createdAt,
        OffsetDateTime updatedAt
    ) {}

    public Optional<CustomerRaw> findCustomerById(Long id) {
        String sql = """
            SELECT
                c.id,
                c.full_name,
                u.email,
                c.phone,
                c.date_of_birth,
                c.address,
                c.status,
                c.created_at,
                c.updated_at
            FROM customers c
            JOIN users u ON u.id = c.user_id
            WHERE c.id = ?
        """;
        List<CustomerRaw> results = jdbc.query(sql, (rs, rowNum) -> new CustomerRaw(
            rs.getLong("id"),
            rs.getString("full_name"),
            rs.getString("email"),
            rs.getString("phone"),
            rs.getObject("date_of_birth", LocalDate.class),
            rs.getString("address"),
            rs.getString("status"),
            rs.getObject("created_at", OffsetDateTime.class),
            rs.getObject("updated_at", OffsetDateTime.class)
        ), id);

        return results.isEmpty() ? Optional.empty() : Optional.of(results.get(0));
    }

    public List<AdminCustomerAccountItem> findAccountsByCustomerId(Long customerId) {
        String sql = """
            SELECT
                id,
                account_number,
                kind,
                type,
                status,
                currency,
                balance,
                created_at,
                last_transaction_at
            FROM accounts
            WHERE customer_id = ?
            ORDER BY created_at DESC, id DESC
        """;
        return jdbc.query(sql, (rs, rowNum) -> new AdminCustomerAccountItem(
            rs.getLong("id"),
            rs.getString("account_number"),
            rs.getString("kind"),
            rs.getString("type"),
            rs.getString("status"),
            rs.getString("currency"),
            rs.getBigDecimal("balance"),
            rs.getObject("created_at", OffsetDateTime.class),
            rs.getObject("last_transaction_at", OffsetDateTime.class)
        ), customerId);
    }

    // =========================================================================
    // 2. ACCOUNTS
    // =========================================================================

    public long countAccounts(String q, String type, String status) {
        StringBuilder sql = new StringBuilder("""
            SELECT count(*)
            FROM accounts a
            LEFT JOIN customers c ON c.id = a.customer_id
            WHERE 1=1
        """);
        List<Object> params = new ArrayList<>();

        if (type != null && !type.isBlank()) {
            sql.append(" AND a.type = ?");
            params.add(type.trim().toUpperCase());
        }
        if (status != null && !status.isBlank()) {
            sql.append(" AND a.status = ?");
            params.add(status.trim().toUpperCase());
        }
        if (q != null && !q.isBlank()) {
            sql.append(" AND (a.account_number LIKE ? OR LOWER(c.full_name) LIKE ?)");
            params.add("%" + q.trim() + "%");
            params.add("%" + q.trim().toLowerCase() + "%");
        }

        Long count = jdbc.queryForObject(sql.toString(), Long.class, params.toArray());
        return count != null ? count : 0L;
    }

    public List<AdminAccountItem> findAccounts(String q, String type, String status, int limit, int offset) {
        StringBuilder sql = new StringBuilder("""
            SELECT
                a.id,
                a.account_number,
                c.full_name AS customer_name,
                a.kind,
                a.type,
                a.status,
                a.balance,
                a.created_at,
                a.last_transaction_at
            FROM accounts a
            LEFT JOIN customers c ON c.id = a.customer_id
            WHERE 1=1
        """);
        List<Object> params = new ArrayList<>();

        if (type != null && !type.isBlank()) {
            sql.append(" AND a.type = ?");
            params.add(type.trim().toUpperCase());
        }
        if (status != null && !status.isBlank()) {
            sql.append(" AND a.status = ?");
            params.add(status.trim().toUpperCase());
        }
        if (q != null && !q.isBlank()) {
            sql.append(" AND (a.account_number LIKE ? OR LOWER(c.full_name) LIKE ?)");
            params.add("%" + q.trim() + "%");
            params.add("%" + q.trim().toLowerCase() + "%");
        }

        sql.append(" ORDER BY a.created_at DESC, a.id DESC LIMIT ? OFFSET ?");
        params.add(limit);
        params.add(offset);

        return jdbc.query(sql.toString(), (rs, rowNum) -> new AdminAccountItem(
            rs.getLong("id"),
            rs.getString("account_number"),
            rs.getString("customer_name"),
            rs.getString("kind"),
            rs.getString("type"),
            rs.getString("status"),
            rs.getBigDecimal("balance"),
            rs.getObject("created_at", OffsetDateTime.class),
            rs.getObject("last_transaction_at", OffsetDateTime.class)
        ), params.toArray());
    }

    // =========================================================================
    // 3. TRANSACTIONS
    // =========================================================================

    public long countTransactions(OffsetDateTime from, OffsetDateTime to, String type, String accountNumber) {
        StringBuilder sql = new StringBuilder("""
            SELECT count(*)
            FROM transactions t
            WHERE 1=1
        """);
        List<Object> params = new ArrayList<>();

        if (from != null) {
            sql.append(" AND t.created_at >= ?");
            params.add(from);
        }
        if (to != null) {
            sql.append(" AND t.created_at < ?");
            params.add(to);
        }
        if (type != null && !type.isBlank()) {
            sql.append(" AND t.type = ?");
            params.add(type.trim().toUpperCase());
        }
        if (accountNumber != null && !accountNumber.isBlank()) {
            sql.append(" AND EXISTS (SELECT 1 FROM ledger_entries le JOIN accounts a ON a.id = le.account_id WHERE le.transaction_id = t.id AND a.account_number = ?)");
            params.add(accountNumber.trim());
        }

        Long count = jdbc.queryForObject(sql.toString(), Long.class, params.toArray());
        return count != null ? count : 0L;
    }

    public List<AdminTransactionItem> findTransactions(
            OffsetDateTime from,
            OffsetDateTime to,
            String type,
            String accountNumber,
            int limit,
            int offset) {

        StringBuilder sql = new StringBuilder("""
            SELECT
                t.id,
                t.reference,
                t.type,
                t.amount,
                t.created_at,
                (
                    SELECT a.account_number
                    FROM ledger_entries le
                    JOIN accounts a ON a.id = le.account_id
                    WHERE le.transaction_id = t.id AND le.direction = 'DEBIT'
                    LIMIT 1
                ) AS source_account_number,
                (
                    SELECT a.account_number
                    FROM ledger_entries le
                    JOIN accounts a ON a.id = le.account_id
                    WHERE le.transaction_id = t.id AND le.direction = 'CREDIT'
                    LIMIT 1
                ) AS destination_account_number
            FROM transactions t
            WHERE 1=1
        """);
        List<Object> params = new ArrayList<>();

        if (from != null) {
            sql.append(" AND t.created_at >= ?");
            params.add(from);
        }
        if (to != null) {
            sql.append(" AND t.created_at < ?");
            params.add(to);
        }
        if (type != null && !type.isBlank()) {
            sql.append(" AND t.type = ?");
            params.add(type.trim().toUpperCase());
        }
        if (accountNumber != null && !accountNumber.isBlank()) {
            sql.append(" AND EXISTS (SELECT 1 FROM ledger_entries le JOIN accounts a ON a.id = le.account_id WHERE le.transaction_id = t.id AND a.account_number = ?)");
            params.add(accountNumber.trim());
        }

        sql.append(" ORDER BY t.created_at DESC, t.id DESC LIMIT ? OFFSET ?");
        params.add(limit);
        params.add(offset);

        return jdbc.query(sql.toString(), (rs, rowNum) -> {
            String srcRaw = rs.getString("source_account_number");
            String dstRaw = rs.getString("destination_account_number");
            return new AdminTransactionItem(
                rs.getLong("id"),
                rs.getString("reference"),
                rs.getString("type"),
                rs.getBigDecimal("amount"),
                rs.getObject("created_at", OffsetDateTime.class),
                srcRaw != null ? AdminMaskingUtils.maskAccount(srcRaw) : null,
                dstRaw != null ? AdminMaskingUtils.maskAccount(dstRaw) : null
            );
        }, params.toArray());
    }

    // =========================================================================
    // 4. MONTHLY SUMMARY REPORT
    // =========================================================================

    public List<MonthlySummaryItem> getMonthlySummary(int year) {
        ZoneId zone = AdminDateUtils.BUSINESS_ZONE;
        OffsetDateTime startOfYear = ZonedDateTime.of(year, 1, 1, 0, 0, 0, 0, zone).toOffsetDateTime();
        OffsetDateTime startOfNextYear = ZonedDateTime.of(year + 1, 1, 1, 0, 0, 0, 0, zone).toOffsetDateTime();

        String sql = """
            SELECT
                EXTRACT(MONTH FROM t.created_at AT TIME ZONE 'Asia/Kolkata')::int AS month_num,
                COUNT(CASE WHEN t.type = 'DEPOSIT' THEN 1 END) AS deposit_count,
                COALESCE(SUM(CASE WHEN t.type = 'DEPOSIT' THEN t.amount ELSE 0 END), 0) AS deposit_total,
                COUNT(CASE WHEN t.type = 'WITHDRAWAL' THEN 1 END) AS withdrawal_count,
                COALESCE(SUM(CASE WHEN t.type = 'WITHDRAWAL' THEN t.amount ELSE 0 END), 0) AS withdrawal_total,
                COUNT(CASE WHEN t.type = 'TRANSFER' THEN 1 END) AS transfer_count,
                COALESCE(SUM(CASE WHEN t.type = 'TRANSFER' THEN t.amount ELSE 0 END), 0) AS transfer_total,
                COALESCE(SUM(CASE WHEN t.type = 'INTEREST' THEN t.amount ELSE 0 END), 0) AS interest_total,
                COUNT(CASE WHEN t.type = 'INTEREST' THEN 1 END) AS interest_count
            FROM transactions t
            WHERE t.created_at >= ? AND t.created_at < ?
            GROUP BY EXTRACT(MONTH FROM t.created_at AT TIME ZONE 'Asia/Kolkata')
            ORDER BY month_num ASC
        """;

        Map<Integer, MonthlySummaryItem> map = new HashMap<>();
        jdbc.query(sql, (rs, rowNum) -> {
            int monthNum = rs.getInt("month_num");
            MonthlySummaryItem item = new MonthlySummaryItem(
                monthNum,
                rs.getLong("deposit_count"),
                rs.getBigDecimal("deposit_total").setScale(2),
                rs.getLong("withdrawal_count"),
                rs.getBigDecimal("withdrawal_total").setScale(2),
                rs.getLong("transfer_count"),
                rs.getBigDecimal("transfer_total").setScale(2),
                rs.getBigDecimal("interest_total").setScale(2),
                rs.getLong("interest_count")
            );
            map.put(monthNum, item);
            return item;
        }, startOfYear, startOfNextYear);

        List<MonthlySummaryItem> result = new ArrayList<>();
        for (int m = 1; m <= 12; m++) {
            if (map.containsKey(m)) {
                result.add(map.get(m));
            } else {
                result.add(new MonthlySummaryItem(
                    m,
                    0L,
                    BigDecimal.ZERO.setScale(2),
                    0L,
                    BigDecimal.ZERO.setScale(2),
                    0L,
                    BigDecimal.ZERO.setScale(2),
                    BigDecimal.ZERO.setScale(2),
                    0L
                ));
            }
        }
        return result;
    }

    // =========================================================================
    // 5. STATS
    // =========================================================================

    public AdminStatsResponse getStats() {
        String accountsSql = """
            SELECT
                (SELECT count(*) FROM customers) AS total_customers,
                COUNT(CASE WHEN kind = 'CUSTOMER' AND status = 'ACTIVE' THEN 1 END) AS active_accounts,
                COUNT(CASE WHEN kind = 'CUSTOMER' AND status = 'FROZEN' THEN 1 END) AS frozen_accounts,
                COUNT(CASE WHEN kind = 'CUSTOMER' AND status = 'CLOSED' THEN 1 END) AS closed_accounts,
                COALESCE(SUM(CASE WHEN kind = 'CUSTOMER' THEN balance ELSE 0 END), 0) AS total_customer_balance
            FROM accounts
        """;

        var accountsRow = jdbc.queryForMap(accountsSql);
        long totalCustomers = ((Number) accountsRow.get("total_customers")).longValue();
        long activeAccounts = ((Number) accountsRow.get("active_accounts")).longValue();
        long frozenAccounts = ((Number) accountsRow.get("frozen_accounts")).longValue();
        long closedAccounts = ((Number) accountsRow.get("closed_accounts")).longValue();
        BigDecimal totalCustomerBalance = (BigDecimal) accountsRow.get("total_customer_balance");

        ZoneId zone = AdminDateUtils.BUSINESS_ZONE;
        ZonedDateTime now = ZonedDateTime.now(zone);
        OffsetDateTime startOfToday = now.toLocalDate().atStartOfDay(zone).toOffsetDateTime();
        OffsetDateTime startOfTomorrow = now.toLocalDate().plusDays(1).atStartOfDay(zone).toOffsetDateTime();
        OffsetDateTime startOfMonth = now.toLocalDate().withDayOfMonth(1).atStartOfDay(zone).toOffsetDateTime();
        OffsetDateTime startOfNextMonth = now.toLocalDate().withDayOfMonth(1).plusMonths(1).atStartOfDay(zone).toOffsetDateTime();

        String txSql = """
            SELECT
                COUNT(CASE WHEN created_at >= ? AND created_at < ? THEN 1 END) AS txns_today,
                COUNT(CASE WHEN created_at >= ? AND created_at < ? THEN 1 END) AS txns_month,
                COALESCE(SUM(CASE WHEN created_at >= ? AND created_at < ? AND type = 'DEPOSIT' THEN amount ELSE 0 END), 0) AS deposits_today,
                COALESCE(SUM(CASE WHEN created_at >= ? AND created_at < ? AND type = 'WITHDRAWAL' THEN amount ELSE 0 END), 0) AS withdrawals_today
            FROM transactions
        """;

        var txRow = jdbc.queryForMap(
            txSql,
            startOfToday, startOfTomorrow,
            startOfMonth, startOfNextMonth,
            startOfToday, startOfTomorrow,
            startOfToday, startOfTomorrow
        );

        long txnsToday = ((Number) txRow.get("txns_today")).longValue();
        long txnsMonth = ((Number) txRow.get("txns_month")).longValue();
        BigDecimal depositsToday = ((BigDecimal) txRow.get("deposits_today")).setScale(2);
        BigDecimal withdrawalsToday = ((BigDecimal) txRow.get("withdrawals_today")).setScale(2);

        return new AdminStatsResponse(
            totalCustomers,
            activeAccounts,
            frozenAccounts,
            closedAccounts,
            totalCustomerBalance != null ? totalCustomerBalance.setScale(2) : BigDecimal.ZERO.setScale(2),
            txnsToday,
            txnsMonth,
            depositsToday,
            withdrawalsToday
        );
    }

    // =========================================================================
    // 6. TOP ACCOUNTS
    // =========================================================================

    public List<TopAccountItem> getTopAccounts(int limit, OffsetDateTime from, OffsetDateTime to) {
        StringBuilder sql = new StringBuilder("""
            WITH account_volumes AS (
                SELECT
                    a.id AS account_id,
                    a.account_number,
                    c.full_name AS customer_name,
                    COALESCE(SUM(le.amount), 0) AS volume,
                    COUNT(le.entry_id) AS entry_count
                FROM accounts a
                JOIN customers c ON c.id = a.customer_id
                JOIN ledger_entries le ON le.account_id = a.id
                WHERE a.kind = 'CUSTOMER'
        """);
        List<Object> params = new ArrayList<>();

        if (from != null) {
            sql.append(" AND le.posted_at >= ?");
            params.add(from);
        }
        if (to != null) {
            sql.append(" AND le.posted_at < ?");
            params.add(to);
        }

        sql.append("""
                GROUP BY a.id, a.account_number, c.full_name
            ),
            ranked AS (
                SELECT
                    account_id,
                    account_number,
                    customer_name,
                    volume,
                    entry_count,
                    RANK() OVER (ORDER BY volume DESC) AS rank
                FROM account_volumes
            )
            SELECT rank, account_id, account_number, customer_name, volume, entry_count
            FROM ranked
            ORDER BY rank ASC, volume DESC, account_id ASC
            LIMIT ?
        """);
        params.add(limit);

        return jdbc.query(sql.toString(), (rs, rowNum) -> new TopAccountItem(
            rs.getInt("rank"),
            rs.getLong("account_id"),
            AdminMaskingUtils.maskAccount(rs.getString("account_number")),
            rs.getString("customer_name"),
            rs.getBigDecimal("volume").setScale(2),
            rs.getLong("entry_count")
        ), params.toArray());
    }

    // =========================================================================
    // 7. INTEREST REPORT
    // =========================================================================

    public InterestReportResponse getInterestReport(YearMonth month) {
        LocalDate periodStart = month.atDay(1);

        String itemsSql = """
            SELECT
                ia.id,
                ia.account_id,
                a.account_number,
                ia.average_daily_balance,
                ia.annual_rate,
                ia.interest_amount,
                ia.status,
                ia.failure_reason
            FROM interest_accruals ia
            JOIN accounts a ON a.id = ia.account_id
            WHERE ia.period_start = ?
            ORDER BY ia.id ASC
        """;

        List<InterestReportItem> items = jdbc.query(itemsSql, (rs, rowNum) -> new InterestReportItem(
            rs.getLong("id"),
            rs.getLong("account_id"),
            AdminMaskingUtils.maskAccount(rs.getString("account_number")),
            rs.getBigDecimal("average_daily_balance").setScale(2),
            rs.getBigDecimal("annual_rate"),
            rs.getBigDecimal("interest_amount").setScale(2),
            rs.getString("status"),
            rs.getString("failure_reason")
        ), periodStart);

        String totalsSql = """
            SELECT
                COUNT(CASE WHEN status = 'CREDITED' THEN 1 END) AS credited_count,
                COALESCE(SUM(CASE WHEN status = 'CREDITED' THEN interest_amount ELSE 0 END), 0) AS total_interest,
                COUNT(CASE WHEN status = 'SKIPPED' THEN 1 END) AS skipped_count,
                COUNT(CASE WHEN status = 'FAILED' THEN 1 END) AS failed_count
            FROM interest_accruals
            WHERE period_start = ?
        """;

        var totalsRow = jdbc.queryForMap(totalsSql, periodStart);
        long creditedCount = ((Number) totalsRow.get("credited_count")).longValue();
        BigDecimal totalInterest = ((BigDecimal) totalsRow.get("total_interest")).setScale(2);
        long skipped = ((Number) totalsRow.get("skipped_count")).longValue();
        long failed = ((Number) totalsRow.get("failed_count")).longValue();

        InterestReportTotals totals = new InterestReportTotals(creditedCount, totalInterest, skipped, failed);

        return new InterestReportResponse(
            month.toString(),
            items,
            creditedCount,
            totalInterest,
            skipped,
            failed,
            totals
        );
    }

    // =========================================================================
    // 8. AUDIT LOGS
    // =========================================================================

    public long countAuditLogs(Long actorUserId, String action, OffsetDateTime from, OffsetDateTime to) {
        StringBuilder sql = new StringBuilder("""
            SELECT count(*)
            FROM audit_logs
            WHERE 1=1
        """);
        List<Object> params = new ArrayList<>();

        if (actorUserId != null) {
            sql.append(" AND actor_user_id = ?");
            params.add(actorUserId);
        }
        if (action != null && !action.isBlank()) {
            sql.append(" AND LOWER(action) = LOWER(?)");
            params.add(action.trim());
        }
        if (from != null) {
            sql.append(" AND created_at >= ?");
            params.add(from);
        }
        if (to != null) {
            sql.append(" AND created_at < ?");
            params.add(to);
        }

        Long count = jdbc.queryForObject(sql.toString(), Long.class, params.toArray());
        return count != null ? count : 0L;
    }

    public List<AdminAuditItem> findAuditLogs(
            Long actorUserId,
            String action,
            OffsetDateTime from,
            OffsetDateTime to,
            int limit,
            int offset) {

        StringBuilder sql = new StringBuilder("""
            SELECT
                id,
                actor_user_id,
                action,
                entity_type,
                entity_id,
                details::text AS details_json,
                correlation_id,
                created_at
            FROM audit_logs
            WHERE 1=1
        """);
        List<Object> params = new ArrayList<>();

        if (actorUserId != null) {
            sql.append(" AND actor_user_id = ?");
            params.add(actorUserId);
        }
        if (action != null && !action.isBlank()) {
            sql.append(" AND LOWER(action) = LOWER(?)");
            params.add(action.trim());
        }
        if (from != null) {
            sql.append(" AND created_at >= ?");
            params.add(from);
        }
        if (to != null) {
            sql.append(" AND created_at < ?");
            params.add(to);
        }

        sql.append(" ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?");
        params.add(limit);
        params.add(offset);

        return jdbc.query(sql.toString(), (rs, rowNum) -> {
            String detailsJson = rs.getString("details_json");
            JsonNode detailsNode = null;
            if (detailsJson != null && !detailsJson.isBlank()) {
                try {
                    detailsNode = objectMapper.readTree(detailsJson);
                } catch (Exception ignored) {}
            }
            return new AdminAuditItem(
                rs.getLong("id"),
                rs.getObject("actor_user_id", Long.class),
                rs.getString("action"),
                rs.getString("entity_type"),
                rs.getString("entity_id"),
                detailsNode,
                rs.getString("correlation_id"),
                rs.getObject("created_at", OffsetDateTime.class)
            );
        }, params.toArray());
    }
}

