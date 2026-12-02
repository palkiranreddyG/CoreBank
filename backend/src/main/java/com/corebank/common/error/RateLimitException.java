package com.corebank.common.error;

/**
 * Exception thrown when a client exceeds the allowed request rate (HTTP 429).
 */
public class RateLimitException extends RuntimeException {

    private final String code;

    public RateLimitException(String message) {
        this("RATE_LIMIT_EXCEEDED", message);
    }

    public RateLimitException(String code, String message) {
        super(message);
        this.code = code;
    }

    public String getCode() {
        return code;
    }
}

