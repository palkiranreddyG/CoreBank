package com.corebank.interest;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.YearMonth;
import java.time.ZoneId;

/**
 * Scheduled job executing monthly interest calculations on the 1st of every month
 * at 02:00 Asia/Kolkata for the previous calendar month.
 *
 * Runs as a single instance job without ShedLock (documented in ADR-018).
 */
@Component
@ConditionalOnProperty(name = "corebank.interest.enabled", havingValue = "true", matchIfMissing = true)
public class InterestScheduler {

    private static final Logger log = LoggerFactory.getLogger(InterestScheduler.class);

    private final InterestService interestService;
    private final ZoneId businessZone;

    public InterestScheduler(
            InterestService interestService,
            @Value("${corebank.business-zone:Asia/Kolkata}") String businessZoneStr) {
        this.interestService = interestService;
        this.businessZone = ZoneId.of(businessZoneStr != null ? businessZoneStr : "Asia/Kolkata");
    }

    @Scheduled(cron = "0 0 2 1 * *", zone = "Asia/Kolkata")
    public void runMonthlyInterest() {
        YearMonth previousMonth = YearMonth.now(businessZone).minusMonths(1);
        log.info("Starting scheduled monthly interest job for month={}", previousMonth);
        try {
            InterestRunResult result = interestService.runForMonth(previousMonth, null);
            log.info("Scheduled monthly interest job completed for month={}: {}", previousMonth, result);
        } catch (Exception e) {
            log.error("Scheduled monthly interest job failed for month={}", previousMonth, e);
        }
    }
}

