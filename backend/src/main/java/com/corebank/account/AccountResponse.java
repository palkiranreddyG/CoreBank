package com.corebank.account;

import java.math.BigDecimal;
import java.time.OffsetDateTime;

/**
 * Account representation DTO returned by REST endpoints.
 */
public record AccountResponse(
    Long id,
    String accountNumber,
    String type,
    String status,
    String currency,
    BigDecimal balance,
    OffsetDateTime createdAt,
    OffsetDateTime lastTransactionAt
) {
    public static AccountResponse from(AccountRecord record, boolean isOwner) {
        String displayedNumber = isOwner ? record.accountNumber() : LuhnUtils.mask(record.accountNumber());
        return new AccountResponse(
            record.id(),
            displayedNumber,
            record.type(),
            record.status(),
            record.currency(),
            record.balance(),
            record.createdAt(),
            record.lastTransactionAt()
        );
    }
}

