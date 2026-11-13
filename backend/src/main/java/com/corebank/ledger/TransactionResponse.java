package com.corebank.ledger;

import java.math.BigDecimal;
import java.time.OffsetDateTime;

/**
 * Representation of an executed monetary transaction.
 */
public record TransactionResponse(
    Long transactionId,
    String reference,
    String type,
    BigDecimal amount,
    BigDecimal balanceAfter,
    OffsetDateTime createdAt
) {}

