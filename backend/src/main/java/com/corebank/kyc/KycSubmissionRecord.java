package com.corebank.kyc;

import java.time.LocalDate;
import java.time.OffsetDateTime;

/**
 * Domain record representing a persisted simulated KYC submission.
 */
public record KycSubmissionRecord(
    Long id,
    Long customerId,
    String customerName,
    String customerEmail,
    String customerPhone,
    LocalDate dateOfBirth,
    String documentType,
    String maskedDocumentNumber,
    String documentNumberHash,
    String documentFileName,
    String documentContentType,
    Integer documentSizeBytes,
    boolean hasDocument,
    boolean hasPan,
    boolean form60Declared,
    String panMasked,
    String ovdType,
    String ovdNumberMasked,
    String fatherOrSpouseName,
    String nationality,
    String addressLine,
    String city,
    String state,
    String postalCode,
    String occupation,
    String incomeBand,
    String status,
    String rejectionReason,
    Long reviewedBy,
    OffsetDateTime reviewedAt,
    OffsetDateTime submittedAt
) {}
