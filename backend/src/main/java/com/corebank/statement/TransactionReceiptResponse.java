package com.corebank.statement;

import java.math.BigDecimal;
import java.time.OffsetDateTime;

/**
 * Transaction receipt DTO with masked counterparty accounts.
 * Visible only to the sender, recipient, or an employee (TELLER/ADMIN).
 */
public record TransactionReceiptResponse(
    Long transactionId,
    String reference,
    String type,
    String status,
    BigDecimal amount,
    String description,
    PartyInfo fromParty,
    PartyInfo toParty,
    String paymentMethod,
    String receiptReference,
    OffsetDateTime timestamp
) {
    public record PartyInfo(
        String maskedAccountNumber,
        String name
    ) {}
}
