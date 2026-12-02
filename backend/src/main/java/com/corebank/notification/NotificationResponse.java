package com.corebank.notification;

import java.time.OffsetDateTime;

/**
 * API response DTO for a user notification.
 */
public record NotificationResponse(
    Long id,
    String type,
    String title,
    String message,
    boolean read,
    OffsetDateTime readAt,
    OffsetDateTime createdAt
) {
    public static NotificationResponse from(NotificationRecord record) {
        return new NotificationResponse(
            record.id(),
            record.type(),
            record.title(),
            record.message(),
            record.readAt() != null,
            record.readAt(),
            record.createdAt()
        );
    }
}
