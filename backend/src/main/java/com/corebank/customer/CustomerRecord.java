package com.corebank.customer;

import java.time.LocalDate;
import java.time.OffsetDateTime;

/**
 * Domain record representation of a persisted retail customer profile.
 */
public record CustomerRecord(
    Long id,
    Long userId,
    String fullName,
    String phone,
    LocalDate dateOfBirth,
    String address,
    String occupation,
    String incomeBand,
    String status,
    boolean onboardingAcknowledged,
    OffsetDateTime onboardingAckAt,
    String fatherOrSpouseName,
    String nationality,
    String city,
    String state,
    String postalCode,
    OffsetDateTime createdAt,
    OffsetDateTime updatedAt
) {}
