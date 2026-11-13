package com.corebank.statement;

import com.fasterxml.jackson.annotation.JsonInclude;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/**
 * Account statement response containing opening/closing balances, period debit/credit totals,
 * and ordered ledger entries with window-computed running balances.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record StatementResponse(
    StatementAccountSummary account,
    LocalDate from,
    LocalDate to,
    BigDecimal openingBalance,
    BigDecimal closingBalance,
    BigDecimal totalDebits,
    BigDecimal totalCredits,
    List<StatementEntryResponse> entries,
    Integer page,
    Integer size,
    Long totalElements,
    Integer totalPages
) {}

