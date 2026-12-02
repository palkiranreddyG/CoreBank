package com.corebank.customer;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Request body for onboarding profile completion (address, occupation, income band).
 */
public record ProfileCompletionRequest(
    @NotBlank(message = "Address is required")
    @Size(max = 300, message = "Address cannot exceed 300 characters")
    String address,

    @NotBlank(message = "Occupation is required")
    @Size(max = 100, message = "Occupation cannot exceed 100 characters")
    String occupation,

    @NotBlank(message = "Income band is required")
    @Size(max = 50, message = "Income band cannot exceed 50 characters")
    String incomeBand
) {}
