package com.corebank.ledger;

/**
 * Owner-scoped response used to initiate a quick-send transfer from a saved beneficiary.
 */
public record PrepareBeneficiaryTransferResponse(
    Long beneficiaryId,
    String accountNumber,
    String maskedAccountNumber,
    String registeredName,
    String nickname,
    String verificationToken
) {}
