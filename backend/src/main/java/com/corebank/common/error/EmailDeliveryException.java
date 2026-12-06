package com.corebank.common.error;

/**
 * Exception raised when outbound SMTP email delivery fails or is unconfigured (HTTP 502).
 */
public class EmailDeliveryException extends RuntimeException {

    private final String code;

    public EmailDeliveryException(String message) {
        super(message);
        this.code = "EMAIL_DELIVERY_FAILED";
    }

    public EmailDeliveryException(String code, String message) {
        super(message);
        this.code = code;
    }

    public String getCode() {
        return code;
    }
}
