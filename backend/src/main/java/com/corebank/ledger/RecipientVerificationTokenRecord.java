package com.corebank.ledger;

import java.time.OffsetDateTime;

/**
 * Persisted recipient verification token record.
 */
public record RecipientVerificationTokenRecord(
    Long id,
    String tokenHash,
    Long callerUserId,
    Long recipientAccountId,
    OffsetDateTime expiresAt,
    OffsetDateTime usedAt,
    OffsetDateTime createdAt
) {}
