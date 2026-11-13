package com.corebank.account;

import com.corebank.common.error.BusinessException;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class AccountStatusTest {

    @Test
    @DisplayName("Valid transition: ACTIVE -> FROZEN")
    void activeToFrozenValid() {
        assertThat(AccountStatus.ACTIVE.canTransitionTo(AccountStatus.FROZEN)).isTrue();
        AccountStatus.ACTIVE.validateTransition(AccountStatus.FROZEN, BigDecimal.ZERO);
        AccountStatus.ACTIVE.validateTransition(AccountStatus.FROZEN, new BigDecimal("150.00"));
    }

    @Test
    @DisplayName("Valid transition: FROZEN -> ACTIVE")
    void frozenToActiveValid() {
        assertThat(AccountStatus.FROZEN.canTransitionTo(AccountStatus.ACTIVE)).isTrue();
        AccountStatus.FROZEN.validateTransition(AccountStatus.ACTIVE, BigDecimal.ZERO);
        AccountStatus.FROZEN.validateTransition(AccountStatus.ACTIVE, new BigDecimal("500.00"));
    }

    @Test
    @DisplayName("Valid transition: ACTIVE -> CLOSED when balance is exactly zero")
    void activeToClosedValidWhenZeroBalance() {
        assertThat(AccountStatus.ACTIVE.canTransitionTo(AccountStatus.CLOSED)).isTrue();
        AccountStatus.ACTIVE.validateTransition(AccountStatus.CLOSED, BigDecimal.ZERO);
    }

    @Test
    @DisplayName("Valid transition: FROZEN -> CLOSED when balance is exactly zero")
    void frozenToClosedValidWhenZeroBalance() {
        assertThat(AccountStatus.FROZEN.canTransitionTo(AccountStatus.CLOSED)).isTrue();
        AccountStatus.FROZEN.validateTransition(AccountStatus.CLOSED, BigDecimal.ZERO);
    }

    @Test
    @DisplayName("Invalid transition: ACTIVE -> CLOSED when balance is non-zero throws 422 BusinessException")
    void activeToClosedThrowsWhenNonZeroBalance() {
        assertThatThrownBy(() -> AccountStatus.ACTIVE.validateTransition(AccountStatus.CLOSED, new BigDecimal("100.00")))
            .isInstanceOf(BusinessException.class)
            .hasMessageContaining("Account cannot be closed with non-zero balance");
    }

    @Test
    @DisplayName("Invalid transition: FROZEN -> CLOSED when balance is non-zero throws 422 BusinessException")
    void frozenToClosedThrowsWhenNonZeroBalance() {
        assertThatThrownBy(() -> AccountStatus.FROZEN.validateTransition(AccountStatus.CLOSED, new BigDecimal("0.01")))
            .isInstanceOf(BusinessException.class)
            .hasMessageContaining("Account cannot be closed with non-zero balance");
    }

    @Test
    @DisplayName("Invalid self-transitions: ACTIVE -> ACTIVE and FROZEN -> FROZEN throw 422")
    void invalidSelfTransitionsThrow() {
        assertThat(AccountStatus.ACTIVE.canTransitionTo(AccountStatus.ACTIVE)).isFalse();
        assertThatThrownBy(() -> AccountStatus.ACTIVE.validateTransition(AccountStatus.ACTIVE, BigDecimal.ZERO))
            .isInstanceOf(BusinessException.class);

        assertThat(AccountStatus.FROZEN.canTransitionTo(AccountStatus.FROZEN)).isFalse();
        assertThatThrownBy(() -> AccountStatus.FROZEN.validateTransition(AccountStatus.FROZEN, BigDecimal.ZERO))
            .isInstanceOf(BusinessException.class);
    }

    @Test
    @DisplayName("Terminal state: CLOSED cannot transition to any status")
    void closedIsTerminal() {
        assertThat(AccountStatus.CLOSED.canTransitionTo(AccountStatus.ACTIVE)).isFalse();
        assertThat(AccountStatus.CLOSED.canTransitionTo(AccountStatus.FROZEN)).isFalse();
        assertThat(AccountStatus.CLOSED.canTransitionTo(AccountStatus.CLOSED)).isFalse();

        assertThatThrownBy(() -> AccountStatus.CLOSED.validateTransition(AccountStatus.ACTIVE, BigDecimal.ZERO))
            .isInstanceOf(BusinessException.class);
        assertThatThrownBy(() -> AccountStatus.CLOSED.validateTransition(AccountStatus.FROZEN, BigDecimal.ZERO))
            .isInstanceOf(BusinessException.class);
        assertThatThrownBy(() -> AccountStatus.CLOSED.validateTransition(AccountStatus.CLOSED, BigDecimal.ZERO))
            .isInstanceOf(BusinessException.class);
    }

    @Test
    @DisplayName("LuhnUtils calculates valid check digits and validates 12-digit account numbers")
    void luhnAlgorithmValidation() {
        String seqPayload = "10000000001";
        int checkDigit = LuhnUtils.calculateCheckDigit(seqPayload);
        String accountNumber = seqPayload + checkDigit;

        assertThat(accountNumber).hasSize(12);
        assertThat(accountNumber).matches("^[0-9]{12}$");
        assertThat(LuhnUtils.validateLuhn(accountNumber)).isTrue();

        // Tampered account number fails Luhn check
        String tampered = accountNumber.substring(0, 11) + ((checkDigit + 1) % 10);
        assertThat(LuhnUtils.validateLuhn(tampered)).isFalse();
    }
}

