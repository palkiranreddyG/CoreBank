package com.corebank.admin;

import java.math.BigDecimal;

/**
 * Overall bank statistics for administrative dashboards.
 */
public record AdminStatsResponse(
    long totalCustomers,
    long activeAccounts,
    long frozenAccounts,
    long closedAccounts,
    BigDecimal totalCustomerBalance,
    long transactionsToday,
    long transactionsThisMonth,
    BigDecimal depositsToday,
    BigDecimal withdrawalsToday
) {
    public BigDecimal getDepositsTodayTotal() {
        return depositsToday;
    }

    public BigDecimal getWithdrawalsTodayTotal() {
        return withdrawalsToday;
    }
}

