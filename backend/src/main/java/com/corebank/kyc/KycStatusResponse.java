package com.corebank.kyc;

/**
 * Customer-facing simulated KYC status response.
 */
public record KycStatusResponse(
    String customerStatus,
    KycSubmissionItem latestSubmission,
    boolean simulated
) {}
