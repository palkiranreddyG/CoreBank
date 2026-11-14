package com.corebank.admin;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;

/**
 * Utility for parsing dates and timestamps in the Asia/Kolkata business zone.
 */
public final class AdminDateUtils {

    public static final ZoneId BUSINESS_ZONE = ZoneId.of("Asia/Kolkata");

    private AdminDateUtils() {}

    public static OffsetDateTime parseDateOrDateTime(String str, boolean isEndBoundary) {
        if (str == null || str.isBlank()) {
            return null;
        }
        String trimmed = str.trim();
        try {
            return OffsetDateTime.parse(trimmed);
        } catch (DateTimeParseException ignored) {
            // Try as LocalDate
        }

        try {
            LocalDate date = LocalDate.parse(trimmed);
            if (isEndBoundary) {
                return date.plusDays(1).atStartOfDay(BUSINESS_ZONE).toOffsetDateTime();
            } else {
                return date.atStartOfDay(BUSINESS_ZONE).toOffsetDateTime();
            }
        } catch (DateTimeParseException ignored) {
            // Invalid format
        }

        return null;
    }
}

