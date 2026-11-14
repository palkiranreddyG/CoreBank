package com.corebank.admin;

import java.math.BigDecimal;

/**
 * Summary totals of monthly interest accruals.
 */
public record InterestReportTotals(
    long creditedCount,
    BigDecimal totalInterest,
    long skipped,
    long failed
) {
    public long getSkippedCount() {
        return skipped;
    }

    public long getFailedCount() {
        return failed;
    }
}

