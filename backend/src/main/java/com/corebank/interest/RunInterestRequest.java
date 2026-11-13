package com.corebank.interest;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;

/**
 * Request payload to trigger an administrative interest run for a specific calendar month.
 */
public record RunInterestRequest(
    @NotBlank(message = "Month is required")
    @Pattern(regexp = "^\\d{4}-(0[1-9]|1[0-2])$", message = "Month must be in yyyy-MM format")
    String month
) {}

