package com.corebank.account;

import java.math.BigDecimal;
import java.time.OffsetDateTime;

/**
 * Domain record representation of a persisted bank account.
 */
public record AccountRecord(
    Long id,
    String accountNumber,
    Long customerId,
    String kind,
    String type,
    String status,
    String currency,
    BigDecimal balance,
    Long version,
    OffsetDateTime createdAt,
    OffsetDateTime updatedAt,
    OffsetDateTime lastTransactionAt,
    OffsetDateTime closedAt
) {}

