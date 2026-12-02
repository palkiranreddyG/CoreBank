package com.corebank.identity;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

/**
 * Simulated email sender active ONLY under dev and demo profiles.
 * Logs the simulated verification OTP for local developer/demo inspection.
 */
@Component
@Profile({"dev", "demo"})
public class DevSimulatedMailSender implements MailSender {

    private static final Logger log = LoggerFactory.getLogger(DevSimulatedMailSender.class);

    @Override
    public void sendVerificationOtp(String email, String otpCode) {
        log.info("[SIMULATED DEV/DEMO EMAIL] Verification OTP for {} is {}", email, otpCode);
    }
}
