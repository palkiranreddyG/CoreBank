package com.corebank.customer;

import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.Optional;

/**
 * Data access layer for customer profiles.
 */
@Repository
public class CustomerRepository {

    private static final String BASE_SELECT =
        "SELECT id, user_id, full_name, phone, date_of_birth, address, occupation, income_band, status, " +
        "onboarding_acknowledged, onboarding_ack_at, father_or_spouse_name, nationality, city, state, postal_code, created_at, updated_at " +
        "FROM customers ";

    private final RowMapper<CustomerRecord> rowMapper = (rs, rowNum) -> {
        OffsetDateTime ackAt = rs.getObject("onboarding_ack_at", OffsetDateTime.class);
        return new CustomerRecord(
            rs.getLong("id"),
            rs.getLong("user_id"),
            rs.getString("full_name"),
            rs.getString("phone"),
            rs.getObject("date_of_birth", LocalDate.class),
            rs.getString("address"),
            rs.getString("occupation"),
            rs.getString("income_band"),
            rs.getString("status"),
            ackAt != null,
            ackAt,
            rs.getString("father_or_spouse_name"),
            rs.getString("nationality"),
            rs.getString("city"),
            rs.getString("state"),
            rs.getString("postal_code"),
            rs.getObject("created_at", OffsetDateTime.class),
            rs.getObject("updated_at", OffsetDateTime.class)
        );
    };

    private final JdbcTemplate jdbc;

    public CustomerRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public Optional<CustomerRecord> findByUserId(Long userId) {
        try {
            return Optional.ofNullable(jdbc.queryForObject(BASE_SELECT + "WHERE user_id = ?", rowMapper, userId));
        } catch (EmptyResultDataAccessException e) {
            return Optional.empty();
        }
    }

    public Optional<CustomerRecord> findById(Long id) {
        try {
            return Optional.ofNullable(jdbc.queryForObject(BASE_SELECT + "WHERE id = ?", rowMapper, id));
        } catch (EmptyResultDataAccessException e) {
            return Optional.empty();
        }
    }

    public Optional<CustomerRecord> findByIdForUpdate(Long id) {
        try {
            return Optional.ofNullable(jdbc.queryForObject(BASE_SELECT + "WHERE id = ? FOR UPDATE", rowMapper, id));
        } catch (EmptyResultDataAccessException e) {
            return Optional.empty();
        }
    }

    public boolean existsByPhoneExcludingCustomer(String phone, Long customerId) {
        Integer count = jdbc.queryForObject(
            "SELECT COUNT(*) FROM customers WHERE phone = ? AND id != ?",
            Integer.class,
            phone,
            customerId
        );
        return count != null && count > 0;
    }

    public void updateProfile(Long customerId, String fullName, String phone, String address) {
        jdbc.update(
            "UPDATE customers SET full_name = ?, phone = ?, address = ?, updated_at = now() WHERE id = ?",
            fullName,
            phone,
            address,
            customerId
        );
    }

    public void updateProfileCompletion(Long customerId, String address, String occupation, String incomeBand, String status) {
        jdbc.update(
            "UPDATE customers SET address = ?, occupation = ?, income_band = ?, status = ?, updated_at = now() WHERE id = ?",
            address,
            occupation,
            incomeBand,
            status,
            customerId
        );
    }

    public void updateKycDemographicDetails(
            Long customerId,
            String fatherOrSpouseName,
            String nationality,
            String address,
            String city,
            String state,
            String postalCode,
            String occupation,
            String incomeBand) {
        jdbc.update(
            "UPDATE customers SET father_or_spouse_name = COALESCE(?, father_or_spouse_name), " +
            "nationality = COALESCE(?, nationality), " +
            "address = COALESCE(?, address), " +
            "city = COALESCE(?, city), " +
            "state = COALESCE(?, state), " +
            "postal_code = COALESCE(?, postal_code), " +
            "occupation = COALESCE(?, occupation), " +
            "income_band = COALESCE(?, income_band), " +
            "updated_at = now() WHERE id = ?",
            fatherOrSpouseName, nationality, address, city, state, postalCode, occupation, incomeBand, customerId
        );
    }

    public void updateStatus(Long customerId, String status) {
        jdbc.update(
            "UPDATE customers SET status = ?, updated_at = now() WHERE id = ?",
            status,
            customerId
        );
    }

    public void updateStatusByUserId(Long userId, String status) {
        jdbc.update(
            "UPDATE customers SET status = ?, updated_at = now() WHERE user_id = ?",
            status,
            userId
        );
    }

    public void markOnboardingAcknowledged(Long customerId) {
        jdbc.update(
            "UPDATE customers SET onboarding_ack_at = COALESCE(onboarding_ack_at, now()), onboarding_acknowledged = TRUE, updated_at = now() WHERE id = ?",
            customerId
        );
    }
}
