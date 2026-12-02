package com.corebank.identity;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;

/**
 * Request body for verifying a newly registered email with a 6-digit simulated OTP.
 */
public record VerifyEmailRequest(
    @NotBlank(message = "Email is required")
    @Email(message = "Email format is invalid")
    String email,

    @NotBlank(message = "OTP is required")
    String otp
) {}
