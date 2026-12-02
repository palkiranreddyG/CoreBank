package com.corebank.identity;

import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

import java.time.OffsetDateTime;
import java.util.Optional;

/**
 * Data access layer for user MPIN credentials and lockout state.
 */
@Repository
public class MpinRepository {

    private final JdbcTemplate jdbc;

    private final RowMapper<MpinRecord> rowMapper = (rs, rowNum) -> new MpinRecord(
        rs.getLong("user_id"),
        rs.getString("mpin_hash"),
        rs.getInt("failed_attempts"),
        rs.getObject("locked_until", OffsetDateTime.class),
        rs.getObject("created_at", OffsetDateTime.class),
        rs.getObject("updated_at", OffsetDateTime.class)
    );

    public MpinRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public Optional<MpinRecord> findByUserId(Long userId) {
        try {
            return Optional.ofNullable(jdbc.queryForObject(
                "SELECT user_id, mpin_hash, failed_attempts, locked_until, created_at, updated_at " +
                "FROM user_mpins WHERE user_id = ?",
                rowMapper,
                userId
            ));
        } catch (EmptyResultDataAccessException e) {
            return Optional.empty();
        }
    }

    public void insert(Long userId, String mpinHash) {
        jdbc.update(
            "INSERT INTO user_mpins (user_id, mpin_hash, failed_attempts, created_at, updated_at) " +
            "VALUES (?, ?, 0, now(), now())",
            userId, mpinHash
        );
    }

    public void updateHashAndReset(Long userId, String newHash) {
        jdbc.update(
            "UPDATE user_mpins SET mpin_hash = ?, failed_attempts = 0, locked_until = NULL, updated_at = now() " +
            "WHERE user_id = ?",
            newHash, userId
        );
    }

    public void updateFailedAttempts(Long userId, int failedAttempts, OffsetDateTime lockedUntil) {
        jdbc.update(
            "UPDATE user_mpins SET failed_attempts = ?, locked_until = ?, updated_at = now() WHERE user_id = ?",
            failedAttempts, lockedUntil, userId
        );
    }

    public void resetFailedAttempts(Long userId) {
        jdbc.update(
            "UPDATE user_mpins SET failed_attempts = 0, locked_until = NULL, updated_at = now() WHERE user_id = ?",
            userId
        );
    }
}
