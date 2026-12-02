package com.corebank.ledger;

/**
 * Verified recipient details and short-lived single-recipient token.
 */
public record VerifyRecipientResponse(
    String registeredName,
    String maskedAccountNumber,
    String verificationToken
) {}
