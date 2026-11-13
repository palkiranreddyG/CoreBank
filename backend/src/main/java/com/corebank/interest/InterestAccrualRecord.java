package com.corebank.interest;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.OffsetDateTime;

/**
 * Domain record mirroring the interest_accruals table.
 */
public record InterestAccrualRecord(
    Long id,
    Long accountId,
    LocalDate periodStart,
    LocalDate periodEnd,
    BigDecimal averageDailyBalance,
    BigDecimal annualRate,
    BigDecimal interestAmount,
    Long transactionId,
    String status,
    String failureReason,
    OffsetDateTime createdAt
) {}

