package com.corebank.ledger;

import com.corebank.account.AccountRecord;
import com.corebank.account.AccountRepository;
import com.corebank.account.LuhnUtils;
import com.corebank.audit.AuditService;
import com.corebank.common.error.BusinessException;
import com.corebank.common.error.ConflictException;
import com.corebank.common.error.NotFoundException;
import com.corebank.common.money.Money;
import com.corebank.common.security.CurrentUser;
import com.corebank.customer.CustomerRecord;
import com.corebank.customer.CustomerRepository;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.HexFormat;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/**
 * Service orchestrating deposit and withdrawal financial transactions,
 * enforcing double-entry ledger immutability, ordered row locking,
 * business day withdrawal limits, and request idempotency.
 */
@Service
public class LedgerService {

    private static final String CASH_CLEARING_ACCOUNT_NUMBER = "000000000001";
    private static final String ALPHANUMERIC = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

    private final LedgerRepository ledgerRepository;
    private final AccountRepository accountRepository;
    private final CustomerRepository customerRepository;
    private final AuditService auditService;
    private final ObjectMapper objectMapper;
    private final SecureRandom secureRandom;

    private final BigDecimal maxTransactionLimit;
    private final BigDecimal dailyWithdrawalLimit;
    private final BigDecimal dailyTransferLimit;
    private final ZoneId businessZone;

    public LedgerService(
            LedgerRepository ledgerRepository,
            AccountRepository accountRepository,
            CustomerRepository customerRepository,
            AuditService auditService,
            ObjectMapper objectMapper,
            @Value("${corebank.limits.max-transaction:200000.00}") BigDecimal maxTransactionLimit,
            @Value("${corebank.limits.daily-withdrawal:100000.00}") BigDecimal dailyWithdrawalLimit,
            @Value("${corebank.limits.daily-transfer:100000.00}") BigDecimal dailyTransferLimit,
            @Value("${corebank.business-zone:Asia/Kolkata}") String businessZoneStr) {
        this.ledgerRepository = ledgerRepository;
        this.accountRepository = accountRepository;
        this.customerRepository = customerRepository;
        this.auditService = auditService;
        this.objectMapper = objectMapper;
        this.secureRandom = new SecureRandom();
        this.maxTransactionLimit = maxTransactionLimit;
        this.dailyWithdrawalLimit = dailyWithdrawalLimit;
        this.dailyTransferLimit = dailyTransferLimit;
        this.businessZone = ZoneId.of(businessZoneStr != null ? businessZoneStr : "Asia/Kolkata");
    }

    @Transactional
    public LedgerExecutionResult executeDeposit(
            CurrentUser currentUser,
            Long accountId,
            String rawIdempotencyKey,
            DepositRequest request) {
        return executeCashTransaction(
            currentUser,
            accountId,
            rawIdempotencyKey,
            TransactionType.DEPOSIT,
            request.amount(),
            request.description()
        );
    }

    @Transactional
    public LedgerExecutionResult executeWithdrawal(
            CurrentUser currentUser,
            Long accountId,
            String rawIdempotencyKey,
            WithdrawalRequest request) {
        return executeCashTransaction(
            currentUser,
            accountId,
            rawIdempotencyKey,
            TransactionType.WITHDRAWAL,
            request.amount(),
            request.description()
        );
    }

    private LedgerExecutionResult executeCashTransaction(
            CurrentUser currentUser,
            Long accountId,
            String rawIdempotencyKey,
            TransactionType type,
            BigDecimal rawAmount,
            String description) {

        if (currentUser == null) {
            throw new NotFoundException("CUSTOMER_NOT_FOUND", "Authenticated customer not found.");
        }

        // 1. Validate Idempotency-Key
        String idempotencyKey = validateAndNormalizeIdempotencyKey(rawIdempotencyKey);

        // 2. Compute request hash
        String action = (type == TransactionType.DEPOSIT) ? "deposits" : "withdrawals";
        String path = "/api/v1/accounts/" + accountId + "/" + action;
        String normalizedBody = "amount=" + (rawAmount != null ? rawAmount.toPlainString() : "null") +
                                ";desc=" + (description != null ? description.trim() : "null");
        String requestHash = computeSha256("POST:" + path + ":" + normalizedBody);

        // 3. Evaluate Idempotency Record
        Optional<IdempotencyRecord> optExisting =
            ledgerRepository.findIdempotencyRecordForUpdate(currentUser.userId(), idempotencyKey);

        if (optExisting.isPresent()) {
            IdempotencyRecord existing = optExisting.get();
            if (existing.expiresAt().isAfter(OffsetDateTime.now())) {
                if (!existing.requestHash().equals(requestHash)) {
                    throw new BusinessException(
                        "IDEMPOTENCY_KEY_REUSED",
                        "Idempotency key has already been used with different request parameters."
                    );
                }
                if ("COMPLETED".equals(existing.status())) {
                    try {
                        TransactionResponse response = objectMapper.readValue(
                            existing.responseBody(),
                            TransactionResponse.class
                        );
                        return new LedgerExecutionResult(response, true);
                    } catch (JsonProcessingException e) {
                        throw new IllegalStateException("Failed to deserialize cached idempotency response", e);
                    }
                }
                if ("IN_PROGRESS".equals(existing.status())) {
                    throw new ConflictException(
                        "CONCURRENT_REQUEST",
                        "A request with this idempotency key is currently in progress."
                    );
                }
            }
        } else {
            boolean inserted = ledgerRepository.insertIdempotencyInProgress(
                currentUser.userId(),
                idempotencyKey,
                requestHash,
                OffsetDateTime.now().plusHours(24)
            );
            if (!inserted) {
                // Concurrent insert occurred; acquire lock and evaluate
                IdempotencyRecord concurrent = ledgerRepository.findIdempotencyRecordForUpdate(
                    currentUser.userId(),
                    idempotencyKey
                ).orElseThrow();
                if (!concurrent.requestHash().equals(requestHash)) {
                    throw new BusinessException(
                        "IDEMPOTENCY_KEY_REUSED",
                        "Idempotency key has already been used with different request parameters."
                    );
                }
                if ("COMPLETED".equals(concurrent.status())) {
                    try {
                        TransactionResponse response = objectMapper.readValue(
                            concurrent.responseBody(),
                            TransactionResponse.class
                        );
                        return new LedgerExecutionResult(response, true);
                    } catch (JsonProcessingException e) {
                        throw new IllegalStateException("Failed to deserialize cached idempotency response", e);
                    }
                }
                throw new ConflictException(
                    "CONCURRENT_REQUEST",
                    "A request with this idempotency key is currently in progress."
                );
            }
        }

        // 4. Set transaction lock timeout (5 seconds)
        ledgerRepository.setLockTimeout("5s");

        // 5. Pre-validate account ownership and non-system target
        CustomerRecord customer = customerRepository.findByUserId(currentUser.userId())
            .orElseThrow(() -> new NotFoundException("CUSTOMER_NOT_FOUND", "Customer profile not found."));

        AccountRecord targetAccount = accountRepository.findById(accountId)
            .orElseThrow(() -> new NotFoundException("ACCOUNT_NOT_FOUND", "Account not found: " + accountId));

        if ("SYSTEM".equalsIgnoreCase(targetAccount.kind()) ||
            targetAccount.customerId() == null ||
            !targetAccount.customerId().equals(customer.id())) {
            throw new NotFoundException("ACCOUNT_NOT_FOUND", "Account not found: " + accountId);
        }

        // 6. Look up Cash Clearing account (000000000001)
        AccountRecord cashClearing = ledgerRepository.findSystemAccountByNumber(CASH_CLEARING_ACCOUNT_NUMBER)
            .orElseThrow(() -> new IllegalStateException("System cash clearing account " + CASH_CLEARING_ACCOUNT_NUMBER + " not found."));

        // 7. Lock rows in deterministic ascending ID order
        Long firstId = Math.min(targetAccount.id(), cashClearing.id());
        Long secondId = Math.max(targetAccount.id(), cashClearing.id());

        ledgerRepository.findAccountByIdForUpdate(firstId).orElseThrow();
        ledgerRepository.findAccountByIdForUpdate(secondId).orElseThrow();

        AccountRecord lockedCustomerAcc = ledgerRepository.findAccountByIdForUpdate(targetAccount.id()).orElseThrow();
        AccountRecord lockedCashClearing = ledgerRepository.findAccountByIdForUpdate(cashClearing.id()).orElseThrow();

        // 8. Validate AFTER locking
        if (!"ACTIVE".equalsIgnoreCase(lockedCustomerAcc.status())) {
            throw new BusinessException(
                "ACCOUNT_INACTIVE",
                "Cannot perform transactions on non-active account. Status: " + lockedCustomerAcc.status()
            );
        }

        Money money = Money.of(rawAmount, maxTransactionLimit);

        if (type == TransactionType.WITHDRAWAL) {
            // Sufficient funds check
            if (lockedCustomerAcc.balance().compareTo(money.amount()) < 0) {
                throw new BusinessException(
                    "INSUFFICIENT_FUNDS",
                    "Insufficient funds for withdrawal. Available: " + lockedCustomerAcc.balance() + ", requested: " + money.amount()
                );
            }

            // Daily withdrawal limit check
            OffsetDateTime startOfDay = LocalDate.now(businessZone).atStartOfDay(businessZone).toOffsetDateTime();
            BigDecimal priorWithdrawalsToday = ledgerRepository.getDailyWithdrawalSum(lockedCustomerAcc.id(), startOfDay);
            if (priorWithdrawalsToday.add(money.amount()).compareTo(dailyWithdrawalLimit) > 0) {
                throw new BusinessException(
                    "DAILY_WITHDRAWAL_LIMIT_EXCEEDED",
                    "Daily withdrawal limit of " + dailyWithdrawalLimit + " exceeded. Total withdrawn today: " + priorWithdrawalsToday
                );
            }
        }

        // 9. Calculate new balances and double-entry legs
        BigDecimal customerNewBal;
        BigDecimal cashClearingNewBal;
        Long debitAccountId;
        BigDecimal debitBalanceAfter;
        Long creditAccountId;
        BigDecimal creditBalanceAfter;

        if (type == TransactionType.DEPOSIT) {
            // Cash clearing DEBIT, Customer account CREDIT
            cashClearingNewBal = lockedCashClearing.balance().subtract(money.amount());
            customerNewBal = lockedCustomerAcc.balance().add(money.amount());

            debitAccountId = lockedCashClearing.id();
            debitBalanceAfter = cashClearingNewBal;

            creditAccountId = lockedCustomerAcc.id();
            creditBalanceAfter = customerNewBal;
        } else {
            // Customer account DEBIT, Cash clearing CREDIT
            customerNewBal = lockedCustomerAcc.balance().subtract(money.amount());
            cashClearingNewBal = lockedCashClearing.balance().add(money.amount());

            debitAccountId = lockedCustomerAcc.id();
            debitBalanceAfter = customerNewBal;

            creditAccountId = lockedCashClearing.id();
            creditBalanceAfter = cashClearingNewBal;
        }

        // 10. Persist Transaction and Ledger Entries
        String reference = generateTransactionReference();
        Long txnId = ledgerRepository.createTransaction(
            reference,
            type.name(),
            money.amount(),
            description != null ? description.trim() : null,
            currentUser.userId()
        );

        ledgerRepository.createLedgerEntry(
            txnId,
            debitAccountId,
            LedgerDirection.DEBIT.name(),
            money.amount(),
            debitBalanceAfter
        );

        ledgerRepository.createLedgerEntry(
            txnId,
            creditAccountId,
            LedgerDirection.CREDIT.name(),
            money.amount(),
            creditBalanceAfter
        );

        // Update balances and timestamps
        ledgerRepository.updateAccountBalance(lockedCustomerAcc.id(), customerNewBal);
        ledgerRepository.updateAccountBalance(lockedCashClearing.id(), cashClearingNewBal);

        // Audit transaction
        auditService.record(
            currentUser.userId(),
            type.name(),
            "ACCOUNT",
            lockedCustomerAcc.id().toString(),
            Map.of(
                "reference", reference,
                "amount", money.amount().toString(),
                "balanceAfter", customerNewBal.toString()
            )
        );

        // 11. Complete Idempotency Record
        TransactionResponse response = new TransactionResponse(
            txnId,
            reference,
            type.name(),
            money.amount(),
            customerNewBal,
            OffsetDateTime.now()
        );

        try {
            String responseJson = objectMapper.writeValueAsString(response);
            ledgerRepository.updateIdempotencyCompleted(
                currentUser.userId(),
                idempotencyKey,
                txnId,
                201,
                responseJson
            );
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Failed to serialize transaction response for idempotency", e);
        }

        return new LedgerExecutionResult(response, false);
    }

    @Transactional
    public TransferExecutionResult executeTransfer(
            CurrentUser currentUser,
            String rawIdempotencyKey,
            TransferRequest request) {

        if (currentUser == null) {
            throw new NotFoundException("CUSTOMER_NOT_FOUND", "Authenticated customer not found.");
        }

        // 1. Validate Idempotency-Key
        String idempotencyKey = validateAndNormalizeIdempotencyKey(rawIdempotencyKey);

        // 2. Compute request hash
        String normalizedBody = "fromAccountId=" + request.fromAccountId() +
            ";to=" + (request.toAccountNumber() != null ? request.toAccountNumber().trim() : "null") +
            ";amount=" + (request.amount() != null ? request.amount().toPlainString() : "null") +
            ";desc=" + (request.description() != null ? request.description().trim() : "null");
        String requestHash = computeSha256("POST:/api/v1/transfers:" + normalizedBody);

        // 3. Evaluate Idempotency Record
        Optional<IdempotencyRecord> optExisting =
            ledgerRepository.findIdempotencyRecordForUpdate(currentUser.userId(), idempotencyKey);

        if (optExisting.isPresent()) {
            IdempotencyRecord existing = optExisting.get();
            if (existing.expiresAt().isAfter(OffsetDateTime.now())) {
                if (!existing.requestHash().equals(requestHash)) {
                    throw new BusinessException(
                        "IDEMPOTENCY_KEY_REUSED",
                        "Idempotency key has already been used with different request parameters."
                    );
                }
                if ("COMPLETED".equals(existing.status())) {
                    try {
                        TransferResponse response = objectMapper.readValue(
                            existing.responseBody(), TransferResponse.class);
                        return new TransferExecutionResult(response, true);
                    } catch (JsonProcessingException e) {
                        throw new IllegalStateException("Failed to deserialize cached idempotency response", e);
                    }
                }
                if ("IN_PROGRESS".equals(existing.status())) {
                    throw new ConflictException("CONCURRENT_REQUEST",
                        "A request with this idempotency key is currently in progress.");
                }
            }
        } else {
            boolean inserted = ledgerRepository.insertIdempotencyInProgress(
                currentUser.userId(), idempotencyKey, requestHash, OffsetDateTime.now().plusHours(24));
            if (!inserted) {
                IdempotencyRecord concurrent = ledgerRepository.findIdempotencyRecordForUpdate(
                    currentUser.userId(), idempotencyKey).orElseThrow();
                if (!concurrent.requestHash().equals(requestHash)) {
                    throw new BusinessException("IDEMPOTENCY_KEY_REUSED",
                        "Idempotency key has already been used with different request parameters.");
                }
                if ("COMPLETED".equals(concurrent.status())) {
                    try {
                        TransferResponse response = objectMapper.readValue(
                            concurrent.responseBody(), TransferResponse.class);
                        return new TransferExecutionResult(response, true);
                    } catch (JsonProcessingException e) {
                        throw new IllegalStateException("Failed to deserialize cached idempotency response", e);
                    }
                }
                throw new ConflictException("CONCURRENT_REQUEST",
                    "A request with this idempotency key is currently in progress.");
            }
        }

        // 4. Set lock timeout
        ledgerRepository.setLockTimeout("5s");

        // 5. Validate destination account number format (12 digits + Luhn)
        String toAccountNumber = request.toAccountNumber() != null ? request.toAccountNumber().trim() : "";
        if (!toAccountNumber.matches("^[0-9]{12}$") || !LuhnUtils.validateLuhn(toAccountNumber)) {
            throw new BusinessException("INVALID_ACCOUNT", "Destination account number is invalid.");
        }

        // 6. Resolve destination account (no lock — ID resolution only)
        AccountRecord dstAccount = accountRepository.findByAccountNumber(toAccountNumber)
            .orElseThrow(() -> new BusinessException("INVALID_ACCOUNT", "Destination account is invalid."));
        if ("SYSTEM".equalsIgnoreCase(dstAccount.kind())) {
            throw new BusinessException("INVALID_ACCOUNT", "Destination account is invalid.");
        }

        // 7. Resolve customer and source account
        CustomerRecord customer = customerRepository.findByUserId(currentUser.userId())
            .orElseThrow(() -> new NotFoundException("CUSTOMER_NOT_FOUND", "Customer profile not found."));

        AccountRecord srcAccountCheck = accountRepository.findById(request.fromAccountId())
            .orElseThrow(() -> new NotFoundException("ACCOUNT_NOT_FOUND", "Account not found: " + request.fromAccountId()));
        if ("SYSTEM".equalsIgnoreCase(srcAccountCheck.kind()) ||
            srcAccountCheck.customerId() == null ||
            !srcAccountCheck.customerId().equals(customer.id())) {
            throw new NotFoundException("ACCOUNT_NOT_FOUND", "Account not found: " + request.fromAccountId());
        }

        // 8. Reject transfer to self
        if (srcAccountCheck.id().equals(dstAccount.id())) {
            throw new BusinessException("INVALID_ACCOUNT", "Source and destination accounts must differ.");
        }

        // 9. Lock both rows in ascending ID order (deadlock prevention)
        Long srcId = srcAccountCheck.id();
        Long dstId = dstAccount.id();
        Long firstId = Math.min(srcId, dstId);
        Long secondId = Math.max(srcId, dstId);
        ledgerRepository.findAccountByIdForUpdate(firstId).orElseThrow();
        ledgerRepository.findAccountByIdForUpdate(secondId).orElseThrow();

        // Re-fetch locked records
        AccountRecord lockedSrc = ledgerRepository.findAccountByIdForUpdate(srcId).orElseThrow();
        AccountRecord lockedDst = ledgerRepository.findAccountByIdForUpdate(dstId).orElseThrow();

        // 10. Validate AFTER locking
        if (!"ACTIVE".equalsIgnoreCase(lockedSrc.status())) {
            throw new BusinessException("ACCOUNT_INACTIVE",
                "Source account is not active. Status: " + lockedSrc.status());
        }
        if (!"ACTIVE".equalsIgnoreCase(lockedDst.status())) {
            throw new BusinessException("ACCOUNT_INACTIVE",
                "Destination account is not active. Status: " + lockedDst.status());
        }

        // 11. Validate amount
        Money money = Money.of(request.amount(), maxTransactionLimit);

        // 12. Sufficient funds
        if (lockedSrc.balance().compareTo(money.amount()) < 0) {
            throw new BusinessException("INSUFFICIENT_FUNDS",
                "Insufficient funds. Available: " + lockedSrc.balance() + ", requested: " + money.amount());
        }

        // 13. Daily transfer limit
        OffsetDateTime startOfDay = LocalDate.now(businessZone).atStartOfDay(businessZone).toOffsetDateTime();
        BigDecimal priorTransfersToday = ledgerRepository.getDailyTransferSum(lockedSrc.id(), startOfDay);
        if (priorTransfersToday.add(money.amount()).compareTo(dailyTransferLimit) > 0) {
            throw new BusinessException("DAILY_TRANSFER_LIMIT_EXCEEDED",
                "Daily transfer limit of " + dailyTransferLimit + " exceeded. Transferred today: " + priorTransfersToday);
        }

        // 14. Compute new balances
        BigDecimal srcNewBal = lockedSrc.balance().subtract(money.amount());
        BigDecimal dstNewBal = lockedDst.balance().add(money.amount());

        // 15. Persist transaction and ledger entries
        String reference = generateTransactionReference();
        Long txnId = ledgerRepository.createTransaction(
            reference, "TRANSFER", money.amount(),
            request.description() != null ? request.description().trim() : null,
            currentUser.userId());

        ledgerRepository.createLedgerEntry(txnId, srcId, LedgerDirection.DEBIT.name(), money.amount(), srcNewBal);
        ledgerRepository.createLedgerEntry(txnId, dstId, LedgerDirection.CREDIT.name(), money.amount(), dstNewBal);

        ledgerRepository.updateAccountBalance(srcId, srcNewBal);
        ledgerRepository.updateAccountBalance(dstId, dstNewBal);

        // 16. Audit
        auditService.record(
            currentUser.userId(), "TRANSFER", "ACCOUNT", srcId.toString(),
            Map.of(
                "reference", reference,
                "amount", money.amount().toString(),
                "fromAccountId", srcId.toString(),
                "toAccountId", dstId.toString(),
                "balanceAfter", srcNewBal.toString()
            )
        );

        // 17. Build response — mask destination to last 4 digits
        String last4 = toAccountNumber.substring(toAccountNumber.length() - 4);
        TransferResponse response = new TransferResponse(
            txnId, reference, "TRANSFER", money.amount(),
            srcId, "****" + last4, srcNewBal, OffsetDateTime.now());

        // 18. Complete idempotency record
        try {
            String responseJson = objectMapper.writeValueAsString(response);
            ledgerRepository.updateIdempotencyCompleted(
                currentUser.userId(), idempotencyKey, txnId, 201, responseJson);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Failed to serialize transfer response for idempotency", e);
        }

        return new TransferExecutionResult(response, false);
    }

    private String validateAndNormalizeIdempotencyKey(String key) {
        if (key == null || key.trim().isEmpty()) {
            throw new IllegalArgumentException("Idempotency-Key header is required.");
        }
        try {
            return UUID.fromString(key.trim()).toString();
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException("Idempotency-Key header must be a valid UUID: " + key);
        }
    }

    private String generateTransactionReference() {
        String dateStr = LocalDate.now(businessZone).format(DateTimeFormatter.BASIC_ISO_DATE);
        StringBuilder rand = new StringBuilder(10);
        for (int i = 0; i < 10; i++) {
            rand.append(ALPHANUMERIC.charAt(secureRandom.nextInt(ALPHANUMERIC.length())));
        }
        return "TXN-" + dateStr + "-" + rand;
    }

    private String computeSha256(String input) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] digest = md.digest(input.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 algorithm not available", e);
        }
    }
}

