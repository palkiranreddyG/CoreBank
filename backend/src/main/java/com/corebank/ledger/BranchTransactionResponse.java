package com.corebank.ledger;

import java.math.BigDecimal;
import java.time.OffsetDateTime;

/**
 * Response body for branch deposit and withdrawal operations.
 */
public record BranchTransactionResponse(
    Long transactionId,
    String reference,
    String type,
    BigDecimal amount,
    BigDecimal balanceAfter,
    String paymentMethod,
    String receiptReference,
    String remarks,
    Long performedBy,
    OffsetDateTime createdAt
) {}
