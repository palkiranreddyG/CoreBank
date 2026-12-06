package com.corebank.notification;

import com.corebank.common.error.NotFoundException;
import com.corebank.common.security.CurrentUser;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;

/**
 * Service managing transactional in-app notifications and live SSE delivery.
 * {@code notifyInTransaction} joins the caller's active transaction and pushes live SSE events only after commit.
 */
@Service
public class NotificationService {

    private static final Logger log = LoggerFactory.getLogger(NotificationService.class);
    private static final long SSE_TIMEOUT_MS = 30 * 60 * 1000L;

    private final NotificationRepository repository;
    private final Map<Long, CopyOnWriteArrayList<SseEmitter>> emittersByUser = new ConcurrentHashMap<>();

    public NotificationService(NotificationRepository repository) {
        this.repository = repository;
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void notifyInTransaction(Long userId, String type, String title, String message) {
        if (userId == null) {
            return;
        }
        Long id = repository.insert(userId, type, title, message);
        NotificationResponse payload = repository.findById(id)
            .map(NotificationResponse::from)
            .orElse(null);
        publishAfterCommit(userId, payload);
    }

    @Transactional(propagation = Propagation.REQUIRED)
    public void notify(Long userId, String type, String title, String message) {
        if (userId == null) {
            return;
        }
        Long id = repository.insert(userId, type, title, message);
        NotificationResponse payload = repository.findById(id)
            .map(NotificationResponse::from)
            .orElse(null);
        publishAfterCommit(userId, payload);
    }

    public SseEmitter subscribe(CurrentUser currentUser) {
        SseEmitter emitter = new SseEmitter(SSE_TIMEOUT_MS);
        Long userId = currentUser.userId();
        CopyOnWriteArrayList<SseEmitter> list = emittersByUser.computeIfAbsent(userId, k -> new CopyOnWriteArrayList<>());
        list.add(emitter);

        Runnable cleanup = () -> removeEmitter(userId, emitter);
        emitter.onCompletion(cleanup);
        emitter.onTimeout(cleanup);
        emitter.onError(ex -> cleanup.run());

        try {
            emitter.send(SseEmitter.event().name("connected").data("ok"));
        } catch (IOException ex) {
            cleanup.run();
        }
        return emitter;
    }

    private void publishAfterCommit(Long userId, NotificationResponse payload) {
        if (payload == null) {
            return;
        }
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    dispatchToEmitters(userId, payload);
                }
            });
        } else {
            dispatchToEmitters(userId, payload);
        }
    }

    private void dispatchToEmitters(Long userId, NotificationResponse payload) {
        CopyOnWriteArrayList<SseEmitter> list = emittersByUser.get(userId);
        if (list == null || list.isEmpty()) {
            return;
        }
        for (SseEmitter emitter : list) {
            try {
                emitter.send(SseEmitter.event()
                    .name("notification")
                    .data(payload, MediaType.APPLICATION_JSON));
            } catch (IOException | IllegalStateException ex) {
                log.debug("Removing closed SSE emitter for userId={}", userId);
                removeEmitter(userId, emitter);
            }
        }
    }

    private void removeEmitter(Long userId, SseEmitter emitter) {
        CopyOnWriteArrayList<SseEmitter> list = emittersByUser.get(userId);
        if (list != null) {
            list.remove(emitter);
            if (list.isEmpty()) {
                emittersByUser.remove(userId, list);
            }
        }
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
