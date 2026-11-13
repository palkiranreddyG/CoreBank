package com.corebank.ledger;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;

/**
 * Payload for deposit requests.
 */
public record DepositRequest(
    @NotNull(message = "Amount is required")
    BigDecimal amount,

    @Size(max = 200, message = "Description cannot exceed 200 characters")
    String description
) {}

