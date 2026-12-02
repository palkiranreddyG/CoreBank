package com.corebank.identity;

import com.fasterxml.jackson.annotation.JsonInclude;

/**
 * Response body for simulated OTP resend. {@code devOtp} is populated ONLY in dev/demo profiles.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record ResendOtpResponse(
    String status,
    String message,
    String devOtp
) {}
