package com.corebank.admin;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;

/**
 * Customer profile with masked email/phone and associated accounts list.
 */
public record AdminCustomerDetailResponse(
    Long id,
    String fullName,
    String email,
    String phone,
    LocalDate dateOfBirth,
    String address,
    String status,
    OffsetDateTime createdAt,
    OffsetDateTime updatedAt,
    List<AdminCustomerAccountItem> accounts
) {}

