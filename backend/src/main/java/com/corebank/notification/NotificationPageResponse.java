package com.corebank.notification;

import java.util.List;

/**
 * Paginated response for user notifications.
 */
public record NotificationPageResponse(
    List<NotificationResponse> content,
    int page,
    int size,
    long totalElements,
    int totalPages
) {}
