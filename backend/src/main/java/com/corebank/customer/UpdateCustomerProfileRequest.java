package com.corebank.customer;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Payload for updating the caller's customer profile.
 */
public record UpdateCustomerProfileRequest(
    @NotBlank(message = "Full name is required")
    @Size(max = 120, message = "Full name cannot exceed 120 characters")
    String fullName,

    @NotBlank(message = "Phone number is required")
    @Size(min = 7, max = 20, message = "Phone number must be between 7 and 20 characters")
    String phone,

    @Size(max = 300, message = "Address cannot exceed 300 characters")
    String address
) {}

