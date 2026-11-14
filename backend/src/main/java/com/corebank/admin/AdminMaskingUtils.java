package com.corebank.admin;

import com.corebank.account.LuhnUtils;

/**
 * Utility for masking personal identifiers and account numbers in administrative reports.
 */
public final class AdminMaskingUtils {

    private AdminMaskingUtils() {}

    /**
     * Masks the middle of an email address to protect privacy.
     * Example: "customer@domain.com" -> "c***r@domain.com".
     */
    public static String maskEmail(String email) {
        if (email == null || email.isBlank()) {
            return email;
        }
        int atIndex = email.indexOf('@');
        if (atIndex <= 0) {
            return "***";
        }
        String local = email.substring(0, atIndex);
        String domain = email.substring(atIndex);
        if (local.length() <= 1) {
            return local + "***" + domain;
        } else if (local.length() == 2) {
            return local.charAt(0) + "***" + domain;
        } else {
            return local.charAt(0) + "***" + local.charAt(local.length() - 1) + domain;
        }
    }

    /**
     * Masks all but the last 4 digits of a phone number.
     * Example: "9876543210" -> "******3210".
     */
    public static String maskPhone(String phone) {
        if (phone == null || phone.isBlank()) {
            return phone;
        }
        if (phone.length() <= 4) {
            return "****";
        }
        return "*".repeat(phone.length() - 4) + phone.substring(phone.length() - 4);
    }

    /**
     * Masks account number (e.g. "********1234").
     */
    public static String maskAccount(String accountNumber) {
        return LuhnUtils.mask(accountNumber);
    }
}

