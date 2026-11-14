package com.corebank.admin;

import java.math.BigDecimal;
import java.util.List;

/**
 * Report response for monthly interest accruals including individual records and totals.
 */
public record InterestReportResponse(
    String month,
    List<InterestReportItem> accruals,
    long creditedCount,
    BigDecimal totalInterest,
    long skipped,
    long failed,
    InterestReportTotals totals
) {
    public List<InterestReportItem> getItems() {
        return accruals;
    }

    public long getSkippedCount() {
        return skipped;
    }

    public long getFailedCount() {
        return failed;
    }
}

