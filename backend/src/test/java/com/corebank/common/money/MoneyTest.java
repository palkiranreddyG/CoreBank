package com.corebank.common.money;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class MoneyTest {

    @Test
    @DisplayName("Valid Money with scale 2 created successfully")
    void validMoneyCreation() {
        Money m1 = Money.of(new BigDecimal("100.50"));
        assertThat(m1.amount()).isEqualTo(new BigDecimal("100.50"));
        assertThat(m1.amount().scale()).isEqualTo(2);

        Money m2 = Money.of(new BigDecimal("50"));
        assertThat(m2.amount()).isEqualTo(new BigDecimal("50.00"));
    }

    @Test
    @DisplayName("Money rejects null amount")
    void rejectsNull() {
        assertThatThrownBy(() -> Money.of(null))
            .isInstanceOf(IllegalArgumentException.class)
            .hasMessageContaining("Amount cannot be null");
    }

    @Test
    @DisplayName("Money rejects zero amount")
    void rejectsZero() {
        assertThatThrownBy(() -> Money.of(BigDecimal.ZERO))
            .isInstanceOf(IllegalArgumentException.class)
            .hasMessageContaining("strictly positive");

        assertThatThrownBy(() -> Money.of(new BigDecimal("0.00")))
            .isInstanceOf(IllegalArgumentException.class)
            .hasMessageContaining("strictly positive");
    }

    @Test
    @DisplayName("Money rejects negative amount")
    void rejectsNegative() {
        assertThatThrownBy(() -> Money.of(new BigDecimal("-15.00")))
            .isInstanceOf(IllegalArgumentException.class)
            .hasMessageContaining("strictly positive");
    }

    @Test
    @DisplayName("Money rejects more than 2 decimal places")
    void rejectsMoreThanTwoDecimals() {
        assertThatThrownBy(() -> Money.of(new BigDecimal("100.555")))
            .isInstanceOf(IllegalArgumentException.class)
            .hasMessageContaining("more than 2 decimal places");

        assertThatThrownBy(() -> Money.of(new BigDecimal("0.001")))
            .isInstanceOf(IllegalArgumentException.class)
            .hasMessageContaining("more than 2 decimal places");
    }

    @Test
    @DisplayName("Money rejects amount exceeding maximum limit")
    void rejectsExceedingMaxLimit() {
        assertThatThrownBy(() -> Money.of(new BigDecimal("200000.01"), new BigDecimal("200000.00")))
            .isInstanceOf(IllegalArgumentException.class)
            .hasMessageContaining("exceeds maximum transaction limit");
    }

    @Test
    @DisplayName("Money addition, subtraction and comparison work correctly")
    void arithmeticAndComparison() {
        Money m1 = Money.of(new BigDecimal("150.25"));
        Money m2 = Money.of(new BigDecimal("49.75"));

        Money sum = m1.add(m2);
        assertThat(sum.amount()).isEqualTo(new BigDecimal("200.00"));

        Money diff = m1.subtract(m2);
        assertThat(diff.amount()).isEqualTo(new BigDecimal("100.50"));

        assertThat(m1).isGreaterThan(m2);
        assertThat(m1).isEqualTo(Money.of(new BigDecimal("150.25")));
    }
}

