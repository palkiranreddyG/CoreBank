package com.corebank.common.money;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.Objects;

/**
 * Immutable value object representing financial currency amounts in INR.
 * Enforces scale 2, RoundingMode.HALF_EVEN, non-null, non-negative, non-zero,
 * maximum 2 decimal places, and a configurable maximum limit.
 */
public final class Money implements Comparable<Money> {

    public static final RoundingMode DEFAULT_ROUNDING = RoundingMode.HALF_EVEN;
    public static final int SCALE = 2;
    public static final BigDecimal DEFAULT_MAX_LIMIT = new BigDecimal("200000.00");

    private final BigDecimal amount;

    private Money(BigDecimal amount) {
        this.amount = amount;
    }

    public static Money of(BigDecimal rawAmount, BigDecimal maxTransactionLimit) {
        if (rawAmount == null) {
            throw new IllegalArgumentException("Amount cannot be null");
        }
        if (rawAmount.scale() > SCALE) {
            throw new IllegalArgumentException("Amount cannot have more than " + SCALE + " decimal places: " + rawAmount);
        }
        if (rawAmount.compareTo(BigDecimal.ZERO) <= 0) {
            throw new IllegalArgumentException("Amount must be strictly positive: " + rawAmount);
        }
        BigDecimal scaled = rawAmount.setScale(SCALE, DEFAULT_ROUNDING);
        if (maxTransactionLimit != null && scaled.compareTo(maxTransactionLimit) > 0) {
            throw new IllegalArgumentException("Amount " + scaled + " exceeds maximum transaction limit of " + maxTransactionLimit);
        }
        return new Money(scaled);
    }

    public static Money of(BigDecimal rawAmount) {
        return of(rawAmount, DEFAULT_MAX_LIMIT);
    }

    public BigDecimal amount() {
        return amount;
    }

    public Money add(Money other) {
        Objects.requireNonNull(other, "other money cannot be null");
        return new Money(this.amount.add(other.amount).setScale(SCALE, DEFAULT_ROUNDING));
    }

    public Money subtract(Money other) {
        Objects.requireNonNull(other, "other money cannot be null");
        return new Money(this.amount.subtract(other.amount).setScale(SCALE, DEFAULT_ROUNDING));
    }

    @Override
    public int compareTo(Money o) {
        return this.amount.compareTo(o.amount);
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (o == null || getClass() != o.getClass()) return false;
        Money money = (Money) o;
        return amount.compareTo(money.amount) == 0;
    }

    @Override
    public int hashCode() {
        return Objects.hash(amount.stripTrailingZeros());
    }

    @Override
    public String toString() {
        return amount.toPlainString();
    }
}

