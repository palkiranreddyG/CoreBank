package com.corebank.kyc;

import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

/**
 * Data access layer for simulated KYC submissions and document payloads.
 */
@Repository
public class KycRepository {

    private final JdbcTemplate jdbc;

    private final RowMapper<KycSubmissionRecord> rowMapper = (rs, rowNum) -> new KycSubmissionRecord(
        rs.getLong("id"),
        rs.getLong("customer_id"),
        rs.getString("customer_name"),
        rs.getString("document_type"),
        rs.getString("masked_document_number"),
        rs.getString("document_number_hash"),
        rs.getString("document_file_name"),
        rs.getString("document_content_type"),
        rs.getObject("document_size_bytes", Integer.class),
        rs.getBoolean("has_document"),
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
            byte[] documentData) {
        return jdbc.queryForObject(
            "INSERT INTO kyc_submissions (customer_id, document_type, masked_document_number, document_number_hash, " +
            "document_file_name, document_content_type, document_size_bytes, document_data, status, submitted_at) " +
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', now()) RETURNING id",
            Long.class,
            customerId, documentType, maskedDocumentNumber, documentNumberHash,
            fileName, contentType, sizeBytes, documentData
        );
    }

    public Optional<KycSubmissionRecord> findLatestByCustomerId(Long customerId) {
        try {
            return Optional.ofNullable(jdbc.queryForObject(
                "SELECT k.id, k.customer_id, c.full_name AS customer_name, k.document_type, " +
                "k.masked_document_number, k.document_number_hash, k.document_file_name, " +
                "k.document_content_type, k.document_size_bytes, (k.document_data IS NOT NULL) AS has_document, " +
                "k.status, k.rejection_reason, k.reviewed_by, k.reviewed_at, k.submitted_at " +
                "FROM kyc_submissions k JOIN customers c ON c.id = k.customer_id " +
                "WHERE k.customer_id = ? ORDER BY k.submitted_at DESC, k.id DESC LIMIT 1",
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
                "SELECT k.id, k.customer_id, c.full_name AS customer_name, k.document_type, " +
                "k.masked_document_number, k.document_number_hash, k.document_file_name, " +
                "k.document_content_type, k.document_size_bytes, (k.document_data IS NOT NULL) AS has_document, " +
                "k.status, k.rejection_reason, k.reviewed_by, k.reviewed_at, k.submitted_at " +
                "FROM kyc_submissions k JOIN customers c ON c.id = k.customer_id WHERE k.id = ?",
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
                "SELECT k.id, k.customer_id, c.full_name AS customer_name, k.document_type, " +
                "k.masked_document_number, k.document_number_hash, k.document_file_name, " +
                "k.document_content_type, k.document_size_bytes, (k.document_data IS NOT NULL) AS has_document, " +
                "k.status, k.rejection_reason, k.reviewed_by, k.reviewed_at, k.submitted_at " +
                "FROM kyc_submissions k JOIN customers c ON c.id = k.customer_id WHERE k.id = ? FOR UPDATE OF k",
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
        if (status != null && !status.isBlank()) {
            sql.append(" AND status = ?");
            params.add(status.trim().toUpperCase());
        }
        Long count = jdbc.queryForObject(sql.toString(), Long.class, params.toArray());
        return count != null ? count : 0L;
    }

    public List<KycSubmissionRecord> findSubmissions(String status, int limit, int offset) {
        StringBuilder sql = new StringBuilder(
            "SELECT k.id, k.customer_id, c.full_name AS customer_name, k.document_type, " +
            "k.masked_document_number, k.document_number_hash, k.document_file_name, " +
            "k.document_content_type, k.document_size_bytes, (k.document_data IS NOT NULL) AS has_document, " +
            "k.status, k.rejection_reason, k.reviewed_by, k.reviewed_at, k.submitted_at " +
            "FROM kyc_submissions k JOIN customers c ON c.id = k.customer_id WHERE 1=1"
        );
        List<Object> params = new ArrayList<>();
        if (status != null && !status.isBlank()) {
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
