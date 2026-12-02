package com.corebank.ledger;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Request body for saving a verified recipient as a beneficiary.
 */
public record CreateBeneficiaryRequest(
    @NotBlank(message = "verificationToken is required")
    String verificationToken,

    @NotBlank(message = "nickname is required")
    @Size(min = 1, max = 60, message = "nickname must be between 1 and 60 characters")
    String nickname
) {}
