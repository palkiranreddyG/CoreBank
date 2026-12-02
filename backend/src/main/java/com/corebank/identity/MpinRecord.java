package com.corebank.identity;

import java.time.OffsetDateTime;

/**
 * Persisted MPIN record (BCrypt-hashed).
 */
public record MpinRecord(
    Long userId,
    String mpinHash,
    int failedAttempts,
    OffsetDateTime lockedUntil,
    OffsetDateTime createdAt,
    OffsetDateTime updatedAt
) {}
