package com.corebank.ledger;

import com.corebank.account.AccountRecord;
import com.corebank.account.AccountRepository;
import com.corebank.account.LuhnUtils;
import com.corebank.audit.AuditService;
import com.corebank.common.error.BusinessException;
import com.corebank.common.error.NotFoundException;
import com.corebank.common.security.CurrentUser;
import com.corebank.customer.CustomerRecord;
import com.corebank.customer.CustomerRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.OffsetDateTime;
import java.util.HexFormat;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.locks.LockSupport;

/**
 * Anti-enumeration recipient verification service.
 * Returns uniform error bodies and performs symmetric DB/crypto work on all unavailable cases.
 */
@Service
public class RecipientVerificationService {

    private static final String GENERIC_UNAVAILABLE_CODE = "RECIPIENT_UNAVAILABLE";
    private static final String GENERIC_UNAVAILABLE_MSG = "Recipient account is unavailable for transfer.";
    private static final long MIN_UNIFORM_DURATION_NS = 20_000_000L; // 20ms timing floor

    private final AccountRepository accountRepository;
    private final CustomerRepository customerRepository;
    private final RecipientVerificationRepository tokenRepository;
    private final RecipientVerificationRateLimiter rateLimiter;
    private final AuditService auditService;
    private final SecureRandom secureRandom = new SecureRandom();
    private final long tokenTtlMinutes;

    public RecipientVerificationService(
            AccountRepository accountRepository,
            CustomerRepository customerRepository,
            RecipientVerificationRepository tokenRepository,
            RecipientVerificationRateLimiter rateLimiter,
            AuditService auditService,
            @Value("${corebank.security.recipient-verify.token-ttl-minutes:5}") long tokenTtlMinutes) {
        this.accountRepository = accountRepository;
        this.customerRepository = customerRepository;
        this.tokenRepository = tokenRepository;
        this.rateLimiter = rateLimiter;
        this.auditService = auditService;
        this.tokenTtlMinutes = tokenTtlMinutes;
    }

    @Transactional
    public VerifyRecipientResponse verifyRecipient(CurrentUser caller, String rawAccountNumber, String clientIp) {
        if (caller == null) {
            throw new NotFoundException("CUSTOMER_NOT_FOUND", "Authenticated user not found.");
        }

        rateLimiter.checkAllowedAndRecordAttempt(caller.userId(), clientIp);

        String accountNumber = rawAccountNumber != null ? rawAccountNumber.trim() : "";
        boolean isSeededSystemNumber = "000000000001".equals(accountNumber) || "000000000002".equals(accountNumber);
        if (!accountNumber.matches("^[0-9]{12}$") || (!LuhnUtils.validateLuhn(accountNumber) && !isSeededSystemNumber)) {
            throw new BusinessException("INVALID_ACCOUNT_NUMBER", "Account number must be a valid 12-digit Luhn number.");
        }

        long startNs = System.nanoTime();

        // Symmetric DB work regardless of outcome to prevent timing side channels
        Optional<CustomerRecord> callerCustomerOpt = customerRepository.findByUserId(caller.userId());
        Optional<AccountRecord> targetAccountOpt = accountRepository.findByAccountNumber(accountNumber);
        Long targetCustomerLookupId = targetAccountOpt.map(AccountRecord::customerId).orElse(-1L);
        Optional<CustomerRecord> targetCustomerOpt = customerRepository.findById(
            targetCustomerLookupId != null ? targetCustomerLookupId : -1L
        );

        byte[] rawBytes = new byte[32];
        secureRandom.nextBytes(rawBytes);
        String rawToken = HexFormat.of().formatHex(rawBytes);
        String tokenHash = sha256Hex(rawToken);

        boolean eligible = isEligibleRecipient(callerCustomerOpt.orElse(null), targetAccountOpt.orElse(null), targetCustomerOpt.orElse(null));
        String masked = "****" + accountNumber.substring(accountNumber.length() - 4);

        if (eligible) {
            AccountRecord targetAccount = targetAccountOpt.get();
            CustomerRecord targetCustomer = targetCustomerOpt.get();
            tokenRepository.insert(tokenHash, caller.userId(), targetAccount.id(), OffsetDateTime.now().plusMinutes(tokenTtlMinutes));
            auditService.record(
                caller.userId(),
                "RECIPIENT_LOOKUP_SUCCESS",
                "ACCOUNT",
                masked,
                Map.of("maskedAccount", masked)
            );
            padUniformTiming(startNs);
            return new VerifyRecipientResponse(targetCustomer.fullName(), masked, rawToken);
        }

        auditService.recordIndependent(
            caller.userId(),
            "RECIPIENT_LOOKUP_FAILED",
            "ACCOUNT",
            masked,
            Map.of("maskedAccount", masked)
        );
        padUniformTiming(startNs);
        rateLimiter.recordFailureAndCheckLock(caller.userId());
        throw new BusinessException(GENERIC_UNAVAILABLE_CODE, GENERIC_UNAVAILABLE_MSG);
    }

    @Transactional
    public void validateAndConsumeToken(Long callerUserId, Long recipientAccountId, String rawToken) {
        if (rawToken == null || rawToken.isBlank()) {
            throw new BusinessException("INVALID_VERIFICATION_TOKEN", "Recipient verification token is required.");
        }
        String hash = sha256Hex(rawToken.trim());
        RecipientVerificationTokenRecord record = tokenRepository.findByHashForUpdate(hash)
            .orElseThrow(() -> new BusinessException("INVALID_VERIFICATION_TOKEN", "Recipient verification token is invalid or expired."));

        if (!record.callerUserId().equals(callerUserId)
                || !record.recipientAccountId().equals(recipientAccountId)
                || record.usedAt() != null
                || !record.expiresAt().isAfter(OffsetDateTime.now())) {
            throw new BusinessException("INVALID_VERIFICATION_TOKEN", "Recipient verification token is invalid or expired.");
        }

        tokenRepository.markUsed(record.id());
    }

    @Transactional(readOnly = true)
    public AccountRecord validateTokenForBeneficiary(Long callerUserId, String rawToken) {
        if (rawToken == null || rawToken.isBlank()) {
            throw new BusinessException("INVALID_VERIFICATION_TOKEN", "Recipient verification token is required.");
        }
        String hash = sha256Hex(rawToken.trim());
        RecipientVerificationTokenRecord record = tokenRepository.findByHash(hash)
            .orElseThrow(() -> new BusinessException("INVALID_VERIFICATION_TOKEN", "Recipient verification token is invalid or expired."));

        if (!record.callerUserId().equals(callerUserId)
                || !record.expiresAt().isAfter(OffsetDateTime.now())) {
            throw new BusinessException("INVALID_VERIFICATION_TOKEN", "Recipient verification token is invalid or expired.");
        }

        AccountRecord account = accountRepository.findById(record.recipientAccountId())
            .orElseThrow(() -> new BusinessException(GENERIC_UNAVAILABLE_CODE, GENERIC_UNAVAILABLE_MSG));
        CustomerRecord recipientCustomer = account.customerId() != null
            ? customerRepository.findById(account.customerId()).orElse(null)
            : null;
        CustomerRecord callerCustomer = customerRepository.findByUserId(callerUserId).orElse(null);

        if (!isEligibleRecipient(callerCustomer, account, recipientCustomer)) {
            throw new BusinessException(GENERIC_UNAVAILABLE_CODE, GENERIC_UNAVAILABLE_MSG);
        }
        return account;
    }

    private boolean isEligibleRecipient(CustomerRecord callerCustomer, AccountRecord targetAccount, CustomerRecord targetCustomer) {
        return callerCustomer != null
            && targetAccount != null
            && "CUSTOMER".equalsIgnoreCase(targetAccount.kind())
            && "ACTIVE".equalsIgnoreCase(targetAccount.status())
            && targetCustomer != null
            && "KYC_APPROVED".equalsIgnoreCase(targetCustomer.status())
            && !targetCustomer.id().equals(callerCustomer.id());
    }

    private void padUniformTiming(long startNs) {
        long elapsed = System.nanoTime() - startNs;
        long remaining = MIN_UNIFORM_DURATION_NS - elapsed;
        if (remaining > 0) {
            LockSupport.parkNanos(remaining);
        }
    }

    private String sha256Hex(String input) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(md.digest(input.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 unavailable", e);
        }
    }
}
