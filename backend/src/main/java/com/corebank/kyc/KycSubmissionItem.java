package com.corebank.kyc;

import java.time.OffsetDateTime;

/**
 * Summary DTO for a simulated KYC submission (never exposes unmasked document number or raw bytes).
 */
public record KycSubmissionItem(
    Long id,
    Long customerId,
    String customerName,
    String documentType,
    String maskedDocumentNumber,
    boolean hasDocument,
    String documentFileName,
    String documentContentType,
    String status,
    String rejectionReason,
    Long reviewedBy,
    OffsetDateTime reviewedAt,
    OffsetDateTime submittedAt
) {
    public static KycSubmissionItem from(KycSubmissionRecord r) {
        return new KycSubmissionItem(
            r.id(),
            r.customerId(),
            r.customerName(),
            r.documentType(),
            r.maskedDocumentNumber(),
            r.hasDocument(),
            r.documentFileName(),
            r.documentContentType(),
            r.status(),
            r.rejectionReason(),
            r.reviewedBy(),
            r.reviewedAt(),
            r.submittedAt()
        );
    }
}
