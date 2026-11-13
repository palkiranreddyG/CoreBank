package com.corebank.identity;

import java.time.OffsetDateTime;
import java.util.Set;

/**
 * Domain record representation of a persisted application user.
 */
public record UserRecord(
    Long id,
    String email,
    String passwordHash,
    String status,
    int failedLoginCount,
    OffsetDateTime lockedUntil,
    Set<String> roles,
    Long customerId
) {}

