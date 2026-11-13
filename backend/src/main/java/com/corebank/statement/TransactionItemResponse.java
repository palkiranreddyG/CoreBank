package com.corebank.statement;

import java.math.BigDecimal;
import java.time.OffsetDateTime;

/**
 * Item representation for transaction history and mini-statement.
 */
public record TransactionItemResponse(
    Long transactionId,
    String reference,
    String type,
    String direction,
    BigDecimal amount,
    BigDecimal balanceAfter,
    String description,
    String counterparty,
    OffsetDateTime postedAt
) {}

