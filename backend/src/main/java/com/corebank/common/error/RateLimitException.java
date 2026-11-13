package com.corebank.common.error;

/**
 * Exception thrown when a client exceeds the allowed request rate (HTTP 429).
 */
public class RateLimitException extends RuntimeException {

    private final String code;

    public RateLimitException(String message) {
        super(message);
        this.code = "RATE_LIMIT_EXCEEDED";
    }

    public String getCode() {
        return code;
    }
}

