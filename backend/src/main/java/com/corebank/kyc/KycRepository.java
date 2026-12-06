package com.corebank.kyc;

import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

/**
 * Data access layer for simulated KYC submissions and document payloads.
 */
@Repository
public class KycRepository {

    private static final String BASE_SELECT =
        "SELECT k.id, k.customer_id, c.full_name AS customer_name, u.email AS customer_email, " +
        "c.phone AS customer_phone, c.date_of_birth AS customer_dob, " +
        "k.document_type, k.masked_document_number, k.document_number_hash, k.document_file_name, " +
        "k.document_content_type, k.document_size_bytes, (k.document_data IS NOT NULL) AS has_document, " +
        "k.has_pan, k.form60_declared, k.pan_masked, k.ovd_type, k.ovd_number_masked, " +
        "COALESCE(k.father_or_spouse_name, c.father_or_spouse_name) AS father_or_spouse_name, " +
        "COALESCE(k.nationality, c.nationality) AS nationality, " +
        "COALESCE(k.address_line, c.address) AS address_line, " +
        "COALESCE(k.city, c.city) AS city, " +
        "COALESCE(k.state, c.state) AS state, " +
        "COALESCE(k.postal_code, c.postal_code) AS postal_code, " +
        "COALESCE(k.occupation, c.occupation) AS occupation, " +
        "COALESCE(k.income_band, c.income_band) AS income_band, " +
        "k.status, k.rejection_reason, k.reviewed_by, k.reviewed_at, k.submitted_at " +
        "FROM kyc_submissions k " +
        "JOIN customers c ON c.id = k.customer_id " +
        "JOIN users u ON u.id = c.user_id ";

    private final JdbcTemplate jdbc;

    private final RowMapper<KycSubmissionRecord> rowMapper = (rs, rowNum) -> new KycSubmissionRecord(
        rs.getLong("id"),
        rs.getLong("customer_id"),
        rs.getString("customer_name"),
        rs.getString("customer_email"),
        rs.getString("customer_phone"),
        rs.getObject("customer_dob", LocalDate.class),
        rs.getString("document_type"),
        rs.getString("masked_document_number"),
        rs.getString("document_number_hash"),
        rs.getString("document_file_name"),
        rs.getString("document_content_type"),
        rs.getObject("document_size_bytes", Integer.class),
        rs.getBoolean("has_document"),
        rs.getBoolean("has_pan"),
        rs.getBoolean("form60_declared"),
        rs.getString("pan_masked"),
        rs.getString("ovd_type"),
        rs.getString("ovd_number_masked"),
        rs.getString("father_or_spouse_name"),
        rs.getString("nationality"),
        rs.getString("address_line"),
        rs.getString("city"),
        rs.getString("state"),
        rs.getString("postal_code"),
        rs.getString("occupation"),
        rs.getString("income_band"),
        rs.getString("status"),
        rs.getString("rejection_reason"),
        rs.getObject("reviewed_by", Long.class),
        rs.getObject("reviewed_at", OffsetDateTime.class),
        rs.getObject("submitted_at", OffsetDateTime.class)
    );

    public KycRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public Long insert(
            Long customerId,
            String documentType,
            String maskedDocumentNumber,
            String documentNumberHash,
            String fileName,
            String contentType,
            Integer sizeBytes,
            byte[] documentData,
            boolean hasPan,
            boolean form60Declared,
            String panMasked,
            String panHash,
            String ovdType,
            String ovdNumberMasked,
            String ovdNumberHash,
            String fatherOrSpouseName,
            String nationality,
            String addressLine,
            String city,
            String state,
            String postalCode,
            String occupation,
            String incomeBand) {
        return jdbc.queryForObject(
            "INSERT INTO kyc_submissions (" +
            "customer_id, document_type, masked_document_number, document_number_hash, " +
            "document_file_name, document_content_type, document_size_bytes, document_data, " +
            "has_pan, form60_declared, pan_masked, pan_hash, ovd_type, ovd_number_masked, ovd_number_hash, " +
            "father_or_spouse_name, nationality, address_line, city, state, postal_code, occupation, income_band, " +
            "status, submitted_at) " +
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', now()) RETURNING id",
            Long.class,
            customerId, documentType, maskedDocumentNumber, documentNumberHash,
            fileName, contentType, sizeBytes, documentData,
            hasPan, form60Declared, panMasked, panHash, ovdType, ovdNumberMasked, ovdNumberHash,
            fatherOrSpouseName, nationality, addressLine, city, state, postalCode, occupation, incomeBand
        );
    }

    public Optional<KycSubmissionRecord> findLatestByCustomerId(Long customerId) {
        try {
            return Optional.ofNullable(jdbc.queryForObject(
                BASE_SELECT + "WHERE k.customer_id = ? ORDER BY k.submitted_at DESC, k.id DESC LIMIT 1",
                rowMapper,
                customerId
            ));
        } catch (EmptyResultDataAccessException e) {
            return Optional.empty();
        }
    }

    public Optional<KycSubmissionRecord> findById(Long id) {
        try {
            return Optional.ofNullable(jdbc.queryForObject(
                BASE_SELECT + "WHERE k.id = ?",
                rowMapper,
                id
            ));
        } catch (EmptyResultDataAccessException e) {
            return Optional.empty();
        }
    }

    public Optional<KycSubmissionRecord> findByIdForUpdate(Long id) {
        try {
            return Optional.ofNullable(jdbc.queryForObject(
                BASE_SELECT + "WHERE k.id = ? FOR UPDATE OF k",
                rowMapper,
                id
            ));
        } catch (EmptyResultDataAccessException e) {
            return Optional.empty();
        }
    }

    public Optional<KycDocumentPayload> findDocumentById(Long id) {
        try {
            return Optional.ofNullable(jdbc.queryForObject(
                "SELECT document_file_name, document_content_type, document_data FROM kyc_submissions WHERE id = ?",
                (rs, rowNum) -> {
                    byte[] bytes = rs.getBytes("document_data");
                    if (bytes == null) {
                        return null;
                    }
                    return new KycDocumentPayload(
                        rs.getString("document_file_name"),
                        rs.getString("document_content_type"),
                        bytes
                    );
                },
                id
            ));
        } catch (EmptyResultDataAccessException e) {
            return Optional.empty();
        }
    }

    public long countSubmissions(String status) {
        StringBuilder sql = new StringBuilder("SELECT COUNT(*) FROM kyc_submissions WHERE 1=1");
        List<Object> params = new ArrayList<>();
        if (status != null && !status.isBlank() && !"ALL".equalsIgnoreCase(status.trim())) {
            sql.append(" AND status = ?");
            params.add(status.trim().toUpperCase());
        }
        Long count = jdbc.queryForObject(sql.toString(), Long.class, params.toArray());
        return count != null ? count : 0L;
    }

    public List<KycSubmissionRecord> findSubmissions(String status, int limit, int offset) {
        StringBuilder sql = new StringBuilder(BASE_SELECT + "WHERE 1=1");
        List<Object> params = new ArrayList<>();
        if (status != null && !status.isBlank() && !"ALL".equalsIgnoreCase(status.trim())) {
            sql.append(" AND k.status = ?");
            params.add(status.trim().toUpperCase());
        }
        sql.append(" ORDER BY k.submitted_at ASC, k.id ASC LIMIT ? OFFSET ?");
        params.add(limit);
        params.add(offset);
        return jdbc.query(sql.toString(), rowMapper, params.toArray());
    }

    public void updateDecision(Long id, String status, String rejectionReason, Long reviewedBy) {
        jdbc.update(
            "UPDATE kyc_submissions SET status = ?, rejection_reason = ?, reviewed_by = ?, reviewed_at = now() WHERE id = ?",
            status, rejectionReason, reviewedBy, id
        );
    }
}
