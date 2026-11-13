package com.corebank.interest;

import java.math.BigDecimal;
import java.time.LocalDate;

/**
 * Response body for an interest configuration entry.
 */
public record InterestConfigResponse(
    Long id,
    BigDecimal annualRate,
    LocalDate effectiveFrom,
    String createdAt
) {}

