package com.corebank.admin;

import java.math.BigDecimal;
import java.time.OffsetDateTime;

/**
 * Account entry in admin search results. Full account number is visible to admins.
 * System accounts are flagged with kind=SYSTEM.
 */
public record AdminAccountItem(
    Long id,
    String accountNumber,
    String customerName,
    String kind,
    String type,
    String status,
    BigDecimal balance,
    OffsetDateTime createdAt,
    OffsetDateTime lastTransactionAt
) {}

