package com.corebank.interest;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class InterestCalculatorTest {

    private final InterestCalculator calculator = new InterestCalculator();

    @Test
    @DisplayName("Hand-computed ADB: balance changes mid-month")
    void balanceChangesMidMonth() {
        // October 2024 (31 days)
        // Days 1..9: 10,000.00 (9 days)
        // Day 10..31: 15,000.00 (22 days)
        LocalDate start = LocalDate.of(2024, 10, 1);
        LocalDate end = LocalDate.of(2024, 10, 31);
        LocalDate openDate = LocalDate.of(2024, 9, 1);

        Map<LocalDate, BigDecimal> entries = Map.of(
            LocalDate.of(2024, 10, 10), new BigDecimal("15000.00")
        );

        InterestCalculator.CalculationResult result = calculator.calculate(
            start, end, openDate, new BigDecimal("10000.00"), entries, new BigDecimal("3.5000")
        );

        // Sum of balances: 9 * 10000 + 22 * 15000 = 90000 + 330000 = 420000
        // ADB = 420000 / 31 = 13548.38709... -> 13548.39
        assertThat(result.averageDailyBalance()).isEqualByComparingTo("13548.39");

        // Interest: 9 * (10000 * 3.5 / 36500) + 22 * (15000 * 3.5 / 36500) = 40.27397... -> 40.27
        assertThat(result.interestAmount()).isEqualByComparingTo("40.27");
    }

    @Test
    @DisplayName("Hand-computed ADB: account opened mid-month")
    void accountOpenedMidMonth() {
        // October 2024 (31 days)
        // Opened on 2024-10-15 with initial balance 31,000.00
        // Days 1..14: 0 balance (14 days)
        // Days 15..31: 31,000.00 (17 days)
        LocalDate start = LocalDate.of(2024, 10, 1);
        LocalDate end = LocalDate.of(2024, 10, 31);
        LocalDate openDate = LocalDate.of(2024, 10, 15);

        Map<LocalDate, BigDecimal> entries = Map.of(
            LocalDate.of(2024, 10, 15), new BigDecimal("31000.00")
        );

        InterestCalculator.CalculationResult result = calculator.calculate(
            start, end, openDate, BigDecimal.ZERO, entries, new BigDecimal("3.5000")
        );

        // Sum of balances: 17 * 31000 = 527000
        // ADB = 527000 / 31 = 17000.00
        assertThat(result.averageDailyBalance()).isEqualByComparingTo("17000.00");

        // Interest: 17 * (31000 * 3.5 / 36500) = 50.534246... -> 50.53
        assertThat(result.interestAmount()).isEqualByComparingTo("50.53");
    }

    @Test
    @DisplayName("Hand-computed ADB: month with no activity carries forward prior balance")
    void monthWithNoActivity() {
        // October 2024 (31 days)
        // Balance 10,000.00 held all month without activity
        LocalDate start = LocalDate.of(2024, 10, 1);
        LocalDate end = LocalDate.of(2024, 10, 31);
        LocalDate openDate = LocalDate.of(2024, 9, 1);

        InterestCalculator.CalculationResult result = calculator.calculate(
            start, end, openDate, new BigDecimal("10000.00"), Map.of(), new BigDecimal("3.5000")
        );

        assertThat(result.averageDailyBalance()).isEqualByComparingTo("10000.00");
        // 31 * (10000 * 3.5 / 36500) = 29.726027... -> 29.73
        assertThat(result.interestAmount()).isEqualByComparingTo("29.73");
    }

    @Test
    @DisplayName("Hand-computed ADB: February leap vs non-leap year")
    void februaryCalculation() {
        // February 2024 (Leap year, 29 days)
        LocalDate startLeap = LocalDate.of(2024, 2, 1);
        LocalDate endLeap = LocalDate.of(2024, 2, 29);
        InterestCalculator.CalculationResult resultLeap = calculator.calculate(
            startLeap, endLeap, LocalDate.of(2024, 1, 1), new BigDecimal("10000.00"), Map.of(), new BigDecimal("3.5000")
        );
        assertThat(resultLeap.averageDailyBalance()).isEqualByComparingTo("10000.00");
        // 29 * (10000 * 3.5 / 36500) = 27.8082... -> 27.81
        assertThat(resultLeap.interestAmount()).isEqualByComparingTo("27.81");

        // February 2023 (Non-leap year, 28 days)
        LocalDate startNonLeap = LocalDate.of(2023, 2, 1);
        LocalDate endNonLeap = LocalDate.of(2023, 2, 28);
        InterestCalculator.CalculationResult resultNonLeap = calculator.calculate(
            startNonLeap, endNonLeap, LocalDate.of(2023, 1, 1), new BigDecimal("10000.00"), Map.of(), new BigDecimal("3.5000")
        );
        assertThat(resultNonLeap.averageDailyBalance()).isEqualByComparingTo("10000.00");
        // 28 * (10000 * 3.5 / 36500) = 26.8493... -> 26.85
        assertThat(resultNonLeap.interestAmount()).isEqualByComparingTo("26.85");
    }

    @Test
    @DisplayName("Rounding edge: HALF_EVEN rounds x.xx5 to nearest even digit")
    void halfEvenRoundingEdge() {
        // Rate = 7.3000% -> rate / 36500 = 7.3 / 36500 = 0.0002
        // If balance for 1 day = 125.00: 125.00 * 0.0002 = 0.025 -> rounds to 0.02 (2 is even)
        LocalDate start = LocalDate.of(2024, 6, 1);
        LocalDate end = LocalDate.of(2024, 6, 30);
        // Only day 30 has 125.00 balance, days 1..29 are before creation (open date = June 30)
        LocalDate openDate = LocalDate.of(2024, 6, 30);
        Map<LocalDate, BigDecimal> entries1 = Map.of(LocalDate.of(2024, 6, 30), new BigDecimal("125.00"));

        InterestCalculator.CalculationResult result1 = calculator.calculate(
            start, end, openDate, BigDecimal.ZERO, entries1, new BigDecimal("7.3000")
        );
        assertThat(result1.interestAmount()).isEqualByComparingTo("0.02");

        // If balance for 1 day = 175.00: 175.00 * 0.0002 = 0.035 -> rounds to 0.04 (4 is even)
        Map<LocalDate, BigDecimal> entries2 = Map.of(LocalDate.of(2024, 6, 30), new BigDecimal("175.00"));
        InterestCalculator.CalculationResult result2 = calculator.calculate(
            start, end, openDate, BigDecimal.ZERO, entries2, new BigDecimal("7.3000")
        );
        assertThat(result2.interestAmount()).isEqualByComparingTo("0.04");
    }
}

