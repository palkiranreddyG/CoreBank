package com.corebank.identity;

import com.corebank.audit.AuditService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.time.OffsetDateTime;
import java.util.Map;

/**
 * Manages MPIN failure counters and lockouts in independent transactions
 * so attempts persist even when the outer financial transaction rolls back.
 */
@Service
public class MpinAttemptService {

    private static final int MAX_ATTEMPTS = 3;
    private static final long LOCK_MINUTES = 30;

    private final MpinRepository mpinRepository;
    private final AuditService auditService;

    public MpinAttemptService(MpinRepository mpinRepository, AuditService auditService) {
        this.mpinRepository = mpinRepository;
        this.auditService = auditService;
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public boolean recordFailedAttempt(Long userId, int currentAttempts) {
        int next = currentAttempts + 1;
        boolean locked = next >= MAX_ATTEMPTS;
        OffsetDateTime lockedUntil = locked ? OffsetDateTime.now().plusMinutes(LOCK_MINUTES) : null;
        mpinRepository.updateFailedAttempts(userId, next, lockedUntil);

        auditService.record(
            userId,
            locked ? "MPIN_LOCKED" : "MPIN_FAILED",
            "USER",
            userId.toString(),
            Map.of("failedAttempts", next, "locked", locked)
        );
        return locked;
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void resetFailedAttempts(Long userId) {
        mpinRepository.resetFailedAttempts(userId);
    }
}
