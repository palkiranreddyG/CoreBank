package com.corebank.interest;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;

import java.math.BigDecimal;
import java.time.LocalDate;

/**
 * Request payload to create a new interest configuration.
 */
public record SetInterestConfigRequest(
    @NotNull(message = "Annual rate is required")
    @DecimalMin(value = "0.0000", message = "Annual rate must be at least 0")
    @DecimalMax(value = "100.0000", message = "Annual rate cannot exceed 100")
    BigDecimal annualRate,

    @NotNull(message = "Effective from date is required")
    LocalDate effectiveFrom
) {}

