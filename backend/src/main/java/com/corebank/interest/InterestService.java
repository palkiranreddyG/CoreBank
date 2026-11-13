package com.corebank.interest;

import com.corebank.account.AccountRecord;
import com.corebank.audit.AuditService;
import com.corebank.common.error.BusinessException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Map;

/**
 * Service orchestrating interest configuration administration and monthly
 * interest calculation and credit posting runs.
 */
@Service
public class InterestService {

    private static final Logger log = LoggerFactory.getLogger(InterestService.class);

    private final InterestRepository interestRepository;
    private final InterestAccountProcessor accountProcessor;
    private final AuditService auditService;
    private final ZoneId businessZone;

    public InterestService(
            InterestRepository interestRepository,
            InterestAccountProcessor accountProcessor,
            AuditService auditService,
            @Value("${corebank.business-zone:Asia/Kolkata}") String businessZoneStr) {
        this.interestRepository = interestRepository;
        this.accountProcessor = accountProcessor;
        this.auditService = auditService;
        this.businessZone = ZoneId.of(businessZoneStr != null ? businessZoneStr : "Asia/Kolkata");
    }

    public InterestRunResult runForMonth(YearMonth month, Long adminUserId) {
        YearMonth currentMonth = YearMonth.now(businessZone);
        if (!month.isBefore(currentMonth)) {
            throw new BusinessException(
                "INVALID_PERIOD",
                "Interest can only be run for past calendar months. Current month is " + currentMonth
            );
        }

        LocalDate periodStart = month.atDay(1);
        BigDecimal annualRate = interestRepository.findLatestRate(periodStart)
            .orElseThrow(() -> new BusinessException(
                "NO_INTEREST_CONFIG",
                "No active interest configuration found effective on or before " + periodStart
            ));

        List<AccountRecord> accounts = interestRepository.findCustomerAccounts();

        int processed = 0;
        int credited = 0;
        int skipped = 0;
        int failed = 0;
        BigDecimal totalInterest = BigDecimal.ZERO;

        for (AccountRecord account : accounts) {
            try {
                InterestAccountProcessor.ProcessAccountResult result =
                    accountProcessor.processAccount(account, month, annualRate, adminUserId);

                if (result.isCredited()) {
                    credited++;
                    totalInterest = totalInterest.add(result.interestAmount());
                } else {
                    skipped++;
                }
                processed++;
            } catch (DataIntegrityViolationException e) {
                // Accrual or reference conflict -> skip quietly as already processed
                log.info("Interest conflict for account {} in month {}: already processed.", account.id(), month);
                skipped++;
                processed++;
            } catch (Exception e) {
                log.error("Failed to process interest for account {}: {}", account.id(), e.getMessage());
                try {
                    accountProcessor.recordFailure(account.id(), month, annualRate, e.getMessage());
                } catch (Exception ex) {
                    log.error("Failed to persist failure accrual for account {}: {}", account.id(), ex.getMessage());
                }
                failed++;
                processed++;
            }
        }

        InterestRunResult runResult = new InterestRunResult(
            processed,
            credited,
            skipped,
            failed,
            totalInterest.setScale(2, RoundingMode.HALF_EVEN)
        );

        auditService.record(
            adminUserId,
            "INTEREST_RUN",
            "INTEREST",
            month.toString(),
            Map.of(
                "month", month.toString(),
                "annualRate", annualRate.toString(),
                "processed", runResult.processed(),
                "credited", runResult.credited(),
                "skipped", runResult.skipped(),
                "failed", runResult.failed(),
                "totalInterest", runResult.totalInterest().toString()
            )
        );

        return runResult;
    }

    public List<InterestConfigResponse> getConfigurations() {
        return interestRepository.findAllConfigurations();
    }

    public InterestConfigResponse createConfiguration(SetInterestConfigRequest request, Long adminUserId) {
        LocalDate today = LocalDate.now(businessZone);
        if (request.effectiveFrom().isBefore(today)) {
            throw new BusinessException(
                "INVALID_EFFECTIVE_DATE",
                "Effective date must be today or in the future: " + request.effectiveFrom()
            );
        }

        if (interestRepository.existsConfigurationForEffectiveDate(request.effectiveFrom())) {
            throw new BusinessException(
                "CONFIG_EXISTS",
                "Interest configuration already exists for effective date: " + request.effectiveFrom()
            );
        }

        Long id = interestRepository.createConfiguration(
            request.annualRate(),
            request.effectiveFrom(),
            adminUserId
        );

        auditService.record(
            adminUserId,
            "INTEREST_CONFIG_CREATE",
            "INTEREST_CONFIG",
            id.toString(),
            Map.of(
                "annualRate", request.annualRate().toString(),
                "effectiveFrom", request.effectiveFrom().toString()
            )
        );

        return new InterestConfigResponse(
            id,
            request.annualRate(),
            request.effectiveFrom(),
            OffsetDateTime.now(ZoneId.of("UTC")).format(DateTimeFormatter.ISO_OFFSET_DATE_TIME)
        );
    }
}

