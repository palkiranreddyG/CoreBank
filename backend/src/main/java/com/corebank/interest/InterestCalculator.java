package com.corebank.interest;

import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.math.MathContext;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.Map;

/**
 * Pure calculation logic for daily balances, average daily balance (ADB),
 * and monthly interest according to the Indian banking standard conventions.
 */
@Component
public class InterestCalculator {

    private static final BigDecimal DIVISOR_36500 = new BigDecimal("36500");

    public record CalculationResult(
        BigDecimal averageDailyBalance,
        BigDecimal interestAmount
    ) {}

    /**
     * Calculates ADB and monthly interest for a given calendar month.
     *
     * @param periodStart                  first day of the month
     * @param periodEnd                    last day of the month
     * @param accountOpenDateInZone        account creation date in Asia/Kolkata
     * @param initialBalanceBeforePeriod   balance at the end of the day preceding periodStart (or 0)
     * @param lastBalancePerDay            map of calendar day to end-of-day balance_after for days with ledger entries
     * @param annualRate                   annual interest rate percentage (e.g. 3.5000)
     * @return calculation result with average daily balance and rounded monthly interest
     */
    public CalculationResult calculate(
            LocalDate periodStart,
            LocalDate periodEnd,
            LocalDate accountOpenDateInZone,
            BigDecimal initialBalanceBeforePeriod,
            Map<LocalDate, BigDecimal> lastBalancePerDay,
            BigDecimal annualRate) {

        int daysInMonth = periodStart.lengthOfMonth();
        BigDecimal currentBalance = initialBalanceBeforePeriod != null ? initialBalanceBeforePeriod : BigDecimal.ZERO;
        BigDecimal sumOfDailyBalances = BigDecimal.ZERO;
        BigDecimal sumOfDailyInterest = BigDecimal.ZERO;

        for (LocalDate day = periodStart; !day.isAfter(periodEnd); day = day.plusDays(1)) {
            // Days before creation count as 0 balance
            if (accountOpenDateInZone != null && day.isBefore(accountOpenDateInZone)) {
                continue;
            }

            if (lastBalancePerDay != null && lastBalancePerDay.containsKey(day)) {
                currentBalance = lastBalancePerDay.get(day);
            }

            if (currentBalance != null && currentBalance.compareTo(BigDecimal.ZERO) > 0) {
                sumOfDailyBalances = sumOfDailyBalances.add(currentBalance);
                // daily interest = balance * rate / 100 / 365 (no per-day rounding)
                BigDecimal dailyInterest = currentBalance.multiply(annualRate).divide(DIVISOR_36500, MathContext.DECIMAL128);
                sumOfDailyInterest = sumOfDailyInterest.add(dailyInterest);
            }
        }

        BigDecimal averageDailyBalance = sumOfDailyBalances.divide(
            BigDecimal.valueOf(daysInMonth), 2, RoundingMode.HALF_EVEN
        );

        BigDecimal roundedInterest = sumOfDailyInterest.setScale(2, RoundingMode.HALF_EVEN);

        return new CalculationResult(averageDailyBalance, roundedInterest);
    }
}

