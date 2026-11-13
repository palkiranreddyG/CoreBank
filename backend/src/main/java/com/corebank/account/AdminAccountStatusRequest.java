package com.corebank.account;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Payload for administrative account status transitions (freeze, unfreeze, close).
 */
public record AdminAccountStatusRequest(
    @NotBlank(message = "Reason is required")
    @Size(min = 5, message = "Reason must be at least 5 characters")
    String reason
) {}

