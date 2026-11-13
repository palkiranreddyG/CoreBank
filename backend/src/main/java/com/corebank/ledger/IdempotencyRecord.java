package com.corebank.ledger;

import java.time.OffsetDateTime;

/**
 * Domain record representation of an idempotency entry.
 */
public record IdempotencyRecord(
    Long id,
    Long userId,
    String idempotencyKey,
    String requestHash,
    String status,
    Long transactionId,
    Integer responseStatus,
    String responseBody,
    OffsetDateTime createdAt,
    OffsetDateTime expiresAt
) {}

