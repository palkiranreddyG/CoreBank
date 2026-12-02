package com.corebank.identity;

import java.time.OffsetDateTime;

/**
 * Persisted simulated email OTP record (BCrypt-hashed at rest).
 */
public record EmailOtpRecord(
    Long id,
    Long userId,
    String otpHash,
    OffsetDateTime expiresAt,
    int attemptCount,
    boolean isResend,
    OffsetDateTime consumedAt,
    OffsetDateTime createdAt
) {}
