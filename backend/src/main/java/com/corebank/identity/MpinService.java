package com.corebank.identity;

import com.corebank.audit.AuditService;
import com.corebank.common.error.BusinessException;
import com.corebank.common.error.ConflictException;
import com.corebank.common.error.NotFoundException;
import com.corebank.common.error.RateLimitException;
import com.corebank.common.security.CurrentUser;
import com.corebank.customer.CustomerRecord;
import com.corebank.customer.CustomerRepository;
import com.corebank.notification.NotificationService;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.OffsetDateTime;
import java.util.Map;
import java.util.Set;

/**
 * Service managing 6-digit BCrypt-hashed transaction MPIN setup, rotation, validation, and lockout.
 * MPIN values are never logged.
 */
@Service
public class MpinService {

    private static final Set<String> TRIVIAL_MPINS = Set.of(
        "000000", "111111", "222222", "333333", "444444",
        "555555", "666666", "777777", "888888", "999999",
        "012345", "123456", "234567", "345678", "456789",
        "987654", "876543", "765432", "654321", "543210",
        "112233", "001122", "121212", "123123"
    );

    private final MpinRepository mpinRepository;
    private final MpinAttemptService attemptService;
    private final CustomerRepository customerRepository;
    private final UserRepository userRepository;
    private final AuditService auditService;
    private final NotificationService notificationService;
    private final PasswordEncoder passwordEncoder;

    public MpinService(
            MpinRepository mpinRepository,
            MpinAttemptService attemptService,
            CustomerRepository customerRepository,
            UserRepository userRepository,
            AuditService auditService,
            NotificationService notificationService,
            PasswordEncoder passwordEncoder) {
        this.mpinRepository = mpinRepository;
        this.attemptService = attemptService;
        this.customerRepository = customerRepository;
        this.userRepository = userRepository;
        this.auditService = auditService;
        this.notificationService = notificationService;
        this.passwordEncoder = passwordEncoder;
    }

    public boolean isMpinSet(Long userId) {
        return userId != null && mpinRepository.findByUserId(userId).isPresent();
    }

    @Transactional
    public void setMpin(CurrentUser currentUser, String rawMpin) {
        if (currentUser == null) {
            throw new NotFoundException("CUSTOMER_NOT_FOUND", "Authenticated customer not found.");
        }

        CustomerRecord customer = customerRepository.findByUserId(currentUser.userId())
            .orElseThrow(() -> new NotFoundException("CUSTOMER_NOT_FOUND", "Customer profile not found."));

        if (!"KYC_APPROVED".equalsIgnoreCase(customer.status())) {
            throw new BusinessException(
                "CUSTOMER_KYC_NOT_APPROVED",
                "MPIN can only be configured after KYC approval."
            );
        }

        if (mpinRepository.findByUserId(currentUser.userId()).isPresent()) {
            throw new ConflictException("MPIN_ALREADY_SET", "MPIN is already set. Use PUT /security/mpin to change it.");
        }

        String mpin = validateMpinFormatAndStrength(rawMpin);
        String hash = passwordEncoder.encode(mpin);
        mpinRepository.insert(currentUser.userId(), hash);

        auditService.record(currentUser.userId(), "MPIN_SET", "USER", currentUser.userId().toString(), Map.of());
        notificationService.notifyInTransaction(
            currentUser.userId(),
            "MPIN_SET",
            "Transaction MPIN Set",
            "Your 6-digit transaction MPIN has been configured."
        );
    }

    @Transactional
    public void changeMpin(CurrentUser currentUser, String currentMpin, String password, String newMpin) {
        if (currentUser == null) {
            throw new NotFoundException("USER_NOT_FOUND", "Authenticated user not found.");
        }

        UserRecord user = userRepository.findById(currentUser.userId())
            .orElseThrow(() -> new NotFoundException("USER_NOT_FOUND", "User not found."));

        if (password == null || !passwordEncoder.matches(password, user.passwordHash())) {
            auditService.recordIndependent(
                currentUser.userId(),
                "MPIN_CHANGE_FAILED",
                "USER",
                currentUser.userId().toString(),
                Map.of("reason", "INVALID_PASSWORD")
            );
            throw new BusinessException("INVALID_CURRENT_PASSWORD", "Current password is incorrect.");
        }

        verifyMpin(currentUser.userId(), currentMpin);

        String validatedNew = validateMpinFormatAndStrength(newMpin);
        String newHash = passwordEncoder.encode(validatedNew);
        mpinRepository.updateHashAndReset(currentUser.userId(), newHash);

        auditService.record(currentUser.userId(), "MPIN_CHANGED", "USER", currentUser.userId().toString(), Map.of());
        notificationService.notifyInTransaction(
            currentUser.userId(),
            "MPIN_CHANGED",
            "Transaction MPIN Changed",
            "Your 6-digit transaction MPIN has been updated."
        );
    }

    public void verifyMpin(Long userId, String rawMpin) {
        MpinRecord record = mpinRepository.findByUserId(userId)
            .orElseThrow(() -> new BusinessException("MPIN_NOT_SET", "Transaction MPIN has not been configured."));

        if (record.lockedUntil() != null && record.lockedUntil().isAfter(OffsetDateTime.now())) {
            throw new RateLimitException("MPIN_LOCKED", "Too many failed MPIN attempts. Please try again later.");
        }

        if (rawMpin == null || !rawMpin.matches("^[0-9]{6}$") || !passwordEncoder.matches(rawMpin, record.mpinHash())) {
            boolean locked = attemptService.recordFailedAttempt(userId, record.failedAttempts());
            if (locked) {
                throw new RateLimitException("MPIN_LOCKED", "Too many failed MPIN attempts. Please try again later.");
            }
            throw new BusinessException("INVALID_MPIN", "Invalid transaction MPIN.");
        }

        if (record.failedAttempts() > 0 || record.lockedUntil() != null) {
            attemptService.resetFailedAttempts(userId);
        }
    }

    public String validateMpinFormatAndStrength(String rawMpin) {
        if (rawMpin == null || !rawMpin.trim().matches("^[0-9]{6}$")) {
            throw new BusinessException("INVALID_MPIN", "MPIN must be exactly 6 numeric digits.");
        }
        String mpin = rawMpin.trim();
        if (TRIVIAL_MPINS.contains(mpin) || isRepeatingPattern(mpin) || isSequential(mpin)) {
            throw new BusinessException("WEAK_MPIN", "MPIN is too weak. Avoid repeated or sequential digits.");
        }
        return mpin;
    }

    private boolean isRepeatingPattern(String mpin) {
        // Check ABABAB or ABCABC or AABBCC
        boolean ababab = mpin.charAt(0) == mpin.charAt(2) && mpin.charAt(2) == mpin.charAt(4)
            && mpin.charAt(1) == mpin.charAt(3) && mpin.charAt(3) == mpin.charAt(5);
        boolean abcabc = mpin.substring(0, 3).equals(mpin.substring(3, 6));
        boolean aabbcc = mpin.charAt(0) == mpin.charAt(1)
            && mpin.charAt(2) == mpin.charAt(3)
            && mpin.charAt(4) == mpin.charAt(5);
        return ababab || abcabc || aabbcc;
    }

    private boolean isSequential(String mpin) {
        boolean asc = true;
        boolean desc = true;
        for (int i = 1; i < mpin.length(); i++) {
            int diff = mpin.charAt(i) - mpin.charAt(i - 1);
            if (diff != 1) asc = false;
            if (diff != -1) desc = false;
        }
        return asc || desc;
    }
}
