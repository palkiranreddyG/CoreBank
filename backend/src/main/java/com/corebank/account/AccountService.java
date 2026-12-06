package com.corebank.account;

import com.corebank.audit.AuditService;
import com.corebank.common.error.BusinessException;
import com.corebank.common.error.FieldErrorItem;
import com.corebank.common.error.FieldValidationException;
import com.corebank.common.error.NotFoundException;
import com.corebank.common.security.CurrentUser;
import com.corebank.customer.CustomerRecord;
import com.corebank.customer.CustomerRepository;
import com.corebank.notification.NotificationService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

/**
 * Service managing retail bank account creation, ownership inquiries, and administrative status lifecycle.
 */
@Service
public class AccountService {

    private final AccountRepository accountRepository;
    private final CustomerRepository customerRepository;
    private final AuditService auditService;
    private final NotificationService notificationService;

    public AccountService(
            AccountRepository accountRepository,
            CustomerRepository customerRepository,
            AuditService auditService,
            NotificationService notificationService) {
        this.accountRepository = accountRepository;
        this.customerRepository = customerRepository;
        this.auditService = auditService;
        this.notificationService = notificationService;
    }

    @Transactional
    public AccountResponse openAccount(CurrentUser currentUser, CreateAccountRequest request) {
        if (currentUser == null) {
            throw new NotFoundException("CUSTOMER_NOT_FOUND", "Authenticated customer profile not found.");
        }

        CustomerRecord customer = customerRepository.findByUserId(currentUser.userId())
            .orElseThrow(() -> new NotFoundException("CUSTOMER_NOT_FOUND", "Customer profile not found for user."));

        if (!"KYC_APPROVED".equalsIgnoreCase(customer.status())) {
            throw new BusinessException(
                "CUSTOMER_KYC_NOT_APPROVED",
                "Customer status is " + customer.status() + "; accounts can only be opened after KYC approval."
            );
        }

        if (request.type() == null || (!request.type().equalsIgnoreCase("SAVINGS") && !request.type().equalsIgnoreCase("CURRENT"))) {
            throw new FieldValidationException(List.of(
                new FieldErrorItem("type", "Account type must be either SAVINGS or CURRENT.")
            ));
        }

        String normalizedType = request.type().trim().toUpperCase();
        return createCustomerAccount(currentUser.userId(), customer, normalizedType);
    }

    @Transactional
    public AccountResponse openInitialSavingsAccountForKyc(Long actorUserId, CustomerRecord customer) {
        var existingAccounts = accountRepository.findByCustomerId(customer.id()).stream()
            .filter(acc -> !"CLOSED".equalsIgnoreCase(acc.status()))
            .toList();
        if (!existingAccounts.isEmpty()) {
            var savings = existingAccounts.stream()
                .filter(acc -> "SAVINGS".equalsIgnoreCase(acc.type()))
                .findFirst()
                .orElse(existingAccounts.get(0));
            return AccountResponse.from(savings, true);
        }
        return createCustomerAccount(actorUserId, customer, "SAVINGS");
    }

    private AccountResponse createCustomerAccount(Long actorUserId, CustomerRecord customer, String normalizedType) {
        int activeCount = accountRepository.countNonClosedAccountsByCustomerId(customer.id());
        if (activeCount >= 5) {
            throw new BusinessException(
                "ACCOUNT_LIMIT_EXCEEDED",
                "Customer has reached the maximum allowed limit of 5 non-closed accounts."
            );
        }

        Long sequenceValue = accountRepository.getNextAccountNumberSequence();
        String accountNumber = LuhnUtils.generateAccountNumber(sequenceValue);

        Long accountId = accountRepository.createAccount(
            accountNumber,
            customer.id(),
            "CUSTOMER",
            normalizedType,
            "ACTIVE",
            "INR",
            BigDecimal.ZERO
        );

        auditService.record(
            actorUserId,
            "ACCOUNT_OPENED",
            "ACCOUNT",
            accountId.toString(),
            Map.of("accountNumber", accountNumber, "type", normalizedType, "customerId", customer.id().toString())
        );

        AccountRecord created = accountRepository.findById(accountId)
            .orElseThrow(() -> new NotFoundException("ACCOUNT_NOT_FOUND", "Created account not found."));

        return AccountResponse.from(created, true);
    }

    public List<AccountResponse> getCallerAccounts(CurrentUser currentUser) {
        if (currentUser == null) {
            throw new NotFoundException("CUSTOMER_NOT_FOUND", "Authenticated customer profile not found.");
        }

        CustomerRecord customer = customerRepository.findByUserId(currentUser.userId())
            .orElseThrow(() -> new NotFoundException("CUSTOMER_NOT_FOUND", "Customer profile not found for user."));

        return accountRepository.findByCustomerId(customer.id()).stream()
            .map(acc -> AccountResponse.from(acc, true))
            .toList();
    }

    public AccountResponse getCallerAccountById(CurrentUser currentUser, Long accountId) {
        if (currentUser == null) {
            throw new NotFoundException("CUSTOMER_NOT_FOUND", "Authenticated customer profile not found.");
        }

        CustomerRecord customer = customerRepository.findByUserId(currentUser.userId())
            .orElseThrow(() -> new NotFoundException("CUSTOMER_NOT_FOUND", "Customer profile not found for user."));

        AccountRecord account = accountRepository.findById(accountId)
            .orElseThrow(() -> new NotFoundException("ACCOUNT_NOT_FOUND", "Account not found: " + accountId));

        if (account.customerId() == null || !account.customerId().equals(customer.id())) {
            // Never return 403; return 404 to prevent account enumeration
            throw new NotFoundException("ACCOUNT_NOT_FOUND", "Account not found: " + accountId);
        }

        return AccountResponse.from(account, true);
    }

    @Transactional
    public AccountResponse adminChangeStatus(CurrentUser adminUser, Long accountId, AccountStatus targetStatus, String reason) {
        if (reason == null || reason.trim().length() < 5) {
            throw new FieldValidationException(List.of(
                new FieldErrorItem("reason", "Reason is required and must be at least 5 characters.")
            ));
        }

        AccountRecord account = accountRepository.findByIdForUpdate(accountId)
            .orElseThrow(() -> new NotFoundException("ACCOUNT_NOT_FOUND", "Account not found: " + accountId));

        if ("SYSTEM".equalsIgnoreCase(account.kind())) {
            throw new BusinessException(
                "SYSTEM_ACCOUNT_IMMUTABLE",
                "Administrative status mutations cannot be performed on system accounts."
            );
        }

        AccountStatus currentStatus;
        try {
            currentStatus = AccountStatus.valueOf(account.status());
        } catch (IllegalArgumentException e) {
            throw new BusinessException("INVALID_CURRENT_STATUS", "Account currently has unknown status: " + account.status());
        }

        currentStatus.validateTransition(targetStatus, account.balance());

        boolean isClosed = (targetStatus == AccountStatus.CLOSED);
        accountRepository.updateStatus(account.id(), targetStatus.name(), isClosed);

        auditService.record(
            adminUser != null ? adminUser.userId() : null,
            "ACCOUNT_" + targetStatus.name(),
            "ACCOUNT",
            account.id().toString(),
            Map.of(
                "reason", reason.trim(),
                "previousStatus", currentStatus.name(),
                "newStatus", targetStatus.name()
            )
        );

        if (account.customerId() != null) {
            customerRepository.findById(account.customerId()).ifPresent(customer -> {
                String masked = "****" + account.accountNumber().substring(account.accountNumber().length() - 4);
                String title = switch (targetStatus) {
                    case FROZEN -> "Account Frozen";
                    case ACTIVE -> "Account Unfrozen";
                    case CLOSED -> "Account Closed";
                };
                notificationService.notifyInTransaction(
                    customer.userId(),
                    "ACCOUNT_" + targetStatus.name(),
                    title,
                    "Your account " + masked + " status changed from " + currentStatus.name() + " to " + targetStatus.name() + "."
                );
            });
        }

        AccountRecord updated = accountRepository.findById(account.id())
            .orElseThrow(() -> new NotFoundException("ACCOUNT_NOT_FOUND", "Updated account not found: " + accountId));

        return AccountResponse.from(updated, false);
    }
}

