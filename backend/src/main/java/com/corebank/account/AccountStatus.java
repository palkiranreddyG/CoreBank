package com.corebank.account;

import com.corebank.common.error.BusinessException;

import java.math.BigDecimal;

/**
 * Domain state machine governing account lifecycle transitions.
 * Transitions:
 * ACTIVE -> FROZEN, ACTIVE -> CLOSED
 * FROZEN -> ACTIVE, FROZEN -> CLOSED
 * CLOSED is a terminal state.
 */
public enum AccountStatus {
    ACTIVE,
    FROZEN,
    CLOSED;

    public boolean canTransitionTo(AccountStatus target) {
        if (target == null) {
            return false;
        }
        if (this == ACTIVE) {
            return target == FROZEN || target == CLOSED;
        }
        if (this == FROZEN) {
            return target == ACTIVE || target == CLOSED;
        }
        return false;
    }

    public void validateTransition(AccountStatus target, BigDecimal balance) {
        if (!canTransitionTo(target)) {
            throw new BusinessException(
                "INVALID_ACCOUNT_STATUS_TRANSITION",
                "Cannot transition account status from " + this + " to " + target
            );
        }
        if (target == CLOSED) {
            if (balance == null || balance.compareTo(BigDecimal.ZERO) != 0) {
                throw new BusinessException(
                    "ACCOUNT_CLOSURE_NON_ZERO_BALANCE",
                    "Account cannot be closed with non-zero balance: " + balance
                );
            }
        }
    }
}

