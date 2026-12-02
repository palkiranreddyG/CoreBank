package com.corebank.kyc;

import java.time.OffsetDateTime;

/**
 * Domain record representing a persisted simulated KYC submission.
 */
public record KycSubmissionRecord(
    Long id,
    Long customerId,
    String customerName,
    String documentType,
    String maskedDocumentNumber,
    String documentNumberHash,
    String documentFileName,
    String documentContentType,
    Integer documentSizeBytes,
    boolean hasDocument,
    String status,
    String rejectionReason,
    Long reviewedBy,
    OffsetDateTime reviewedAt,
    OffsetDateTime submittedAt
) {}
