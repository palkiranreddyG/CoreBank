package com.corebank.notification;

import java.time.OffsetDateTime;

/**
 * Domain record representing a persisted user notification.
 */
public record NotificationRecord(
    Long id,
    Long userId,
    String type,
    String title,
    String message,
    OffsetDateTime readAt,
    OffsetDateTime createdAt
) {}
