package com.corebank.identity;

import jakarta.validation.constraints.NotBlank;

/**
 * Request body for changing the caller's 6-digit MPIN.
 */
public record ChangeMpinRequest(
    @NotBlank(message = "currentMpin is required")
    String currentMpin,

    @NotBlank(message = "password is required")
    String password,

    @NotBlank(message = "newMpin is required")
    String newMpin
) {}
