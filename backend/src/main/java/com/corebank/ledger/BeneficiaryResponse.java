package com.corebank.ledger;

import java.time.OffsetDateTime;

/**
 * API response DTO for a saved beneficiary (never exposes unmasked account number).
 */
public record BeneficiaryResponse(
    Long id,
    String maskedAccountNumber,
    String registeredName,
    String nickname,
    OffsetDateTime createdAt
) {}
