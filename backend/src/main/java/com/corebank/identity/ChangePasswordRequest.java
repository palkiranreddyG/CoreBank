package com.corebank.identity;

import jakarta.validation.constraints.NotBlank;

/**
 * Request body for authenticated password rotation.
 */
public record ChangePasswordRequest(
    @NotBlank(message = "currentPassword is required")
    String currentPassword,

    @NotBlank(message = "newPassword is required")
    String newPassword
) {}
