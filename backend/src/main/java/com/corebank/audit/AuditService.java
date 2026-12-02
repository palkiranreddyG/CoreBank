package com.corebank.audit;

import com.corebank.common.security.CurrentUser;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.util.Map;

/**
 * Service for writing tamper-proof, append-only historical audit events into audit_logs.
 */
@Service
public class AuditService {

    private static final Logger log = LoggerFactory.getLogger(AuditService.class);

    private final JdbcTemplate jdbcTemplate;
    private final ObjectMapper objectMapper;

    public AuditService(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
        this.objectMapper = new ObjectMapper();
    }

    /**
     * Records an audit event with explicit actor user ID.
     */
    public void record(Long actorUserId, String action, String entityType, String entityId, Map<String, Object> details) {
        String correlationId = MDC.get("correlationId");
        if (correlationId == null || correlationId.isBlank()) {
            correlationId = MDC.get("X-Correlation-Id");
        }

        String detailsJson = null;
        if (details != null && !details.isEmpty()) {
            try {
                detailsJson = objectMapper.writeValueAsString(details);
            } catch (JsonProcessingException e) {
                log.warn("Failed to serialize audit details map to JSON for action={}", action, e);
                detailsJson = "{}";
            }
        }

        try {
            jdbcTemplate.update(
                "INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details, correlation_id) " +
                "VALUES (?, ?, ?, ?, ?::jsonb, ?)",
                actorUserId, action, entityType, entityId, detailsJson, correlationId
            );
        } catch (Exception e) {
            log.error("Failed to persist audit log entry: action={}, entityType={}, entityId={}", action, entityType, entityId, e);
        }
    }

    /**
     * Records an audit event in an independent transaction so security/rejection logs persist even if the caller rolls back.
     */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void recordIndependent(Long actorUserId, String action, String entityType, String entityId, Map<String, Object> details) {
        record(actorUserId, action, entityType, entityId, details);
    }

    /**
     * Records an audit event inferring the actor from CurrentUser context if authenticated.
     */
    public void record(String action, String entityType, String entityId, Map<String, Object> details) {
        CurrentUser currentUser = CurrentUser.getCurrentUser();
        Long actorId = currentUser != null ? currentUser.userId() : null;
        record(actorId, action, entityType, entityId, details);
    }
}

