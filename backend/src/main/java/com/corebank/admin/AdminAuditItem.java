package com.corebank.admin;

import com.fasterxml.jackson.databind.JsonNode;

import java.time.OffsetDateTime;

/**
 * Administrative audit log entry with stored JSON details.
 */
public record AdminAuditItem(
    Long id,
    Long actorUserId,
    String action,
    String entityType,
    String entityId,
    JsonNode details,
    String correlationId,
    OffsetDateTime createdAt
) {}

