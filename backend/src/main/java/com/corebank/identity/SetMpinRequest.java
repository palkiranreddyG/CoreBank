package com.corebank.identity;

import jakarta.validation.constraints.NotBlank;

/**
 * Request body for initial 6-digit MPIN setup.
 */
public record SetMpinRequest(
    @NotBlank(message = "mpin is required")
    String mpin
) {}
