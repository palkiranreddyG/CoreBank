package com.corebank.statement;

import java.math.BigDecimal;
import java.time.OffsetDateTime;

/**
 * Line item entry within an account statement.
 */
public record StatementEntryResponse(
    Integer lineNumber,
    OffsetDateTime postedAt,
    String reference,
    String description,
    BigDecimal debit,
    BigDecimal credit,
    BigDecimal runningBalance
) {
    public Integer getRowNumber() {
        return lineNumber;
    }

    public Integer getLine() {
        return lineNumber;
    }
}

