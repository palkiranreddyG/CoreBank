package com.corebank.common.error;

import com.fasterxml.jackson.annotation.JsonInclude;

import java.util.List;

/**
 * Central JSON error response envelope.
 * Includes both modern string code and status integer for backwards and contract compatibility.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record ErrorResponse(
    String code,
    int status,
    String message,
    String correlationId,
    List<FieldErrorItem> fieldErrors
) {
    public ErrorResponse(String code, int status, String message, String correlationId) {
        this(code, status, message, correlationId, List.of());
    }
}

