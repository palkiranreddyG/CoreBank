package com.corebank.identity;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Increments OTP attempt counters in an independent transaction so failed attempts persist on rollback.
 */
@Service
public class EmailOtpAttemptService {

    private final EmailOtpRepository otpRepository;

    public EmailOtpAttemptService(EmailOtpRepository otpRepository) {
        this.otpRepository = otpRepository;
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void recordFailedAttempt(Long otpId) {
        otpRepository.incrementAttemptCount(otpId);
    }
}
