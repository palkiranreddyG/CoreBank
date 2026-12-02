package com.corebank.identity;

import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

/**
 * Production/test email sender stub that never logs OTP secrets.
 */
@Component
@Profile({"!dev & !demo"})
public class SilentMailSender implements MailSender {

    @Override
    public void sendVerificationOtp(String email, String otpCode) {
        // Intentionally silent: simulated OTPs are never logged in prod or test profiles.
    }
}
