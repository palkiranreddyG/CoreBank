package com.corebank.kyc;

/**
 * Additional Indian KYC personal, address, PAN/Form 60, and OVD details.
 */
public record KycAdditionalDetails(
    Boolean hasPan,
    String panNumber,
    Boolean form60Declared,
    String ovdType,
    String ovdNumber,
    String fatherOrSpouseName,
    String nationality,
    String addressLine,
    String city,
    String state,
    String postalCode,
    String occupation,
    String incomeBand,
    boolean requireDocument
) {
    public static KycAdditionalDetails empty() {
        return new KycAdditionalDetails(null, null, null, null, null, null, null, null, null, null, null, null, null, false);
    }
}
