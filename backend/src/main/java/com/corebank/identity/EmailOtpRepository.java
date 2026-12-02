package com.corebank.identity;

import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

import java.time.OffsetDateTime;
import java.util.Optional;

/**
 * Data access layer for simulated email verification OTPs.
 */
@Repository
public class EmailOtpRepository {

    private final JdbcTemplate jdbc;

    private final RowMapper<EmailOtpRecord> rowMapper = (rs, rowNum) -> new EmailOtpRecord(
        rs.getLong("id"),
        rs.getLong("user_id"),
        rs.getString("otp_hash"),
        rs.getObject("expires_at", OffsetDateTime.class),
        rs.getInt("attempt_count"),
        rs.getBoolean("is_resend"),
        rs.getObject("consumed_at", OffsetDateTime.class),
        rs.getObject("created_at", OffsetDateTime.class)
    );

    public EmailOtpRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public Long insert(Long userId, String otpHash, OffsetDateTime expiresAt, boolean isResend) {
        return jdbc.queryForObject(
            "INSERT INTO email_otps (user_id, otp_hash, expires_at, attempt_count, is_resend, created_at) " +
            "VALUES (?, ?, ?, 0, ?, now()) RETURNING id",
            Long.class,
            userId, otpHash, expiresAt, isResend
        );
    }

    public Optional<EmailOtpRecord> findLatestUnconsumedByUserId(Long userId) {
        try {
            return Optional.ofNullable(jdbc.queryForObject(
                "SELECT id, user_id, otp_hash, expires_at, attempt_count, is_resend, consumed_at, created_at " +
                "FROM email_otps WHERE user_id = ? AND consumed_at IS NULL ORDER BY created_at DESC, id DESC LIMIT 1",
                rowMapper,
                userId
            ));
        } catch (EmptyResultDataAccessException e) {
            return Optional.empty();
        }
    }

    public int countResendsInLastHour(Long userId) {
        Integer count = jdbc.queryForObject(
            "SELECT COUNT(*) FROM email_otps " +
            "WHERE user_id = ? AND is_resend = true AND created_at >= (now() - INTERVAL '1 hour')",
            Integer.class,
            userId
        );
        return count != null ? count : 0;
    }

    public void incrementAttemptCount(Long otpId) {
        jdbc.update(
            "UPDATE email_otps SET attempt_count = attempt_count + 1 WHERE id = ?",
            otpId
        );
    }

    public void markConsumed(Long otpId) {
        jdbc.update(
            "UPDATE email_otps SET consumed_at = COALESCE(consumed_at, now()) WHERE id = ?",
            otpId
        );
    }

    public void invalidatePendingOtps(Long userId) {
        jdbc.update(
            "UPDATE email_otps SET consumed_at = now() WHERE user_id = ? AND consumed_at IS NULL",
            userId
        );
    }
}
