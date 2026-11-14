package com.corebank.admin;

import java.time.OffsetDateTime;

/**
 * Summary view of a customer in admin search with masked PII.
 */
public record AdminCustomerItem(
    Long id,
    String fullName,
    String email,
    String phone,
    String status,
    OffsetDateTime createdAt,
    long accountCount
) {}

