package com.corebank.admin;

import java.math.BigDecimal;

/**
 * Monthly financial volume and transaction count summary item.
 */
public record MonthlySummaryItem(
    int month,
    long depositCount,
    BigDecimal depositTotal,
    long withdrawalCount,
    BigDecimal withdrawalTotal,
    long transferCount,
    BigDecimal transferTotal,
    BigDecimal interestTotal,
    long interestCount
) {}

