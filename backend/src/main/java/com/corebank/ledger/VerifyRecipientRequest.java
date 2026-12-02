package com.corebank.ledger;

import jakarta.validation.constraints.NotBlank;

/**
 * Request body for recipient account verification prior to transfer or beneficiary creation.
 */
public record VerifyRecipientRequest(
    @NotBlank(message = "accountNumber is required")
    String accountNumber
) {}
