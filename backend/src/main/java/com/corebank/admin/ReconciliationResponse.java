package com.corebank.admin;

import java.util.List;

/**
 * Audit and reconciliation report across all accounts and double-entry transactions.
 */
public record ReconciliationResponse(
    String status,
    long accountsChecked,
    long transactionsChecked,
    List<String> mismatches
) {}

