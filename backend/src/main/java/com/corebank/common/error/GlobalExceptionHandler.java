package com.corebank.common.error;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.AuthenticationException;
import org.springframework.validation.FieldError;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

import java.util.ArrayList;
import java.util.List;

/**
 * Centralized exception handler enforcing uniform error envelopes across all endpoints.
 */
@RestControllerAdvice
public class GlobalExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(GlobalExceptionHandler.class);

    private String getCorrelationId() {
        String cid = MDC.get("correlationId");
        if (cid == null || cid.isBlank()) {
            cid = MDC.get("X-Correlation-Id");
        }
        return cid != null ? cid : "";
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ErrorResponse> handleValidationException(MethodArgumentNotValidException ex) {
        List<FieldErrorItem> fieldErrors = new ArrayList<>();
        for (FieldError fe : ex.getBindingResult().getFieldErrors()) {
            fieldErrors.add(new FieldErrorItem(fe.getField(), fe.getDefaultMessage()));
        }

        ErrorResponse envelope = new ErrorResponse(
            "VALIDATION_FAILED",
            HttpStatus.BAD_REQUEST.value(),
            "Validation failed for one or more request fields",
            getCorrelationId(),
            fieldErrors
        );
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(envelope);
    }

    @ExceptionHandler(FieldValidationException.class)
    public ResponseEntity<ErrorResponse> handleFieldValidation(FieldValidationException ex) {
        ErrorResponse envelope = new ErrorResponse(
            "VALIDATION_FAILED",
            HttpStatus.BAD_REQUEST.value(),
            ex.getMessage(),
            getCorrelationId(),
            ex.getFieldErrors()
        );
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(envelope);
    }

    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<ErrorResponse> handleIllegalArgument(IllegalArgumentException ex) {
        ErrorResponse envelope = new ErrorResponse(
            "INVALID_ARGUMENT",
            HttpStatus.BAD_REQUEST.value(),
            ex.getMessage(),
            getCorrelationId()
        );
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(envelope);
    }

    @ExceptionHandler(AuthenticationException.class)
    public ResponseEntity<ErrorResponse> handleAuthenticationException(AuthenticationException ex) {
        ErrorResponse envelope = new ErrorResponse(
            "UNAUTHORIZED",
            HttpStatus.UNAUTHORIZED.value(),
            "Authentication required or credentials invalid",
            getCorrelationId()
        );
        return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(envelope);
    }

    @ExceptionHandler(AccessDeniedException.class)
    public ResponseEntity<ErrorResponse> handleAccessDenied(AccessDeniedException ex) {
        ErrorResponse envelope = new ErrorResponse(
            "FORBIDDEN",
            HttpStatus.FORBIDDEN.value(),
            "Access is denied for requested resource",
            getCorrelationId()
        );
        return ResponseEntity.status(HttpStatus.FORBIDDEN).body(envelope);
    }

    @ExceptionHandler(NotFoundException.class)
    public ResponseEntity<ErrorResponse> handleNotFound(NotFoundException ex) {
        ErrorResponse envelope = new ErrorResponse(
            ex.getCode(),
            HttpStatus.NOT_FOUND.value(),
            ex.getMessage(),
            getCorrelationId()
        );
        return ResponseEntity.status(HttpStatus.NOT_FOUND).body(envelope);
    }

    @ExceptionHandler(org.springframework.web.servlet.resource.NoResourceFoundException.class)
    public ResponseEntity<ErrorResponse> handleNoResourceFound(org.springframework.web.servlet.resource.NoResourceFoundException ex) {
        ErrorResponse envelope = new ErrorResponse(
            "NOT_FOUND",
            HttpStatus.NOT_FOUND.value(),
            ex.getMessage(),
            getCorrelationId()
        );
        return ResponseEntity.status(HttpStatus.NOT_FOUND).body(envelope);
    }

    @ExceptionHandler(ConflictException.class)
    public ResponseEntity<ErrorResponse> handleConflict(ConflictException ex) {
        ErrorResponse envelope = new ErrorResponse(
            ex.getCode(),
            HttpStatus.CONFLICT.value(),
            ex.getMessage(),
            getCorrelationId()
        );
        return ResponseEntity.status(HttpStatus.CONFLICT).body(envelope);
    }

    @ExceptionHandler(BusinessException.class)
    public ResponseEntity<ErrorResponse> handleBusinessException(BusinessException ex) {
        ErrorResponse envelope = new ErrorResponse(
            ex.getCode(),
            HttpStatus.UNPROCESSABLE_ENTITY.value(),
            ex.getMessage(),
            getCorrelationId()
        );
        return ResponseEntity.status(HttpStatus.UNPROCESSABLE_ENTITY).body(envelope);
    }

    @ExceptionHandler(RateLimitException.class)
    public ResponseEntity<ErrorResponse> handleRateLimit(RateLimitException ex) {
        ErrorResponse envelope = new ErrorResponse(
            ex.getCode(),
            HttpStatus.TOO_MANY_REQUESTS.value(),
            ex.getMessage(),
            getCorrelationId()
        );
        return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS).body(envelope);
    }

    @ExceptionHandler(EmailDeliveryException.class)
    public ResponseEntity<ErrorResponse> handleEmailDelivery(EmailDeliveryException ex) {
        ErrorResponse envelope = new ErrorResponse(
            ex.getCode(),
            HttpStatus.BAD_GATEWAY.value(),
            ex.getMessage(),
            getCorrelationId()
        );
        return ResponseEntity.status(HttpStatus.BAD_GATEWAY).body(envelope);
    }

    @ExceptionHandler(org.springframework.dao.DataAccessResourceFailureException.class)
    public ResponseEntity<ErrorResponse> handlePoolExhaustion(org.springframework.dao.DataAccessResourceFailureException ex) {
        log.warn("Database resource unavailable (pool exhaustion?): correlationId={}", getCorrelationId());
        ErrorResponse envelope = new ErrorResponse(
            "SERVICE_UNAVAILABLE",
            HttpStatus.SERVICE_UNAVAILABLE.value(),
            "The service is temporarily unavailable. Please retry after a moment.",
            getCorrelationId()
        );
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(envelope);
    }

    @ExceptionHandler(org.springframework.dao.ConcurrencyFailureException.class)
    public ResponseEntity<ErrorResponse> handleConcurrencyFailure(org.springframework.dao.ConcurrencyFailureException ex) {
        log.warn("Concurrency conflict captured: correlationId={}", getCorrelationId(), ex);
        ErrorResponse envelope = new ErrorResponse(
            "CONCURRENCY_CONFLICT",
            HttpStatus.CONFLICT.value(),
            "The requested account or resource is temporarily locked by another transaction. Please retry your request.",
            getCorrelationId()
        );
        return ResponseEntity.status(HttpStatus.CONFLICT).body(envelope);
    }

    @ExceptionHandler(org.springframework.dao.DataAccessException.class)
    public ResponseEntity<ErrorResponse> handleDataAccessException(org.springframework.dao.DataAccessException ex) {
        Throwable root = ex.getMostSpecificCause();
        if (root instanceof java.sql.SQLTransientConnectionException) {
            log.warn("Database connection unavailable (pool timeout): correlationId={}", getCorrelationId());
            ErrorResponse envelope = new ErrorResponse(
                "SERVICE_UNAVAILABLE",
                HttpStatus.SERVICE_UNAVAILABLE.value(),
                "The service is temporarily unavailable. Please retry after a moment.",
                getCorrelationId()
            );
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(envelope);
        }
        if (root instanceof java.sql.SQLException sqlEx) {
            String state = sqlEx.getSQLState();
            if ("40P01".equals(state) || "55P03".equals(state)) {
                log.warn("Database lock/deadlock captured: state={}, correlationId={}", state, getCorrelationId());
                ErrorResponse envelope = new ErrorResponse(
                    "CONCURRENCY_CONFLICT",
                    HttpStatus.CONFLICT.value(),
                    "The transaction timed out waiting for a resource lock. Please retry your request.",
                    getCorrelationId()
                );
                return ResponseEntity.status(HttpStatus.CONFLICT).body(envelope);
            }
        }
        log.error("Database access error captured: correlationId={}", getCorrelationId(), ex);
        ErrorResponse envelope = new ErrorResponse(
            "DATABASE_ERROR",
            HttpStatus.INTERNAL_SERVER_ERROR.value(),
            "A database error occurred. Please contact system support.",
            getCorrelationId()
        );
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(envelope);
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<ErrorResponse> handleGenericException(Exception ex) {
        log.error("Unhandled exception captured by GlobalExceptionHandler: correlationId={}", getCorrelationId(), ex);
        ErrorResponse envelope = new ErrorResponse(
            "INTERNAL_SERVER_ERROR",
            HttpStatus.INTERNAL_SERVER_ERROR.value(),
            "An unexpected error occurred. Please contact system support.",
            getCorrelationId()
        );
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(envelope);
    }
}
