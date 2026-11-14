package com.corebank.admin;

import java.math.BigDecimal;
import java.time.OffsetDateTime;

/**
 * Transaction entry in admin transaction history with masked source and destination accounts.
 */
public record AdminTransactionItem(
    Long id,
    String reference,
    String type,
    BigDecimal amount,
    OffsetDateTime createdAt,
    String sourceAccount,
    String destinationAccount
) {
    public String getSourceMaskedAccount() {
        return sourceAccount;
    }

    public String getDestinationMaskedAccount() {
        return destinationAccount;
    }
}

