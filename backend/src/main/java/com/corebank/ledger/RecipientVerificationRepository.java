package com.corebank.ledger;

import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

import java.time.OffsetDateTime;
import java.util.Optional;

/**
 * Data access layer for short-lived recipient verification tokens.
 */
@Repository
public class RecipientVerificationRepository {

    private final JdbcTemplate jdbc;

    private final RowMapper<RecipientVerificationTokenRecord> rowMapper = (rs, rowNum) ->
        new RecipientVerificationTokenRecord(
            rs.getLong("id"),
            rs.getString("token_hash"),
            rs.getLong("caller_user_id"),
            rs.getLong("recipient_account_id"),
            rs.getObject("expires_at", OffsetDateTime.class),
            rs.getObject("used_at", OffsetDateTime.class),
            rs.getObject("created_at", OffsetDateTime.class)
        );

    public RecipientVerificationRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public Long insert(String tokenHash, Long callerUserId, Long recipientAccountId, OffsetDateTime expiresAt) {
        return jdbc.queryForObject(
            "INSERT INTO recipient_verification_tokens (token_hash, caller_user_id, recipient_account_id, expires_at, created_at) " +
            "VALUES (?, ?, ?, ?, now()) RETURNING id",
            Long.class,
            tokenHash, callerUserId, recipientAccountId, expiresAt
        );
    }

    public Optional<RecipientVerificationTokenRecord> findByHashForUpdate(String tokenHash) {
        try {
            return Optional.ofNullable(jdbc.queryForObject(
                "SELECT id, token_hash, caller_user_id, recipient_account_id, expires_at, used_at, created_at " +
                "FROM recipient_verification_tokens WHERE token_hash = ? FOR UPDATE",
                rowMapper,
                tokenHash
            ));
        } catch (EmptyResultDataAccessException e) {
            return Optional.empty();
        }
    }

    public Optional<RecipientVerificationTokenRecord> findByHash(String tokenHash) {
        try {
            return Optional.ofNullable(jdbc.queryForObject(
                "SELECT id, token_hash, caller_user_id, recipient_account_id, expires_at, used_at, created_at " +
                "FROM recipient_verification_tokens WHERE token_hash = ?",
                rowMapper,
                tokenHash
            ));
        } catch (EmptyResultDataAccessException e) {
            return Optional.empty();
        }
    }

    public void markUsed(Long id) {
        jdbc.update(
            "UPDATE recipient_verification_tokens SET used_at = now() WHERE id = ?",
            id
        );
    }
}
