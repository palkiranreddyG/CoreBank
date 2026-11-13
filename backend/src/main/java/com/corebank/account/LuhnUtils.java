package com.corebank.account;

/**
 * Utility functions for 12-digit account number generation, Luhn check digit computation,
 * validation, and privacy masking.
 */
public final class LuhnUtils {

    private LuhnUtils() {}

    /**
     * Calculates the Luhn check digit for an 11-digit numeric payload string.
     * In the resulting 12-digit account number, the check digit occupies position 1 (from right),
     * and odd positions from right in the payload (positions 2, 4, 6... in 12-digit number) are doubled.
     */
    public static int calculateCheckDigit(String payload) {
        if (payload == null || payload.length() != 11 || !payload.matches("^[0-9]{11}$")) {
            throw new IllegalArgumentException("Payload must be exactly 11 numeric digits");
        }
        int sum = 0;
        for (int i = 0; i < 11; i++) {
            int digit = payload.charAt(10 - i) - '0';
            // i=0 is payload's last digit, which becomes index 2 from right in the 12-digit number (doubled)
            if (i % 2 == 0) {
                digit *= 2;
                if (digit > 9) {
                    digit -= 9;
                }
            }
            sum += digit;
        }
        return (10 - (sum % 10)) % 10;
    }

    /**
     * Formats an 11-digit sequence value and computes the 12th Luhn check digit.
     */
    public static String generateAccountNumber(Long sequenceValue) {
        if (sequenceValue == null || sequenceValue < 0) {
            throw new IllegalArgumentException("Sequence value cannot be negative or null");
        }
        String payload = String.format("%011d", sequenceValue);
        if (payload.length() != 11) {
            throw new IllegalStateException("Sequence value exceeds 11-digit range: " + sequenceValue);
        }
        int checkDigit = calculateCheckDigit(payload);
        return payload + checkDigit;
    }

    /**
     * Validates a 12-digit account number using the standard Luhn algorithm.
     */
    public static boolean validateLuhn(String accountNumber) {
        if (accountNumber == null || accountNumber.length() != 12 || !accountNumber.matches("^[0-9]{12}$")) {
            return false;
        }
        int sum = 0;
        for (int i = 0; i < 12; i++) {
            int digit = accountNumber.charAt(11 - i) - '0';
            // Even index from right (i=1, 3, 5, 7, 9, 11) is doubled
            if (i % 2 == 1) {
                digit *= 2;
                if (digit > 9) {
                    digit -= 9;
                }
            }
            sum += digit;
        }
        return sum % 10 == 0;
    }

    /**
     * Masks an account number for non-owner presentation (e.g. "********1234").
     */
    public static String mask(String accountNumber) {
        if (accountNumber == null || accountNumber.length() < 4) {
            return "************";
        }
        return "*".repeat(accountNumber.length() - 4) + accountNumber.substring(accountNumber.length() - 4);
    }
}

