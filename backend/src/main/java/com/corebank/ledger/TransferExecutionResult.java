package com.corebank.ledger;

/**
 * Encapsulates the result of a fund transfer and whether it was an idempotent replay.
 */
public record TransferExecutionResult(
    TransferResponse response,
    boolean isReplay
) {}

