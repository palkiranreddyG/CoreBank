package com.corebank.identity;

import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * Data access layer for users, customer profiles, roles, and refresh tokens.
 */
@Repository
public class UserRepository {

    private final JdbcTemplate jdbc;

    public UserRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public Optional<UserRecord> findById(Long id) {
        try {
            return Optional.ofNullable(jdbc.queryForObject(
                "SELECT u.id, u.email, u.password_hash, u.status, u.failed_login_count, u.locked_until, " +
                "c.id AS customer_id " +
                "FROM users u LEFT JOIN customers c ON c.user_id = u.id WHERE u.id = ?",
                (rs, rowNum) -> {
                    long uid = rs.getLong("id");
                    Set<String> roles = findRolesByUserId(uid);
                    Long customerId = rs.getObject("customer_id", Long.class);
                    return new UserRecord(
                        uid,
                        rs.getString("email"),
                        rs.getString("password_hash"),
                        rs.getString("status"),
                        rs.getInt("failed_login_count"),
                        rs.getObject("locked_until", OffsetDateTime.class),
                        roles,
                        customerId
                    );
                },
                id
            ));
        } catch (EmptyResultDataAccessException e) {
            return Optional.empty();
        }
    }

    public Optional<UserRecord> findByEmail(String email) {
        try {
            return Optional.ofNullable(jdbc.queryForObject(
                "SELECT u.id, u.email, u.password_hash, u.status, u.failed_login_count, u.locked_until, " +
                "c.id AS customer_id " +
                "FROM users u LEFT JOIN customers c ON c.user_id = u.id WHERE lower(u.email) = lower(?)",
                (rs, rowNum) -> {
                    long uid = rs.getLong("id");
                    Set<String> roles = findRolesByUserId(uid);
                    Long customerId = rs.getObject("customer_id", Long.class);
                    return new UserRecord(
                        uid,
                        rs.getString("email"),
                        rs.getString("password_hash"),
                        rs.getString("status"),
                        rs.getInt("failed_login_count"),
                        rs.getObject("locked_until", OffsetDateTime.class),
                        roles,
                        customerId
                    );
                },
                email
            ));
        } catch (EmptyResultDataAccessException e) {
            return Optional.empty();
        }
    }

    public Set<String> findRolesByUserId(Long userId) {
        List<String> list = jdbc.queryForList(
            "SELECT r.name FROM user_roles ur JOIN roles r ON ur.role_id = r.id WHERE ur.user_id = ?",
            String.class,
            userId
        );
        return new HashSet<>(list);
    }

    public Optional<Long> findCustomerIdByUserId(Long userId) {
        try {
            Long cid = jdbc.queryForObject(
                "SELECT id FROM customers WHERE user_id = ?",
                Long.class,
                userId
            );
            return Optional.ofNullable(cid);
        } catch (EmptyResultDataAccessException e) {
            return Optional.empty();
        }
    }

    public Long createUser(String email, String passwordHash, String status) {
        return jdbc.queryForObject(
            "INSERT INTO users (email, password_hash, status) VALUES (lower(?), ?, ?) RETURNING id",
            Long.class,
            email, passwordHash, status
        );
    }

    public void addRoleToUser(Long userId, String roleName) {
        jdbc.update(
            "INSERT INTO user_roles (user_id, role_id) " +
            "SELECT ?, id FROM roles WHERE name = ? ON CONFLICT DO NOTHING",
            userId, roleName
        );
    }

    public Long createCustomer(Long userId, String fullName, String phone, LocalDate dob, String address, String status) {
        return jdbc.queryForObject(
            "INSERT INTO customers (user_id, full_name, phone, date_of_birth, address, status) " +
            "VALUES (?, ?, ?, ?, ?, ?) RETURNING id",
            Long.class,
            userId, fullName, phone, dob, address, status
        );
    }

    public boolean existsByEmail(String email) {
        Integer count = jdbc.queryForObject(
            "SELECT count(*) FROM users WHERE lower(email) = lower(?)",
            Integer.class,
            email
        );
        return count != null && count > 0;
    }

    public boolean existsByPhone(String phone) {
        Integer count = jdbc.queryForObject(
            "SELECT count(*) FROM customers WHERE phone = ?",
            Integer.class,
            phone
        );
        return count != null && count > 0;
    }

    public void updateFailedLogin(Long userId, int failedCount, OffsetDateTime lockedUntil) {
        jdbc.update(
            "UPDATE users SET failed_login_count = ?, locked_until = ?, updated_at = now() WHERE id = ?",
            failedCount, lockedUntil, userId
        );
    }

    public void resetFailedLogin(Long userId) {
        jdbc.update(
            "UPDATE users SET failed_login_count = 0, locked_until = NULL, updated_at = now() WHERE id = ?",
            userId
        );
    }

    public int countAdmins() {
        Integer count = jdbc.queryForObject(
            "SELECT count(*) FROM user_roles ur JOIN roles r ON ur.role_id = r.id WHERE r.name = 'ADMIN'",
            Integer.class
        );
        return count != null ? count : 0;
    }

    public List<Long> findUserIdsByRole(String roleName) {
        return jdbc.queryForList(
            "SELECT ur.user_id FROM user_roles ur JOIN roles r ON ur.role_id = r.id WHERE r.name = ? ORDER BY ur.user_id ASC",
            Long.class,
            roleName
        );
    }

    public Long saveRefreshToken(Long userId, UUID familyId, String tokenHash, OffsetDateTime expiresAt) {
        return jdbc.queryForObject(
            "INSERT INTO refresh_tokens (user_id, family_id, token_hash, expires_at) " +
            "VALUES (?, ?, ?, ?) RETURNING id",
            Long.class,
            userId, familyId, tokenHash, expiresAt
        );
    }

    public Optional<RefreshTokenRecord> findRefreshTokenByHash(String tokenHash) {
        try {
            return Optional.ofNullable(jdbc.queryForObject(
                "SELECT id, user_id, family_id, token_hash, expires_at, revoked_at, replaced_by " +
                "FROM refresh_tokens WHERE token_hash = ?",
                (rs, rowNum) -> new RefreshTokenRecord(
                    rs.getLong("id"),
                    rs.getLong("user_id"),
                    rs.getObject("family_id", UUID.class),
                    rs.getString("token_hash"),
                    rs.getObject("expires_at", OffsetDateTime.class),
                    rs.getObject("revoked_at", OffsetDateTime.class),
                    rs.getObject("replaced_by", Long.class)
                ),
                tokenHash
            ));
        } catch (EmptyResultDataAccessException e) {
            return Optional.empty();
        }
    }

    public void rotateRefreshToken(Long oldTokenId, Long newTokenId) {
        jdbc.update(
            "UPDATE refresh_tokens SET revoked_at = now(), replaced_by = ? WHERE id = ?",
            newTokenId, oldTokenId
        );
    }

    public void revokeFamily(UUID familyId) {
        jdbc.update(
            "UPDATE refresh_tokens SET revoked_at = now() WHERE family_id = ? AND revoked_at IS NULL",
            familyId
        );
    }

    public void revokeAllRefreshTokensForUser(Long userId) {
        jdbc.update(
            "UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = ? AND revoked_at IS NULL",
            userId
        );
    }

    public void updatePasswordHash(Long userId, String passwordHash) {
        jdbc.update(
            "UPDATE users SET password_hash = ?, updated_at = now() WHERE id = ?",
            passwordHash, userId
        );
    }

    public void updateUserStatus(Long userId, String status) {
        jdbc.update(
            "UPDATE users SET status = ?, updated_at = now() WHERE id = ?",
            status, userId
        );
    }
}

