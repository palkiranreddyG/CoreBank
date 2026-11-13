package com.corebank.interest;

import com.corebank.account.AccountRecord;
import com.corebank.ledger.LedgerDirection;
import com.corebank.ledger.LedgerRepository;
import com.corebank.ledger.TransactionType;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.YearMonth;
import java.time.format.DateTimeFormatter;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * Handles interest accrual and posting for an individual bank account
 * in its own isolated transaction boundary (Propagation.REQUIRES_NEW).
 */
@Component
public class InterestAccountProcessor {

    private static final String INTEREST_EXPENSE_ACCOUNT_NUMBER = "000000000002";
    private static final DateTimeFormatter YYYYMM_FORMATTER = DateTimeFormatter.ofPattern("yyyyMM");

    private final InterestRepository interestRepository;
    private final LedgerRepository ledgerRepository;
    private final InterestCalculator calculator;
    private final ZoneId businessZone;

    public record ProcessAccountResult(
        Outcome outcome,
        BigDecimal interestAmount
    ) {
        public enum Outcome { CREDITED, SKIPPED, ALREADY_PROCESSED }

        public boolean isCredited() {
            return outcome == Outcome.CREDITED;
        }

        public boolean isSkipped() {
            return outcome == Outcome.SKIPPED;
        }

        public boolean isAlreadyProcessed() {
            return outcome == Outcome.ALREADY_PROCESSED;
        }
    }

    public InterestAccountProcessor(
            InterestRepository interestRepository,
            LedgerRepository ledgerRepository,
            InterestCalculator calculator,
            @Value("${corebank.business-zone:Asia/Kolkata}") String businessZoneStr) {
        this.interestRepository = interestRepository;
        this.ledgerRepository = ledgerRepository;
        this.calculator = calculator;
        this.businessZone = ZoneId.of(businessZoneStr != null ? businessZoneStr : "Asia/Kolkata");
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public ProcessAccountResult processAccount(
            AccountRecord account,
            YearMonth month,
            BigDecimal rate,
            Long adminUserId) {

        LocalDate periodStart = month.atDay(1);
        LocalDate periodEnd = month.atEndOfMonth();
        OffsetDateTime periodStartInstant = periodStart.atStartOfDay(businessZone).toOffsetDateTime();
        OffsetDateTime periodEndInstant = periodEnd.plusDays(1).atStartOfDay(businessZone).toOffsetDateTime();

        // 1. Check existing accrual
        Optional<InterestAccrualRecord> optExisting = interestRepository.findAccrual(account.id(), periodStart);
        if (optExisting.isPresent()) {
            InterestAccrualRecord existing = optExisting.get();
            if ("CREDITED".equals(existing.status()) || "SKIPPED".equals(existing.status())) {
                return new ProcessAccountResult(ProcessAccountResult.Outcome.ALREADY_PROCESSED, BigDecimal.ZERO);
            }
            // If FAILED: will be retried below
        }

        // 2. Pre-locking Eligibility Checks
        if (!"SAVINGS".equalsIgnoreCase(account.type())) {
            saveOrUpdateAccrual(optExisting, account.id(), periodStart, periodEnd,
                BigDecimal.ZERO.setScale(2), rate, BigDecimal.ZERO.setScale(2), null, "SKIPPED", "NOT_SAVINGS_ACCOUNT");
            return new ProcessAccountResult(ProcessAccountResult.Outcome.SKIPPED, BigDecimal.ZERO);
        }

        if ("FROZEN".equalsIgnoreCase(account.status())) {
            saveOrUpdateAccrual(optExisting, account.id(), periodStart, periodEnd,
                BigDecimal.ZERO.setScale(2), rate, BigDecimal.ZERO.setScale(2), null, "SKIPPED", "ACCOUNT_FROZEN");
            return new ProcessAccountResult(ProcessAccountResult.Outcome.SKIPPED, BigDecimal.ZERO);
        }

        if ("CLOSED".equalsIgnoreCase(account.status())) {
            saveOrUpdateAccrual(optExisting, account.id(), periodStart, periodEnd,
                BigDecimal.ZERO.setScale(2), rate, BigDecimal.ZERO.setScale(2), null, "SKIPPED", "ACCOUNT_CLOSED");
            return new ProcessAccountResult(ProcessAccountResult.Outcome.SKIPPED, BigDecimal.ZERO);
        }

        if (!"ACTIVE".equalsIgnoreCase(account.status())) {
            saveOrUpdateAccrual(optExisting, account.id(), periodStart, periodEnd,
                BigDecimal.ZERO.setScale(2), rate, BigDecimal.ZERO.setScale(2), null, "SKIPPED", "ACCOUNT_INACTIVE");
            return new ProcessAccountResult(ProcessAccountResult.Outcome.SKIPPED, BigDecimal.ZERO);
        }

        LocalDate accountCreatedDate = account.createdAt().atZoneSameInstant(businessZone).toLocalDate();
        if (accountCreatedDate.isAfter(periodEnd)) {
            saveOrUpdateAccrual(optExisting, account.id(), periodStart, periodEnd,
                BigDecimal.ZERO.setScale(2), rate, BigDecimal.ZERO.setScale(2), null, "SKIPPED", "ACCOUNT_OPENED_AFTER_PERIOD");
            return new ProcessAccountResult(ProcessAccountResult.Outcome.SKIPPED, BigDecimal.ZERO);
        }

        // 3. Compute ADB and Interest
        BigDecimal balanceBefore = interestRepository.findBalanceBefore(account.id(), periodStartInstant)
            .orElse(BigDecimal.ZERO);

        List<InterestRepository.EntrySnapshot> entries =
            interestRepository.findPeriodLedgerEntries(account.id(), periodStartInstant, periodEndInstant);

        Map<LocalDate, BigDecimal> lastBalancePerDay = new LinkedHashMap<>();
        for (InterestRepository.EntrySnapshot entry : entries) {
            LocalDate day = entry.postedAt().atZoneSameInstant(businessZone).toLocalDate();
            lastBalancePerDay.put(day, entry.balanceAfter());
        }

        InterestCalculator.CalculationResult calc = calculator.calculate(
            periodStart, periodEnd, accountCreatedDate, balanceBefore, lastBalancePerDay, rate
        );

        if (calc.averageDailyBalance().compareTo(BigDecimal.ZERO) <= 0) {
            saveOrUpdateAccrual(optExisting, account.id(), periodStart, periodEnd,
                calc.averageDailyBalance(), rate, BigDecimal.ZERO.setScale(2), null, "SKIPPED", "ZERO_BALANCE");
            return new ProcessAccountResult(ProcessAccountResult.Outcome.SKIPPED, BigDecimal.ZERO);
        }

        if (calc.interestAmount().compareTo(new BigDecimal("0.01")) < 0) {
            saveOrUpdateAccrual(optExisting, account.id(), periodStart, periodEnd,
                calc.averageDailyBalance(), rate, BigDecimal.ZERO.setScale(2), null, "SKIPPED", "INTEREST_BELOW_MINIMUM");
            return new ProcessAccountResult(ProcessAccountResult.Outcome.SKIPPED, BigDecimal.ZERO);
        }

        // 4. Eligible for credit posting: Lock rows in ascending order
        AccountRecord interestExpense = ledgerRepository.findSystemAccountByNumber(INTEREST_EXPENSE_ACCOUNT_NUMBER)
            .orElseThrow(() -> new IllegalStateException("System account " + INTEREST_EXPENSE_ACCOUNT_NUMBER + " not found"));

        Long firstId = Math.min(account.id(), interestExpense.id());
        Long secondId = Math.max(account.id(), interestExpense.id());

        ledgerRepository.setLockTimeout("5s");
        ledgerRepository.findAccountByIdForUpdate(firstId).orElseThrow();
        ledgerRepository.findAccountByIdForUpdate(secondId).orElseThrow();

        AccountRecord lockedAccount = ledgerRepository.findAccountByIdForUpdate(account.id()).orElseThrow();
        AccountRecord lockedExpense = ledgerRepository.findAccountByIdForUpdate(interestExpense.id()).orElseThrow();

        // Validate state AFTER acquiring lock
        if (!"ACTIVE".equalsIgnoreCase(lockedAccount.status())) {
            saveOrUpdateAccrual(optExisting, account.id(), periodStart, periodEnd,
                calc.averageDailyBalance(), rate, BigDecimal.ZERO.setScale(2), null, "SKIPPED", "ACCOUNT_" + lockedAccount.status());
            return new ProcessAccountResult(ProcessAccountResult.Outcome.SKIPPED, BigDecimal.ZERO);
        }

        // Insert initial accrual record if not already present
        Long accrualId;
        if (optExisting.isPresent()) {
            accrualId = optExisting.get().id();
        } else {
            accrualId = interestRepository.insertAccrual(
                account.id(), periodStart, periodEnd, calc.averageDailyBalance(), rate,
                calc.interestAmount(), null, "FAILED", "PROCESSING"
            );
        }

        // Post transaction
        String reference = "INT-" + account.id() + "-" + month.format(YYYYMM_FORMATTER);
        BigDecimal interest = calc.interestAmount();

        Long txnId = ledgerRepository.createTransaction(
            reference,
            TransactionType.INTEREST.name(),
            interest,
            "Monthly interest for " + month,
            adminUserId
        );

        // Update balances and ledger entries
        BigDecimal expenseNewBal = lockedExpense.balance().subtract(interest);
        BigDecimal accountNewBal = lockedAccount.balance().add(interest);

        ledgerRepository.createLedgerEntry(txnId, lockedExpense.id(), LedgerDirection.DEBIT.name(), interest, expenseNewBal);
        ledgerRepository.createLedgerEntry(txnId, lockedAccount.id(), LedgerDirection.CREDIT.name(), interest, accountNewBal);

        ledgerRepository.updateAccountBalance(lockedExpense.id(), expenseNewBal);
        ledgerRepository.updateAccountBalance(lockedAccount.id(), accountNewBal);

        // Update accrual to CREDITED
        interestRepository.updateAccrual(
            accrualId, calc.averageDailyBalance(), rate, interest, txnId, "CREDITED", null
        );

        return new ProcessAccountResult(ProcessAccountResult.Outcome.CREDITED, interest);
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void recordFailure(Long accountId, YearMonth month, BigDecimal rate, String failureReason) {
        LocalDate periodStart = month.atDay(1);
        LocalDate periodEnd = month.atEndOfMonth();
        String sanitized = failureReason;
        if (sanitized != null && sanitized.length() > 300) {
            sanitized = sanitized.substring(0, 300);
        }
        interestRepository.upsertFailedAccrual(accountId, periodStart, periodEnd, rate, sanitized);
    }

    private void saveOrUpdateAccrual(
            Optional<InterestAccrualRecord> optExisting,
            Long accountId,
            LocalDate periodStart,
            LocalDate periodEnd,
            BigDecimal adb,
            BigDecimal rate,
            BigDecimal interestAmount,
            Long transactionId,
            String status,
            String failureReason) {
        if (optExisting.isPresent()) {
            interestRepository.updateAccrual(
                optExisting.get().id(), adb, rate, interestAmount, transactionId, status, failureReason
            );
        } else {
            interestRepository.insertAccrual(
                accountId, periodStart, periodEnd, adb, rate, interestAmount, transactionId, status, failureReason
            );
        }
    }
}

