package com.corebank.ledger;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;

/**
 * Request payload for employee-initiated branch deposit and withdrawal operations.
 */
public record BranchOperationRequest(
    @NotNull(message = "Amount is required")
    BigDecimal amount,

    @NotBlank(message = "paymentMethod is required")
    String paymentMethod,

    @NotBlank(message = "receiptReference is required")
    @Size(min = 3, max = 40, message = "receiptReference must be between 3 and 40 characters")
    String receiptReference,

    @Size(max = 300, message = "remarks cannot exceed 300 characters")
    String remarks
) {}
