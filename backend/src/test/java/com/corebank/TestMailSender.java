package com.corebank;

import com.corebank.identity.MailSender;
import org.springframework.context.annotation.Primary;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Test-only MailSender capturing OTP codes and KYC decision emails in memory without logging.
 */
@Component
@Primary
@Profile("test")
public class TestMailSender implements MailSender {

    public record SentEmail(String to, String type, String detail) {}

    private final Map<String, String> lastOtpByEmail = new ConcurrentHashMap<>();
    private final Map<String, SentEmail> lastDecisionByEmail = new ConcurrentHashMap<>();
    private volatile RuntimeException failNextWith;

    @Override
    public void sendVerificationOtp(String email, String otpCode) {
        if (failNextWith != null) {
            RuntimeException ex = failNextWith;
            failNextWith = null;
            throw ex;
        }
        if (email != null && otpCode != null) {
            lastOtpByEmail.put(email.trim().toLowerCase(), otpCode);
        }
    }

    @Override
    public void sendKycApprovedEmail(String email, String fullName, String maskedAccountNumber) {
        if (failNextWith != null) {
            RuntimeException ex = failNextWith;
            failNextWith = null;
            throw ex;
        }
        if (email != null) {
            lastDecisionByEmail.put(email.trim().toLowerCase(), new SentEmail(email.trim().toLowerCase(), "APPROVED", maskedAccountNumber));
        }
    }

    @Override
    public void sendKycRejectedEmail(String email, String fullName, String reason) {
        if (failNextWith != null) {
            RuntimeException ex = failNextWith;
            failNextWith = null;
            throw ex;
        }
        if (email != null) {
            lastDecisionByEmail.put(email.trim().toLowerCase(), new SentEmail(email.trim().toLowerCase(), "REJECTED", reason));
        }
    }

    public String getLastOtp(String email) {
        return email == null ? null : lastOtpByEmail.get(email.trim().toLowerCase());
    }

    public SentEmail getLastDecision(String email) {
        return email == null ? null : lastDecisionByEmail.get(email.trim().toLowerCase());
    }

    public void failNextSend(RuntimeException ex) {
        this.failNextWith = ex;
    }

    public void clear() {
        lastOtpByEmail.clear();
        lastDecisionByEmail.clear();
        failNextWith = null;
    }
}
