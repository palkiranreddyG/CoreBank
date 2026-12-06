package com.corebank.identity;

/**
 * Response body for OTP resend requests.
 */
public record ResendOtpResponse(
    String status,
    String message
) {}
