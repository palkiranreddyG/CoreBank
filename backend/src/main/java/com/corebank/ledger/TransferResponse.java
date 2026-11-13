package com.corebank.ledger;

import java.math.BigDecimal;
import java.time.OffsetDateTime;

/**
 * Response body for a successful fund transfer.
 */
public record TransferResponse(
    Long transactionId,
    String reference,
    String type,
    BigDecimal amount,
    Long fromAccountId,
    String toMaskedAccount,
    BigDecimal balanceAfter,
    OffsetDateTime createdAt
) {}

