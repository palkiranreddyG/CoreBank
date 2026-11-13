package com.corebank.account;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;

/**
 * Payload for opening a new bank account.
 */
public record CreateAccountRequest(
    @NotBlank(message = "Account type is required")
    @Pattern(regexp = "(?i)^(SAVINGS|CURRENT)$", message = "Account type must be either SAVINGS or CURRENT")
    String type
) {}

