package com.corebank.ledger;

import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;

/**
 * Data access layer for saved transfer beneficiaries.
 */
@Repository
public class BeneficiaryRepository {

    public record BeneficiaryTarget(Long id, String accountNumber, String nickname) {}

    private final JdbcTemplate jdbc;

    public BeneficiaryRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public int countActiveByCustomerId(Long customerId) {
        Integer count = jdbc.queryForObject(
            "SELECT COUNT(*) FROM beneficiaries WHERE customer_id = ? AND deleted_at IS NULL",
            Integer.class,
            customerId
        );
        return count != null ? count : 0;
    }

    public boolean existsActive(Long customerId, Long beneficiaryAccountId) {
        Integer count = jdbc.queryForObject(
            "SELECT COUNT(*) FROM beneficiaries WHERE customer_id = ? AND beneficiary_account_id = ? AND deleted_at IS NULL",
            Integer.class,
            customerId, beneficiaryAccountId
        );
        return count != null && count > 0;
    }

    public Long insert(Long customerId, Long beneficiaryAccountId, String nickname) {
        return jdbc.queryForObject(
            "INSERT INTO beneficiaries (customer_id, beneficiary_account_id, nickname, created_at) " +
            "VALUES (?, ?, ?, now()) RETURNING id",
            Long.class,
            customerId, beneficiaryAccountId, nickname
        );
    }

    public List<BeneficiaryResponse> findActiveByCustomerId(Long customerId) {
        String sql = """
            SELECT b.id, a.account_number, c.full_name, b.nickname, b.created_at
            FROM beneficiaries b
            JOIN accounts a ON a.id = b.beneficiary_account_id
            JOIN customers c ON c.id = a.customer_id
            WHERE b.customer_id = ? AND b.deleted_at IS NULL
            ORDER BY b.created_at DESC, b.id DESC
        """;
        return jdbc.query(sql, (rs, rowNum) -> {
            String acctNum = rs.getString("account_number");
            String masked = "****" + acctNum.substring(acctNum.length() - 4);
            return new BeneficiaryResponse(
                rs.getLong("id"),
                masked,
                rs.getString("full_name"),
                rs.getString("nickname"),
                rs.getObject("created_at", OffsetDateTime.class)
            );
        }, customerId);
    }

    public Optional<BeneficiaryResponse> findActiveByIdAndCustomerId(Long id, Long customerId) {
        String sql = """
            SELECT b.id, a.account_number, c.full_name, b.nickname, b.created_at
            FROM beneficiaries b
            JOIN accounts a ON a.id = b.beneficiary_account_id
            JOIN customers c ON c.id = a.customer_id
            WHERE b.id = ? AND b.customer_id = ? AND b.deleted_at IS NULL
        """;
        try {
            return Optional.ofNullable(jdbc.queryForObject(sql, (rs, rowNum) -> {
                String acctNum = rs.getString("account_number");
                String masked = "****" + acctNum.substring(acctNum.length() - 4);
                return new BeneficiaryResponse(
                    rs.getLong("id"),
                    masked,
                    rs.getString("full_name"),
                    rs.getString("nickname"),
                    rs.getObject("created_at", OffsetDateTime.class)
                );
            }, id, customerId));
        } catch (EmptyResultDataAccessException e) {
            return Optional.empty();
        }
    }

    public Optional<BeneficiaryTarget> findTargetByIdAndCustomerId(Long id, Long customerId) {
        String sql = """
            SELECT b.id, a.account_number, b.nickname
            FROM beneficiaries b
            JOIN accounts a ON a.id = b.beneficiary_account_id
            WHERE b.id = ? AND b.customer_id = ? AND b.deleted_at IS NULL
        """;
        try {
            return Optional.ofNullable(jdbc.queryForObject(sql, (rs, rowNum) ->
                new BeneficiaryTarget(rs.getLong("id"), rs.getString("account_number"), rs.getString("nickname")),
                id, customerId));
        } catch (EmptyResultDataAccessException e) {
            return Optional.empty();
        }
    }

    public int softDelete(Long id, Long customerId) {
        return jdbc.update(
            "UPDATE beneficiaries SET deleted_at = now() WHERE id = ? AND customer_id = ? AND deleted_at IS NULL",
            id, customerId
        );
    }
}
