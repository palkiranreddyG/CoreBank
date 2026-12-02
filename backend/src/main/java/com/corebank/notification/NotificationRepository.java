package com.corebank.notification;

import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

/**
 * Data access layer for transactional user notifications.
 */
@Repository
public class NotificationRepository {

    private final JdbcTemplate jdbc;

    private final RowMapper<NotificationRecord> rowMapper = (rs, rowNum) -> new NotificationRecord(
        rs.getLong("id"),
        rs.getLong("user_id"),
        rs.getString("type"),
        rs.getString("title"),
        rs.getString("message"),
        rs.getObject("read_at", OffsetDateTime.class),
        rs.getObject("created_at", OffsetDateTime.class)
    );

    public NotificationRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public Long insert(Long userId, String type, String title, String message) {
        return jdbc.queryForObject(
            "INSERT INTO notifications (user_id, type, title, message, created_at) " +
            "VALUES (?, ?, ?, ?, now()) RETURNING id",
            Long.class,
            userId, type, title, message
        );
    }

    public long countByUser(Long userId, Boolean unread) {
        StringBuilder sql = new StringBuilder("SELECT COUNT(*) FROM notifications WHERE user_id = ?");
        List<Object> params = new ArrayList<>();
        params.add(userId);
        if (Boolean.TRUE.equals(unread)) {
            sql.append(" AND read_at IS NULL");
        } else if (Boolean.FALSE.equals(unread)) {
            sql.append(" AND read_at IS NOT NULL");
        }
        Long count = jdbc.queryForObject(sql.toString(), Long.class, params.toArray());
        return count != null ? count : 0L;
    }

    public List<NotificationRecord> findByUser(Long userId, Boolean unread, int limit, int offset) {
        StringBuilder sql = new StringBuilder(
            "SELECT id, user_id, type, title, message, read_at, created_at FROM notifications WHERE user_id = ?"
        );
        List<Object> params = new ArrayList<>();
        params.add(userId);
        if (Boolean.TRUE.equals(unread)) {
            sql.append(" AND read_at IS NULL");
        } else if (Boolean.FALSE.equals(unread)) {
            sql.append(" AND read_at IS NOT NULL");
        }
        sql.append(" ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?");
        params.add(limit);
        params.add(offset);
        return jdbc.query(sql.toString(), rowMapper, params.toArray());
    }

    public long countUnread(Long userId) {
        Long count = jdbc.queryForObject(
            "SELECT COUNT(*) FROM notifications WHERE user_id = ? AND read_at IS NULL",
            Long.class,
            userId
        );
        return count != null ? count : 0L;
    }

    public Optional<NotificationRecord> findById(Long id) {
        try {
            return Optional.ofNullable(jdbc.queryForObject(
                "SELECT id, user_id, type, title, message, read_at, created_at FROM notifications WHERE id = ?",
                rowMapper,
                id
            ));
        } catch (EmptyResultDataAccessException e) {
            return Optional.empty();
        }
    }

    public void markRead(Long id) {
        jdbc.update(
            "UPDATE notifications SET read_at = COALESCE(read_at, now()) WHERE id = ?",
            id
        );
    }

    public int markAllRead(Long userId) {
        return jdbc.update(
            "UPDATE notifications SET read_at = now() WHERE user_id = ? AND read_at IS NULL",
            userId
        );
    }
}
