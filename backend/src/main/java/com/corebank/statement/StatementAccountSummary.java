package com.corebank.statement;

/**
 * Account summary within a statement response.
 */
public record StatementAccountSummary(
    String accountNumber,
    String type
) {
    public String getMaskedAccountNumber() {
        return accountNumber;
    }

    public String getNumber() {
        return accountNumber;
    }
}

