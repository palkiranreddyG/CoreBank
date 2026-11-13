package com.corebank.identity;

import java.time.OffsetDateTime;
import java.util.UUID;

/**
 * Domain record representation of a persisted refresh token.
 */
public record RefreshTokenRecord(
    Long id,
    Long userId,
    UUID familyId,
    String tokenHash,
    OffsetDateTime expiresAt,
    OffsetDateTime revokedAt,
    Long replacedBy
) {}

