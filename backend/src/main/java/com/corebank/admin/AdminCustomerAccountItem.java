package com.corebank.admin;

import java.math.BigDecimal;
import java.time.OffsetDateTime;

/**
 * Account representation associated with a customer for admin views.
 */
public record AdminCustomerAccountItem(
    Long id,
    String accountNumber,
    String kind,
    String type,
    String status,
    String currency,
    BigDecimal balance,
    OffsetDateTime createdAt,
    OffsetDateTime lastTransactionAt
) {}

