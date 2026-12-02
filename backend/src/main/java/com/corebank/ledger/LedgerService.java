package com.corebank.ledger;

import com.corebank.account.AccountRecord;
import com.corebank.account.AccountRepository;
import com.corebank.account.LuhnUtils;
import com.corebank.audit.AuditService;
import com.corebank.common.error.BusinessException;
import com.corebank.common.error.ConflictException;
import com.corebank.common.error.FieldErrorItem;
import com.corebank.common.error.FieldValidationException;
import com.corebank.common.error.NotFoundException;
import com.corebank.common.money.Money;
import com.corebank.common.security.CurrentUser;
import com.corebank.customer.CustomerRecord;
import com.corebank.customer.CustomerRepository;
import com.corebank.identity.MpinService;
import com.corebank.notification.NotificationService;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DuplicateKeyException;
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
    private final NotificationService notificationService;
    private final MpinService mpinService;
    private final RecipientVerificationService recipientVerificationService;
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
            NotificationService notificationService,
            MpinService mpinService,
            RecipientVerificationService recipientVerificationService,
            ObjectMapper objectMapper,
            @Value("${corebank.limits.max-transaction:200000.00}") BigDecimal maxTransactionLimit,
            @Value("${corebank.limits.daily-withdrawal:100000.00}") BigDecimal dailyWithdrawalLimit,
            @Value("${corebank.limits.daily-transfer:100000.00}") BigDecimal dailyTransferLimit,
            @Value("${corebank.business-zone:Asia/Kolkata}") String businessZoneStr) {
        this.ledgerRepository = ledgerRepository;
        this.accountRepository = accountRepository;
        this.customerRepository = customerRepository;
        this.auditService = auditService;
        this.notificationService = notificationService;
        this.mpinService = mpinService;
        this.recipientVerificationService = recipientVerificationService;
        this.objectMapper = objectMapper;
        this.secureRandom = new SecureRandom();
        this.maxTransactionLimit = maxTransactionLimit;
        this.dailyWithdrawalLimit = dailyWithdrawalLimit;
        this.dailyTransferLimit = dailyTransferLimit;
        this.businessZone = ZoneId.of(businessZoneStr != null ? businessZoneStr : "Asia/Kolkata");
    }

    @Transactional
    public BranchExecutionResult executeBranchDeposit(
            CurrentUser employee,
            Long accountId,
            String rawIdempotencyKey,
            BranchOperationRequest request) {
        return executeBranchOperation(employee, accountId, rawIdempotencyKey, TransactionType.DEPOSIT, request);
    }

    @Transactional
    public BranchExecutionResult executeBranchWithdrawal(
            CurrentUser employee,
            Long accountId,
            String rawIdempotencyKey,
            BranchOperationRequest request) {
        return executeBranchOperation(employee, accountId, rawIdempotencyKey, TransactionType.WITHDRAWAL, request);
    }

    private BranchExecutionResult executeBranchOperation(
            CurrentUser employee,
            Long accountId,
            String rawIdempotencyKey,
            TransactionType type,
            BranchOperationRequest request) {

        if (employee == null) {
            throw new NotFoundException("EMPLOYEE_NOT_FOUND", "Authenticated employee not found.");
        }

        String idempotencyKey = validateAndNormalizeIdempotencyKey(rawIdempotencyKey);
        PaymentMethod paymentMethod = parsePaymentMethod(request.paymentMethod());
        String receiptReference = request.receiptReference() != null ? request.receiptReference().trim() : "";
        if (receiptReference.length() < 3 || receiptReference.length() > 40) {
            throw new FieldValidationException(java.util.List.of(
                new FieldErrorItem("receiptReference", "receiptReference must be between 3 and 40 characters.")
            ));
        }
        String remarks = request.remarks() != null ? request.remarks().trim() : null;

        String action = (type == TransactionType.DEPOSIT) ? "branch-deposits" : "branch-withdrawals";
        String normalizedBody = "amount=" + (request.amount() != null ? request.amount().toPlainString() : "null") +
            ";method=" + paymentMethod.name() +
            ";receipt=" + receiptReference +
            ";remarks=" + (remarks != null ? remarks : "null");
        String requestHash = computeSha256("POST:/api/v1/admin/accounts/" + accountId + "/" + action + ":" + normalizedBody);

        Optional<BranchTransactionResponse> replay = checkOrInsertIdempotency(
            employee.userId(), idempotencyKey, requestHash, BranchTransactionResponse.class);
        if (replay.isPresent()) {
            return new BranchExecutionResult(replay.get(), true);
        }

        ledgerRepository.setLockTimeout("5s");

        AccountRecord targetAccount = accountRepository.findById(accountId)
            .orElseThrow(() -> new NotFoundException("ACCOUNT_NOT_FOUND", "Account not found: " + accountId));

        if ("SYSTEM".equalsIgnoreCase(targetAccount.kind()) || targetAccount.customerId() == null) {
            throw new BusinessException("SYSTEM_ACCOUNT_NOT_ALLOWED", "Branch operations cannot be performed on system accounts.");
        }

        CustomerRecord customer = customerRepository.findById(targetAccount.customerId())
            .orElseThrow(() -> new NotFoundException("CUSTOMER_NOT_FOUND", "Customer profile not found."));

        if (!"KYC_APPROVED".equalsIgnoreCase(customer.status())) {
            throw new BusinessException(
                "CUSTOMER_KYC_NOT_APPROVED",
                "Customer KYC status is " + customer.status() + "; branch operations require KYC_APPROVED."
            );
        }

        if (ledgerRepository.existsBranchOperationByTypeAndReceipt(type.name(), receiptReference)) {
            throw new ConflictException(
                "DUPLICATE_RECEIPT_REFERENCE",
                "Receipt reference '" + receiptReference + "' has already been used for a " + type.name() + "."
            );
        }

        CashPostingResult posted = postCashLedgerMovement(
            targetAccount,
            type,
            request.amount(),
            remarks,
            employee.userId()
        );

        try {
            ledgerRepository.insertBranchOperation(
                posted.txnId(),
                targetAccount.id(),
                type.name(),
                paymentMethod.name(),
                receiptReference,
                remarks,
                employee.userId()
            );
        } catch (DuplicateKeyException ex) {
            throw new ConflictException(
                "DUPLICATE_RECEIPT_REFERENCE",
                "Receipt reference '" + receiptReference + "' has already been used for a " + type.name() + "."
            );
        }

        auditService.record(
            employee.userId(),
            "BRANCH_" + type.name(),
            "ACCOUNT",
            targetAccount.id().toString(),
            Map.of(
                "reference", posted.reference(),
                "amount", posted.amount().toString(),
                "balanceAfter", posted.customerBalanceAfter().toString(),
                "paymentMethod", paymentMethod.name(),
                "receiptReference", receiptReference,
                "performedBy", employee.userId().toString()
            )
        );

        String maskedAcct = "****" + targetAccount.accountNumber().substring(targetAccount.accountNumber().length() - 4);
        String verb = type == TransactionType.DEPOSIT ? "credited" : "debited";
        notificationService.notifyInTransaction(
            customer.userId(),
            "BRANCH_" + type.name(),
            type == TransactionType.DEPOSIT ? "Branch Deposit Credited" : "Branch Withdrawal Debited",
            "INR " + posted.amount() + " " + verb + " on account " + maskedAcct +
                " via " + paymentMethod.name() + " (Ref: " + receiptReference + ")."
        );

        BranchTransactionResponse response = new BranchTransactionResponse(
            posted.txnId(),
            posted.reference(),
            type.name(),
            posted.amount(),
            posted.customerBalanceAfter(),
            paymentMethod.name(),
            receiptReference,
            remarks,
            employee.userId(),
            posted.createdAt()
        );

        completeIdempotency(employee.userId(), idempotencyKey, posted.txnId(), response);
        return new BranchExecutionResult(response, false);
    }

    private PaymentMethod parsePaymentMethod(String raw) {
        if (raw == null || raw.isBlank()) {
            throw new FieldValidationException(java.util.List.of(
                new FieldErrorItem("paymentMethod", "paymentMethod must be CASH, CHEQUE, or DD.")
            ));
        }
        try {
            return PaymentMethod.valueOf(raw.trim().toUpperCase());
        } catch (IllegalArgumentException e) {
            throw new FieldValidationException(java.util.List.of(
                new FieldErrorItem("paymentMethod", "paymentMethod must be CASH, CHEQUE, or DD.")
            ));
        }
    }

    private record CashPostingResult(
        Long txnId,
        String reference,
        BigDecimal amount,
        BigDecimal customerBalanceAfter,
        OffsetDateTime createdAt
    ) {}

    private CashPostingResult postCashLedgerMovement(
            AccountRecord targetAccount,
            TransactionType type,
            BigDecimal rawAmount,
            String description,
            Long initiatedByUserId) {

        AccountRecord cashClearing = ledgerRepository.findSystemAccountByNumber(CASH_CLEARING_ACCOUNT_NUMBER)
            .orElseThrow(() -> new IllegalStateException("System cash clearing account " + CASH_CLEARING_ACCOUNT_NUMBER + " not found."));

        Long firstId = Math.min(targetAccount.id(), cashClearing.id());
        Long secondId = Math.max(targetAccount.id(), cashClearing.id());

        ledgerRepository.findAccountByIdForUpdate(firstId).orElseThrow();
        ledgerRepository.findAccountByIdForUpdate(secondId).orElseThrow();

        AccountRecord lockedCustomerAcc = ledgerRepository.findAccountByIdForUpdate(targetAccount.id()).orElseThrow();
        AccountRecord lockedCashClearing = ledgerRepository.findAccountByIdForUpdate(cashClearing.id()).orElseThrow();

        if (!"ACTIVE".equalsIgnoreCase(lockedCustomerAcc.status())) {
            throw new BusinessException(
                "ACCOUNT_INACTIVE",
                "Cannot perform transactions on non-active account. Status: " + lockedCustomerAcc.status()
            );
        }

        Money money = Money.of(rawAmount, maxTransactionLimit);

        if (type == TransactionType.WITHDRAWAL) {
            if (lockedCustomerAcc.balance().compareTo(money.amount()) < 0) {
                throw new BusinessException(
                    "INSUFFICIENT_FUNDS",
                    "Insufficient funds for withdrawal. Available: " + lockedCustomerAcc.balance() + ", requested: " + money.amount()
                );
            }

            OffsetDateTime startOfDay = LocalDate.now(businessZone).atStartOfDay(businessZone).toOffsetDateTime();
            BigDecimal priorWithdrawalsToday = ledgerRepository.getDailyWithdrawalSum(lockedCustomerAcc.id(), startOfDay);
            if (priorWithdrawalsToday.add(money.amount()).compareTo(dailyWithdrawalLimit) > 0) {
                throw new BusinessException(
                    "DAILY_WITHDRAWAL_LIMIT_EXCEEDED",
                    "Daily withdrawal limit of " + dailyWithdrawalLimit + " exceeded. Total withdrawn today: " + priorWithdrawalsToday
                );
            }
        }

        BigDecimal customerNewBal;
        BigDecimal cashClearingNewBal;
        Long debitAccountId;
        BigDecimal debitBalanceAfter;
        Long creditAccountId;
        BigDecimal creditBalanceAfter;

        if (type == TransactionType.DEPOSIT) {
            cashClearingNewBal = lockedCashClearing.balance().subtract(money.amount());
            customerNewBal = lockedCustomerAcc.balance().add(money.amount());
            debitAccountId = lockedCashClearing.id();
            debitBalanceAfter = cashClearingNewBal;
            creditAccountId = lockedCustomerAcc.id();
            creditBalanceAfter = customerNewBal;
        } else {
            customerNewBal = lockedCustomerAcc.balance().subtract(money.amount());
            cashClearingNewBal = lockedCashClearing.balance().add(money.amount());
            debitAccountId = lockedCustomerAcc.id();
            debitBalanceAfter = customerNewBal;
            creditAccountId = lockedCashClearing.id();
            creditBalanceAfter = cashClearingNewBal;
        }

        String reference = generateTransactionReference();
        Long txnId = ledgerRepository.createTransaction(
            reference,
            type.name(),
            money.amount(),
            description != null ? description.trim() : null,
            initiatedByUserId
        );

        ledgerRepository.createLedgerEntry(txnId, debitAccountId, LedgerDirection.DEBIT.name(), money.amount(), debitBalanceAfter);
        ledgerRepository.createLedgerEntry(txnId, creditAccountId, LedgerDirection.CREDIT.name(), money.amount(), creditBalanceAfter);

        ledgerRepository.updateAccountBalance(lockedCustomerAcc.id(), customerNewBal);
        ledgerRepository.updateAccountBalance(lockedCashClearing.id(), cashClearingNewBal);

        return new CashPostingResult(txnId, reference, money.amount(), customerNewBal, OffsetDateTime.now());
    }

    private <T> Optional<T> checkOrInsertIdempotency(
            Long userId,
            String idempotencyKey,
            String requestHash,
            Class<T> responseType) {
        Optional<IdempotencyRecord> optExisting =
            ledgerRepository.findIdempotencyRecordForUpdate(userId, idempotencyKey);

        if (optExisting.isPresent()) {
            IdempotencyRecord existing = optExisting.get();
            if (existing.expiresAt().isAfter(OffsetDateTime.now())) {
                return evaluateExistingIdempotency(existing, requestHash, responseType);
            }
        } else {
            boolean inserted = ledgerRepository.insertIdempotencyInProgress(
                userId,
                idempotencyKey,
                requestHash,
                OffsetDateTime.now().plusHours(24)
            );
            if (!inserted) {
                IdempotencyRecord concurrent = ledgerRepository.findIdempotencyRecordForUpdate(
                    userId,
                    idempotencyKey
                ).orElseThrow();
                return evaluateExistingIdempotency(concurrent, requestHash, responseType);
            }
        }
        return Optional.empty();
    }

    private <T> Optional<T> evaluateExistingIdempotency(
            IdempotencyRecord record,
            String requestHash,
            Class<T> responseType) {
        if (!record.requestHash().equals(requestHash)) {
            throw new BusinessException(
                "IDEMPOTENCY_KEY_REUSED",
                "Idempotency key has already been used with different request parameters."
            );
        }
        if ("COMPLETED".equals(record.status())) {
            try {
                return Optional.of(objectMapper.readValue(record.responseBody(), responseType));
            } catch (JsonProcessingException e) {
                throw new IllegalStateException("Failed to deserialize cached idempotency response", e);
            }
        }
        throw new ConflictException(
            "CONCURRENT_REQUEST",
            "A request with this idempotency key is currently in progress."
        );
    }

    private void completeIdempotency(Long userId, String idempotencyKey, Long txnId, Object response) {
        try {
            String responseJson = objectMapper.writeValueAsString(response);
            ledgerRepository.updateIdempotencyCompleted(userId, idempotencyKey, txnId, 201, responseJson);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Failed to serialize transaction response for idempotency", e);
        }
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

        String idempotencyKey = validateAndNormalizeIdempotencyKey(rawIdempotencyKey);
        String action = (type == TransactionType.DEPOSIT) ? "deposits" : "withdrawals";
        String path = "/api/v1/accounts/" + accountId + "/" + action;
        String normalizedBody = "amount=" + (rawAmount != null ? rawAmount.toPlainString() : "null") +
                                ";desc=" + (description != null ? description.trim() : "null");
        String requestHash = computeSha256("POST:" + path + ":" + normalizedBody);

        Optional<TransactionResponse> replay = checkOrInsertIdempotency(
            currentUser.userId(), idempotencyKey, requestHash, TransactionResponse.class);
        if (replay.isPresent()) {
            return new LedgerExecutionResult(replay.get(), true);
        }

        ledgerRepository.setLockTimeout("5s");

        CustomerRecord customer = customerRepository.findByUserId(currentUser.userId())
            .orElseThrow(() -> new NotFoundException("CUSTOMER_NOT_FOUND", "Customer profile not found."));

        AccountRecord targetAccount = accountRepository.findById(accountId)
            .orElseThrow(() -> new NotFoundException("ACCOUNT_NOT_FOUND", "Account not found: " + accountId));

        if ("SYSTEM".equalsIgnoreCase(targetAccount.kind()) ||
            targetAccount.customerId() == null ||
            !targetAccount.customerId().equals(customer.id())) {
            throw new NotFoundException("ACCOUNT_NOT_FOUND", "Account not found: " + accountId);
        }

        CashPostingResult posted = postCashLedgerMovement(
            targetAccount, type, rawAmount, description, currentUser.userId());

        auditService.record(
            currentUser.userId(),
            type.name(),
            "ACCOUNT",
            targetAccount.id().toString(),
            Map.of(
                "reference", posted.reference(),
                "amount", posted.amount().toString(),
                "balanceAfter", posted.customerBalanceAfter().toString()
            )
        );

        TransactionResponse response = new TransactionResponse(
            posted.txnId(),
            posted.reference(),
            type.name(),
            posted.amount(),
            posted.customerBalanceAfter(),
            posted.createdAt()
        );

        completeIdempotency(currentUser.userId(), idempotencyKey, posted.txnId(), response);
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

        // 2. Compute request hash (never include raw MPIN)
        String normalizedBody = "fromAccountId=" + request.fromAccountId() +
            ";to=" + (request.toAccountNumber() != null ? request.toAccountNumber().trim() : "null") +
            ";amount=" + (request.amount() != null ? request.amount().toPlainString() : "null") +
            ";desc=" + (request.description() != null ? request.description().trim() : "null") +
            ";token=" + (request.verificationToken() != null ? request.verificationToken().trim() : "null");
        String requestHash = computeSha256("POST:/api/v1/transfers:" + normalizedBody);

        // 3. Evaluate Idempotency Record
        Optional<TransferResponse> replay = checkOrInsertIdempotency(
            currentUser.userId(), idempotencyKey, requestHash, TransferResponse.class);
        if (replay.isPresent()) {
            return new TransferExecutionResult(replay.get(), true);
        }

        try {
            // 4. Set lock timeout
            ledgerRepository.setLockTimeout("5s");

            // 5. Resolve caller customer and verify KYC approved
            CustomerRecord customer = customerRepository.findByUserId(currentUser.userId())
                .orElseThrow(() -> new NotFoundException("CUSTOMER_NOT_FOUND", "Customer profile not found."));
            if (!"KYC_APPROVED".equalsIgnoreCase(customer.status())) {
                throw new BusinessException("CUSTOMER_KYC_NOT_APPROVED",
                    "Customer KYC must be approved before initiating transfers.");
            }

            // 6. Verify 6-digit MPIN (handles attempt tracking & 30-min lockout)
            mpinService.verifyMpin(currentUser.userId(), request.mpin());

            // 7. Validate destination account number format (12 digits + Luhn)
            String toAccountNumber = request.toAccountNumber() != null ? request.toAccountNumber().trim() : "";
            if (!toAccountNumber.matches("^[0-9]{12}$") || !LuhnUtils.validateLuhn(toAccountNumber)) {
                throw new BusinessException("INVALID_ACCOUNT", "Destination account number is invalid.");
            }

            // 8. Resolve destination account (no lock — ID resolution only)
            AccountRecord dstAccount = accountRepository.findByAccountNumber(toAccountNumber)
                .orElseThrow(() -> new BusinessException("INVALID_ACCOUNT", "Destination account is invalid."));
            if ("SYSTEM".equalsIgnoreCase(dstAccount.kind()) || dstAccount.customerId() == null) {
                throw new BusinessException("INVALID_ACCOUNT", "Destination account is invalid.");
            }

            // 9. Validate and consume short-lived caller-bound recipient verification token
            recipientVerificationService.validateAndConsumeToken(
                currentUser.userId(), dstAccount.id(), request.verificationToken());

            // 10. Resolve source account ownership
            AccountRecord srcAccountCheck = accountRepository.findById(request.fromAccountId())
                .orElseThrow(() -> new NotFoundException("ACCOUNT_NOT_FOUND", "Account not found: " + request.fromAccountId()));
            if ("SYSTEM".equalsIgnoreCase(srcAccountCheck.kind()) ||
                srcAccountCheck.customerId() == null ||
                !srcAccountCheck.customerId().equals(customer.id())) {
                throw new NotFoundException("ACCOUNT_NOT_FOUND", "Account not found: " + request.fromAccountId());
            }

            // 11. Reject transfer to self
            if (srcAccountCheck.id().equals(dstAccount.id())) {
                throw new BusinessException("INVALID_ACCOUNT", "Source and destination accounts must differ.");
            }

            // 12. Lock both rows in ascending ID order (deadlock prevention)
            Long srcId = srcAccountCheck.id();
            Long dstId = dstAccount.id();
            Long firstId = Math.min(srcId, dstId);
            Long secondId = Math.max(srcId, dstId);
            ledgerRepository.findAccountByIdForUpdate(firstId).orElseThrow();
            ledgerRepository.findAccountByIdForUpdate(secondId).orElseThrow();

            AccountRecord lockedSrc = ledgerRepository.findAccountByIdForUpdate(srcId).orElseThrow();
            AccountRecord lockedDst = ledgerRepository.findAccountByIdForUpdate(dstId).orElseThrow();

            // 13. Validate AFTER locking
            if (!"ACTIVE".equalsIgnoreCase(lockedSrc.status())) {
                throw new BusinessException("ACCOUNT_INACTIVE",
                    "Source account is not active. Status: " + lockedSrc.status());
            }
            if (!"ACTIVE".equalsIgnoreCase(lockedDst.status())) {
                throw new BusinessException("ACCOUNT_INACTIVE",
                    "Destination account is not active. Status: " + lockedDst.status());
            }

            CustomerRecord dstCustomer = customerRepository.findById(lockedDst.customerId())
                .orElseThrow(() -> new BusinessException("RECIPIENT_UNAVAILABLE", "Recipient account is unavailable."));
            if (!"KYC_APPROVED".equalsIgnoreCase(dstCustomer.status())) {
                throw new BusinessException("RECIPIENT_UNAVAILABLE", "Recipient account is unavailable.");
            }

            // 14. Validate amount & sufficient funds
            Money money = Money.of(request.amount(), maxTransactionLimit);
            if (lockedSrc.balance().compareTo(money.amount()) < 0) {
                throw new BusinessException("INSUFFICIENT_FUNDS",
                    "Insufficient funds. Available: " + lockedSrc.balance() + ", requested: " + money.amount());
            }

            // 15. Daily transfer limit
            OffsetDateTime startOfDay = LocalDate.now(businessZone).atStartOfDay(businessZone).toOffsetDateTime();
            BigDecimal priorTransfersToday = ledgerRepository.getDailyTransferSum(lockedSrc.id(), startOfDay);
            if (priorTransfersToday.add(money.amount()).compareTo(dailyTransferLimit) > 0) {
                throw new BusinessException("DAILY_TRANSFER_LIMIT_EXCEEDED",
                    "Daily transfer limit of " + dailyTransferLimit + " exceeded. Transferred today: " + priorTransfersToday);
            }

            // 16. Compute new balances
            BigDecimal srcNewBal = lockedSrc.balance().subtract(money.amount());
            BigDecimal dstNewBal = lockedDst.balance().add(money.amount());

            // 17. Persist transaction and ledger entries
            String reference = generateTransactionReference();
            Long txnId = ledgerRepository.createTransaction(
                reference, "TRANSFER", money.amount(),
                request.description() != null ? request.description().trim() : null,
                currentUser.userId());

            ledgerRepository.createLedgerEntry(txnId, srcId, LedgerDirection.DEBIT.name(), money.amount(), srcNewBal);
            ledgerRepository.createLedgerEntry(txnId, dstId, LedgerDirection.CREDIT.name(), money.amount(), dstNewBal);

            ledgerRepository.updateAccountBalance(srcId, srcNewBal);
            ledgerRepository.updateAccountBalance(dstId, dstNewBal);

            // 18. Audit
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

            // 19. Atomic notifications for sender and recipient
            String maskedDst = "****" + toAccountNumber.substring(toAccountNumber.length() - 4);
            String maskedSrc = "****" + lockedSrc.accountNumber().substring(lockedSrc.accountNumber().length() - 4);
            notificationService.notifyInTransaction(
                customer.userId(),
                "TRANSFER_SENT",
                "Transfer Sent",
                "INR " + money.amount() + " sent from " + maskedSrc + " to " + maskedDst + " (Ref: " + reference + ")."
            );
            notificationService.notifyInTransaction(
                dstCustomer.userId(),
                "TRANSFER_RECEIVED",
                "Transfer Received",
                "INR " + money.amount() + " received into " + maskedDst + " from " + maskedSrc + " (Ref: " + reference + ")."
            );

            // 20. Build response and complete idempotency record
            TransferResponse response = new TransferResponse(
                txnId, reference, "TRANSFER", money.amount(),
                srcId, maskedDst, srcNewBal, OffsetDateTime.now());

            completeIdempotency(currentUser.userId(), idempotencyKey, txnId, response);
            return new TransferExecutionResult(response, false);
        } catch (RuntimeException ex) {
            String reason = ex.getMessage() != null ? ex.getMessage() : ex.getClass().getSimpleName();
            auditService.recordIndependent(
                currentUser.userId(),
                "TRANSFER_REJECTED",
                "ACCOUNT",
                String.valueOf(request.fromAccountId()),
                Map.of("reason", reason)
            );
            throw ex;
        }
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

