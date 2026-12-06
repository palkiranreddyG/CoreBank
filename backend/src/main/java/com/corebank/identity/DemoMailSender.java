package com.corebank.identity;

import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

/**
 * No-op mail sender used exclusively during offline demo seeding ({@code demo} profile).
 * Never logs OTP secrets.
 */
@Component
@Profile("demo")
public class DemoMailSender implements MailSender {

    @Override
    public void sendVerificationOtp(String email, String otpCode) {
        // Intentional no-op during demo database seeding
    }
}
