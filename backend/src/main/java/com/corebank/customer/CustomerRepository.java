package com.corebank.customer;

import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.Optional;

/**
 * Data access layer for customer profiles.
 */
@Repository
public class CustomerRepository {

    private final JdbcTemplate jdbc;

    public CustomerRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public Optional<CustomerRecord> findByUserId(Long userId) {
        try {
            return Optional.ofNullable(jdbc.queryForObject(
                "SELECT id, user_id, full_name, phone, date_of_birth, address, occupation, income_band, status, created_at, updated_at " +
                "FROM customers WHERE user_id = ?",
                (rs, rowNum) -> new CustomerRecord(
                    rs.getLong("id"),
                    rs.getLong("user_id"),
                    rs.getString("full_name"),
                    rs.getString("phone"),
                    rs.getObject("date_of_birth", LocalDate.class),
                    rs.getString("address"),
                    rs.getString("occupation"),
                    rs.getString("income_band"),
                    rs.getString("status"),
                    rs.getObject("created_at", OffsetDateTime.class),
                    rs.getObject("updated_at", OffsetDateTime.class)
                ),
                userId
            ));
        } catch (EmptyResultDataAccessException e) {
            return Optional.empty();
        }
    }

    public Optional<CustomerRecord> findById(Long id) {
        try {
            return Optional.ofNullable(jdbc.queryForObject(
                "SELECT id, user_id, full_name, phone, date_of_birth, address, occupation, income_band, status, created_at, updated_at " +
                "FROM customers WHERE id = ?",
                (rs, rowNum) -> new CustomerRecord(
                    rs.getLong("id"),
                    rs.getLong("user_id"),
                    rs.getString("full_name"),
                    rs.getString("phone"),
                    rs.getObject("date_of_birth", LocalDate.class),
                    rs.getString("address"),
                    rs.getString("occupation"),
                    rs.getString("income_band"),
                    rs.getString("status"),
                    rs.getObject("created_at", OffsetDateTime.class),
                    rs.getObject("updated_at", OffsetDateTime.class)
                ),
                id
            ));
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
}

