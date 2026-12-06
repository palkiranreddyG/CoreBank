package com.corebank.kyc;

import java.time.LocalDate;
import java.time.OffsetDateTime;

/**
 * Summary DTO for a simulated KYC submission (never exposes unmasked document numbers or raw bytes).
 */
public record KycSubmissionItem(
    Long id,
    Long customerId,
    String customerName,
    String customerEmail,
    String customerPhone,
    LocalDate dateOfBirth,
    String documentType,
    String maskedDocumentNumber,
    boolean hasDocument,
    String documentFileName,
    String documentContentType,
    Integer documentSizeBytes,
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
    OffsetDateTime submittedAt,
    Boolean emailDelivered,
    String emailDeliveryError
) {
    public static KycSubmissionItem from(KycSubmissionRecord r) {
        return from(r, null, null);
    }

    public static KycSubmissionItem from(KycSubmissionRecord r, Boolean emailDelivered, String emailDeliveryError) {
        return new KycSubmissionItem(
            r.id(),
            r.customerId(),
            r.customerName(),
            r.customerEmail(),
            r.customerPhone(),
            r.dateOfBirth(),
            r.documentType(),
            r.maskedDocumentNumber(),
            r.hasDocument(),
            r.documentFileName(),
            r.documentContentType(),
            r.documentSizeBytes(),
            r.hasPan(),
            r.form60Declared(),
            r.panMasked(),
            r.ovdType(),
            r.ovdNumberMasked(),
            r.fatherOrSpouseName(),
            r.nationality(),
            r.addressLine(),
            r.city(),
            r.state(),
            r.postalCode(),
            r.occupation(),
            r.incomeBand(),
            r.status(),
            r.rejectionReason(),
            r.reviewedBy(),
            r.reviewedAt(),
            r.submittedAt(),
            emailDelivered,
            emailDeliveryError
        );
    }
}
