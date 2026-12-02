package com.corebank.notification;

import com.corebank.common.error.NotFoundException;
import com.corebank.common.security.CurrentUser;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

/**
 * Service managing transactional in-app notifications.
 * {@code notify} joins the caller's active transaction so notifications roll back if the event rolls back.
 */
@Service
public class NotificationService {

    private final NotificationRepository repository;

    public NotificationService(NotificationRepository repository) {
        this.repository = repository;
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void notifyInTransaction(Long userId, String type, String title, String message) {
        if (userId == null) {
            return;
        }
        repository.insert(userId, type, title, message);
    }

    @Transactional(propagation = Propagation.REQUIRED)
    public void notify(Long userId, String type, String title, String message) {
        if (userId == null) {
            return;
        }
        repository.insert(userId, type, title, message);
    }

    @Transactional(readOnly = true)
    public NotificationPageResponse listNotifications(CurrentUser currentUser, Boolean unread, int page, int size) {
        int normPage = Math.max(page, 0);
        int normSize = size <= 0 ? 20 : Math.min(size, 100);
        int offset = normPage * normSize;

        long total = repository.countByUser(currentUser.userId(), unread);
        int totalPages = normSize == 0 ? 0 : (int) Math.ceil((double) total / normSize);
        List<NotificationResponse> items = repository.findByUser(currentUser.userId(), unread, normSize, offset)
            .stream()
            .map(NotificationResponse::from)
            .toList();

        return new NotificationPageResponse(items, normPage, normSize, total, totalPages);
    }

    @Transactional(readOnly = true)
    public long getUnreadCount(CurrentUser currentUser) {
        return repository.countUnread(currentUser.userId());
    }

    @Transactional
    public NotificationResponse markAsRead(CurrentUser currentUser, Long notificationId) {
        NotificationRecord record = repository.findById(notificationId)
            .orElseThrow(() -> new NotFoundException("NOTIFICATION_NOT_FOUND", "Notification not found."));

        if (!record.userId().equals(currentUser.userId())) {
            throw new NotFoundException("NOTIFICATION_NOT_FOUND", "Notification not found.");
        }

        repository.markRead(notificationId);
        NotificationRecord updated = repository.findById(notificationId)
            .orElseThrow(() -> new NotFoundException("NOTIFICATION_NOT_FOUND", "Notification not found."));
        return NotificationResponse.from(updated);
    }

    @Transactional
    public int markAllAsRead(CurrentUser currentUser) {
        return repository.markAllRead(currentUser.userId());
    }
}
