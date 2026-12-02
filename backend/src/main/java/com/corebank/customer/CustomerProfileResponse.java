package com.corebank.customer;

import java.time.LocalDate;
import java.time.OffsetDateTime;

/**
 * Customer profile response representation.
 */
public record CustomerProfileResponse(
    Long id,
    Long userId,
    String fullName,
    String phone,
    LocalDate dateOfBirth,
    String address,
    String occupation,
    String incomeBand,
    String status,
    OffsetDateTime createdAt,
    OffsetDateTime updatedAt
) {
    public static CustomerProfileResponse from(CustomerRecord record) {
        return new CustomerProfileResponse(
            record.id(),
            record.userId(),
            record.fullName(),
            record.phone(),
            record.dateOfBirth(),
            record.address(),
            record.occupation(),
            record.incomeBand(),
            record.status(),
            record.createdAt(),
            record.updatedAt()
        );
    }
}
