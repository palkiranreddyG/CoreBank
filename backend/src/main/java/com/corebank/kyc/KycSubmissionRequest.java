package com.corebank.kyc;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * JSON payload for simulated KYC submission without an attached file.
 */
public record KycSubmissionRequest(
    @NotBlank(message = "documentType is required")
    String documentType,

    @NotBlank(message = "documentNumber is required")
    @Size(min = 4, max = 30, message = "documentNumber must be between 4 and 30 characters")
    String documentNumber
) {}
