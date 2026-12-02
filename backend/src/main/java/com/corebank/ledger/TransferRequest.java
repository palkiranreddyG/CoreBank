package com.corebank.ledger;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;

/**
 * Request body for a fund transfer between two accounts.
 */
public record TransferRequest(
    @NotNull(message = "fromAccountId is required")
    Long fromAccountId,

    @NotBlank(message = "toAccountNumber is required")
    @Size(min = 12, max = 12, message = "toAccountNumber must be exactly 12 digits")
    String toAccountNumber,

    @NotNull(message = "amount is required")
    BigDecimal amount,

    String description,

    @NotBlank(message = "verificationToken is required")
    String verificationToken,

    @NotBlank(message = "mpin is required")
    String mpin
) {}
