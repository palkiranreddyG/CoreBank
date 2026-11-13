package com.corebank.common.error;

/**
 * Exception thrown when a resource already exists or violates uniqueness constraints (HTTP 409).
 */
public class ConflictException extends RuntimeException {

    private final String code;

    public ConflictException(String message) {
        super(message);
        this.code = "CONFLICT";
    }

    public ConflictException(String code, String message) {
        super(message);
        this.code = code;
    }

    public String getCode() {
        return code;
    }
}

