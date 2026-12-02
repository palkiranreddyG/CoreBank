package com.corebank.identity;

/**
 * Abstraction for sending simulated email verification OTPs.
 * Dev/demo implementations may log the code; prod/test implementations never log OTPs.
 */
public interface MailSender {
    void sendVerificationOtp(String email, String otpCode);
}
