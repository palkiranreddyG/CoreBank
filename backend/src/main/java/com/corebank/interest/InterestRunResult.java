package com.corebank.interest;

import java.math.BigDecimal;

/**
 * Summary result returned after executing an interest run for a given month.
 */
public record InterestRunResult(
    int processed,
    int credited,
    int skipped,
    int failed,
    BigDecimal totalInterest
) {}

