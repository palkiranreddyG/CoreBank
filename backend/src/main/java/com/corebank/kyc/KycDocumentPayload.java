package com.corebank.kyc;

/**
 * Binary document payload retrieved for employee inspection.
 */
public record KycDocumentPayload(
    String fileName,
    String contentType,
    byte[] data
) {}
