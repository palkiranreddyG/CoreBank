package com.corebank.identity;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;

/**
 * Request body for resending a simulated email verification OTP.
 */
public record ResendOtpRequest(
    @NotBlank(message = "Email is required")
    @Email(message = "Email format is invalid")
    String email
) {}
