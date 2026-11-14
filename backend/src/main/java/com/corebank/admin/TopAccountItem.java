package com.corebank.admin;

import java.math.BigDecimal;

/**
 * Ranking entry for top customer accounts by transaction volume.
 * Account numbers are masked for security.
 */
public record TopAccountItem(
    int rank,
    Long accountId,
    String accountNumber,
    String customerName,
    BigDecimal volume,
    long entryCount
) {
    public String getMaskedAccountNumber() {
        return accountNumber;
    }
}

