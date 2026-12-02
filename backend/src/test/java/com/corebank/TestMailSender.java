package com.corebank;

import com.corebank.identity.MailSender;
import org.springframework.context.annotation.Primary;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Test-only MailSender capturing simulated OTP codes in memory without logging.
 */
@Component
@Primary
@Profile("test")
public class TestMailSender implements MailSender {

    private final Map<String, String> lastOtpByEmail = new ConcurrentHashMap<>();

    @Override
    public void sendVerificationOtp(String email, String otpCode) {
        if (email != null && otpCode != null) {
            lastOtpByEmail.put(email.trim().toLowerCase(), otpCode);
        }
    }

    public String getLastOtp(String email) {
        return email == null ? null : lastOtpByEmail.get(email.trim().toLowerCase());
    }

    public void clear() {
        lastOtpByEmail.clear();
    }
}
