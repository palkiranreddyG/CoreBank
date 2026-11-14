package com.corebank.admin;

import java.math.BigDecimal;

/**
 * Individual interest accrual entry for an account with masked account number.
 */
public record InterestReportItem(
    Long id,
    Long accountId,
    String account,
    BigDecimal averageDailyBalance,
    BigDecimal rate,
    BigDecimal interestAmount,
    String status,
    String failureReason
) {
    public String getAccountNumber() {
        return account;
    }
}

