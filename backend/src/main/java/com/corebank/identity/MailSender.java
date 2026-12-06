package com.corebank.identity;

/**
 * Abstraction for sending transactional emails (verification OTPs and KYC decision notices).
 */
public interface MailSender {
    void sendVerificationOtp(String email, String otpCode);

    default void sendKycApprovedEmail(String email, String fullName, String maskedAccountNumber) {}

    default void sendKycRejectedEmail(String email, String fullName, String reason) {}
}
