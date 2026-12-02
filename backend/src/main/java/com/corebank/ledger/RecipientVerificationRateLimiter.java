package com.corebank.ledger;

import com.corebank.common.error.RateLimitException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.util.Iterator;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentLinkedDeque;

/**
 * Configurable sliding-window rate limiter and failure lockout guard for recipient lookups.
 */
@Component
public class RecipientVerificationRateLimiter {

    private static final long ONE_MINUTE_MS = 60_000L;
    private static final long ONE_HOUR_MS = 3_600_000L;
    private static final String GENERIC_429_MSG = "Too many requests. Please try again later.";

    private final int userPerMinute;
    private final int userPerHour;
    private final int ipPerMinute;
    private final int maxFailuresPerHour;
    private final long failureLockMs;

    private final ConcurrentHashMap<Long, ConcurrentLinkedDeque<Long>> userRequests = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, ConcurrentLinkedDeque<Long>> ipRequests = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<Long, ConcurrentLinkedDeque<Long>> userFailures = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<Long, Long> userBlockedUntil = new ConcurrentHashMap<>();

    public RecipientVerificationRateLimiter(
            @Value("${corebank.security.recipient-verify.user-per-minute:10}") int userPerMinute,
            @Value("${corebank.security.recipient-verify.user-per-hour:60}") int userPerHour,
            @Value("${corebank.security.recipient-verify.ip-per-minute:30}") int ipPerMinute,
            @Value("${corebank.security.recipient-verify.max-failures-per-hour:20}") int maxFailuresPerHour,
            @Value("${corebank.security.recipient-verify.failure-lock-minutes:30}") long failureLockMinutes) {
        this.userPerMinute = userPerMinute;
        this.userPerHour = userPerHour;
        this.ipPerMinute = ipPerMinute;
        this.maxFailuresPerHour = maxFailuresPerHour;
        this.failureLockMs = failureLockMinutes * 60_000L;
    }

    public void checkAllowedAndRecordAttempt(Long userId, String clientIp) {
        long now = System.currentTimeMillis();

        Long blockedUntil = userBlockedUntil.get(userId);
        if (blockedUntil != null) {
            if (blockedUntil > now) {
                throw new RateLimitException("RATE_LIMIT_EXCEEDED", GENERIC_429_MSG);
            }
            userBlockedUntil.remove(userId, blockedUntil);
        }

        if (!recordWindow(ipRequests.computeIfAbsent(clientIp, k -> new ConcurrentLinkedDeque<>()), now, ONE_MINUTE_MS, ipPerMinute)) {
            throw new RateLimitException("RATE_LIMIT_EXCEEDED", GENERIC_429_MSG);
        }

        ConcurrentLinkedDeque<Long> userDeque = userRequests.computeIfAbsent(userId, k -> new ConcurrentLinkedDeque<>());
        synchronized (userDeque) {
            prune(userDeque, now - ONE_HOUR_MS);
            if (userDeque.size() >= userPerHour) {
                throw new RateLimitException("RATE_LIMIT_EXCEEDED", GENERIC_429_MSG);
            }
            long minuteCutoff = now - ONE_MINUTE_MS;
            int lastMinCount = 0;
            for (Long ts : userDeque) {
                if (ts >= minuteCutoff) {
                    lastMinCount++;
                }
            }
            if (lastMinCount >= userPerMinute) {
                throw new RateLimitException("RATE_LIMIT_EXCEEDED", GENERIC_429_MSG);
            }
            userDeque.addLast(now);
        }
    }

    public void recordFailureAndCheckLock(Long userId) {
        long now = System.currentTimeMillis();
        ConcurrentLinkedDeque<Long> failures = userFailures.computeIfAbsent(userId, k -> new ConcurrentLinkedDeque<>());
        synchronized (failures) {
            prune(failures, now - ONE_HOUR_MS);
            failures.addLast(now);
            if (failures.size() >= maxFailuresPerHour) {
                userBlockedUntil.put(userId, now + failureLockMs);
                throw new RateLimitException("RATE_LIMIT_EXCEEDED", GENERIC_429_MSG);
            }
        }
    }

    private boolean recordWindow(ConcurrentLinkedDeque<Long> deque, long now, long windowMs, int maxCount) {
        synchronized (deque) {
            prune(deque, now - windowMs);
            if (deque.size() >= maxCount) {
                return false;
            }
            deque.addLast(now);
            return true;
        }
    }

    private void prune(ConcurrentLinkedDeque<Long> deque, long cutoff) {
        Iterator<Long> it = deque.iterator();
        while (it.hasNext()) {
            if (it.next() < cutoff) {
                it.remove();
            } else {
                break;
            }
        }
    }

    public void clear() {
        userRequests.clear();
        ipRequests.clear();
        userFailures.clear();
        userBlockedUntil.clear();
    }
}
