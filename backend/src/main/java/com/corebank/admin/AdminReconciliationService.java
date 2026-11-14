package com.corebank.admin;

import com.corebank.audit.AuditService;
import com.corebank.common.security.CurrentUser;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Administrative reconciliation service executing a single composite read-only SQL pass
 * over all accounts, transactions, and global balances.
 */
@Service
public class AdminReconciliationService {

    private final JdbcTemplate jdbc;
    private final AuditService auditService;
    private final ObjectMapper objectMapper;

    public AdminReconciliationService(JdbcTemplate jdbc, AuditService auditService, ObjectMapper objectMapper) {
        this.jdbc = jdbc;
        this.auditService = auditService;
        this.objectMapper = objectMapper;
    }

    @Transactional
    public ReconciliationResponse runReconciliation(CurrentUser currentUser) {
        String sql = """
            WITH account_check AS (
                SELECT
                    a.id,
                    a.account_number,
                    a.balance AS recorded_balance,
                    COALESCE(SUM(CASE le.direction WHEN 'CREDIT' THEN le.amount WHEN 'DEBIT' THEN -le.amount ELSE 0 END), 0) AS computed_balance
                FROM accounts a
                LEFT JOIN ledger_entries le ON le.account_id = a.id
                GROUP BY a.id, a.account_number, a.balance
            ),
            account_mismatches AS (
                SELECT id, account_number, recorded_balance, computed_balance
                FROM account_check
                WHERE recorded_balance <> computed_balance
            ),
            transaction_check AS (
                SELECT
                    t.id,
                    t.reference,
                    t.amount,
                    COALESCE(SUM(CASE WHEN le.direction = 'DEBIT' THEN le.amount ELSE 0 END), 0) AS debits_sum,
                    COALESCE(SUM(CASE WHEN le.direction = 'CREDIT' THEN le.amount ELSE 0 END), 0) AS credits_sum
                FROM transactions t
                LEFT JOIN ledger_entries le ON le.transaction_id = t.id
                GROUP BY t.id, t.reference, t.amount
            ),
            transaction_mismatches AS (
                SELECT id, reference, amount, debits_sum, credits_sum
                FROM transaction_check
                WHERE debits_sum <> credits_sum OR debits_sum <> amount
            ),
            global_check AS (
                SELECT COALESCE(SUM(balance), 0) AS global_sum, COUNT(*) AS accounts_count
                FROM accounts
            )
            SELECT
                (SELECT accounts_count FROM global_check) AS accounts_checked,
                (SELECT COUNT(*) FROM transactions) AS transactions_checked,
                (SELECT global_sum FROM global_check) AS global_sum,
                (SELECT COALESCE(json_agg(json_build_object(
                    'accountId', id,
                    'accountNumber', account_number,
                    'recordedBalance', recorded_balance,
                    'computedBalance', computed_balance
                )), '[]'::json) FROM account_mismatches) AS account_mismatches,
                (SELECT COALESCE(json_agg(json_build_object(
                    'transactionId', id,
                    'reference', reference,
                    'amount', amount,
                    'debitsSum', debits_sum,
                    'creditsSum', credits_sum
                )), '[]'::json) FROM transaction_mismatches) AS transaction_mismatches
        """;

        ReconciliationResponse response = jdbc.queryForObject(sql, (rs, rowNum) -> {
            long accountsChecked = rs.getLong("accounts_checked");
            long transactionsChecked = rs.getLong("transactions_checked");
            BigDecimal globalSum = rs.getBigDecimal("global_sum");
            String accountMismatchesJson = rs.getString("account_mismatches");
            String transactionMismatchesJson = rs.getString("transaction_mismatches");

            List<String> mismatches = new ArrayList<>();

            try {
                if (accountMismatchesJson != null && !accountMismatchesJson.isBlank()) {
                    JsonNode node = objectMapper.readTree(accountMismatchesJson);
                    if (node.isArray()) {
                        for (JsonNode item : node) {
                            mismatches.add(String.format(
                                "Account %s (%s) balance mismatch: recorded %s != computed %s",
                                item.get("accountId").asText(),
                                item.get("accountNumber").asText(),
                                item.get("recordedBalance").asText(),
                                item.get("computedBalance").asText()
                            ));
                        }
                    }
                }

                if (transactionMismatchesJson != null && !transactionMismatchesJson.isBlank()) {
                    JsonNode node = objectMapper.readTree(transactionMismatchesJson);
                    if (node.isArray()) {
                        for (JsonNode item : node) {
                            mismatches.add(String.format(
                                "Transaction %s (%s) unbalanced: debits=%s, credits=%s, amount=%s",
                                item.get("transactionId").asText(),
                                item.get("reference").asText(),
                                item.get("debitsSum").asText(),
                                item.get("creditsSum").asText(),
                                item.get("amount").asText()
                            ));
                        }
                    }
                }
            } catch (Exception e) {
                mismatches.add("Failed to parse mismatch details: " + e.getMessage());
            }

            if (globalSum != null && globalSum.compareTo(BigDecimal.ZERO) != 0) {
                mismatches.add(String.format(
                    "Global account balances sum mismatch: expected 0.00, actual %s",
                    globalSum.toPlainString()
                ));
            }

            String status = mismatches.isEmpty() ? "OK" : "MISMATCH";
            return new ReconciliationResponse(status, accountsChecked, transactionsChecked, mismatches);
        });

        if (response == null) {
            throw new IllegalStateException("Reconciliation query returned null");
        }

        auditService.record(
            currentUser != null ? currentUser.userId() : null,
            "RECONCILIATION_RUN",
            "SYSTEM",
            "RECONCILIATION",
            Map.of(
                "status", response.status(),
                "accountsChecked", response.accountsChecked(),
                "transactionsChecked", response.transactionsChecked(),
                "mismatchesCount", response.mismatches().size()
            )
        );

        return response;
    }
}
