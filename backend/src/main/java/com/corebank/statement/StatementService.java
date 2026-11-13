package com.corebank.statement;

import com.corebank.account.AccountRecord;
import com.corebank.account.AccountRepository;
import com.corebank.account.LuhnUtils;
import com.corebank.common.error.NotFoundException;
import com.corebank.common.security.CurrentUser;
import com.corebank.customer.CustomerRecord;
import com.corebank.customer.CustomerRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.List;

/**
 * Service managing customer transaction history, mini-statements, and
 * double-entry account statements with window-computed running balances.
 */
@Service
public class StatementService {

    private final StatementRepository statementRepository;
    private final AccountRepository accountRepository;
    private final CustomerRepository customerRepository;
    private final ZoneId businessZone;

    public StatementService(
            StatementRepository statementRepository,
            AccountRepository accountRepository,
            CustomerRepository customerRepository,
            @Value("${corebank.business-zone:Asia/Kolkata}") String businessZoneStr) {
        this.statementRepository = statementRepository;
        this.accountRepository = accountRepository;
        this.customerRepository = customerRepository;
        this.businessZone = ZoneId.of(businessZoneStr != null ? businessZoneStr : "Asia/Kolkata");
    }

    private AccountRecord validateAndGetAccount(CurrentUser currentUser, Long accountId) {
        if (currentUser == null) {
            throw new NotFoundException("CUSTOMER_NOT_FOUND", "Authenticated customer profile not found.");
        }

        CustomerRecord customer = customerRepository.findByUserId(currentUser.userId())
            .orElseThrow(() -> new NotFoundException("CUSTOMER_NOT_FOUND", "Customer profile not found for user."));

        AccountRecord account = accountRepository.findById(accountId)
            .orElseThrow(() -> new NotFoundException("ACCOUNT_NOT_FOUND", "Account not found: " + accountId));

        if ("SYSTEM".equalsIgnoreCase(account.kind()) ||
            account.customerId() == null ||
            !account.customerId().equals(customer.id())) {
            throw new NotFoundException("ACCOUNT_NOT_FOUND", "Account not found: " + accountId);
        }

        return account;
    }

    public TransactionPageResponse getTransactions(
            CurrentUser currentUser,
            Long accountId,
            int page,
            int size,
            String sort,
            LocalDate from,
            LocalDate to,
            String type) {

        validateAndGetAccount(currentUser, accountId);

        if (from != null && to != null && from.isAfter(to)) {
            throw new IllegalArgumentException("'from' date cannot be after 'to' date.");
        }

        int limit = Math.min(Math.max(size, 1), 100);
        int pageNumber = Math.max(page, 0);
        int offset = pageNumber * limit;

        OffsetDateTime fromTime = from != null ? from.atStartOfDay(businessZone).toOffsetDateTime() : null;
        OffsetDateTime toTime = to != null ? to.plusDays(1).atStartOfDay(businessZone).toOffsetDateTime() : null;

        long totalElements = statementRepository.countTransactions(accountId, fromTime, toTime, type);
        int totalPages = totalElements == 0 ? 0 : (int) Math.ceil((double) totalElements / limit);

        List<TransactionItemResponse> items = statementRepository.findTransactions(
            accountId, fromTime, toTime, type, sort, limit, offset
        );

        return new TransactionPageResponse(items, pageNumber, limit, totalElements, totalPages);
    }

    public List<TransactionItemResponse> getMiniStatement(CurrentUser currentUser, Long accountId) {
        validateAndGetAccount(currentUser, accountId);
        return statementRepository.getMiniStatement(accountId, 10);
    }

    public StatementResponse getStatement(
            CurrentUser currentUser,
            Long accountId,
            LocalDate from,
            LocalDate to,
            Integer page,
            Integer size) {

        AccountRecord account = validateAndGetAccount(currentUser, accountId);

        LocalDate effFrom;
        LocalDate effTo;

        if (from == null && to == null) {
            // Open-ended range covering whole account history
            effFrom = account.createdAt() != null
                ? account.createdAt().atZoneSameInstant(businessZone).toLocalDate()
                : LocalDate.of(2000, 1, 1);
            effTo = LocalDate.now(businessZone);
        } else {
            if (from == null || to == null) {
                throw new IllegalArgumentException("'from' and 'to' date parameters are required for statements.");
            }
            if (from.isAfter(to)) {
                throw new IllegalArgumentException("'from' date cannot be after 'to' date.");
            }
            if (ChronoUnit.DAYS.between(from, to) > 366) {
                throw new IllegalArgumentException("Statement date range cannot exceed 366 days.");
            }
            effFrom = from;
            effTo = to;
        }

        OffsetDateTime fromTime = effFrom.atStartOfDay(businessZone).toOffsetDateTime();
        OffsetDateTime toTime = effTo.plusDays(1).atStartOfDay(businessZone).toOffsetDateTime();

        StatementRepository.StatementSummary summary = statementRepository.getStatementSummary(accountId, fromTime, toTime);

        BigDecimal openingBalance = summary.openingBalance().setScale(2, RoundingMode.HALF_EVEN);
        BigDecimal totalDebits = summary.totalDebits().setScale(2, RoundingMode.HALF_EVEN);
        BigDecimal totalCredits = summary.totalCredits().setScale(2, RoundingMode.HALF_EVEN);
        BigDecimal closingBalance = openingBalance.add(totalCredits).subtract(totalDebits).setScale(2, RoundingMode.HALF_EVEN);

        StatementAccountSummary accountSummary = new StatementAccountSummary(
            LuhnUtils.mask(account.accountNumber()),
            account.type()
        );

        if (page != null || size != null) {
            int p = page != null ? Math.max(page, 0) : 0;
            int s = size != null ? Math.min(Math.max(size, 1), 100) : 20;
            int offset = p * s;

            List<StatementEntryResponse> entries = statementRepository.getStatementEntries(
                accountId, fromTime, toTime, s, offset
            );
            long totalElements = summary.countInRange();
            int totalPages = totalElements == 0 ? 0 : (int) Math.ceil((double) totalElements / s);

            return new StatementResponse(
                accountSummary, effFrom, effTo, openingBalance, closingBalance, totalDebits, totalCredits,
                entries, p, s, totalElements, totalPages
            );
        } else {
            List<StatementEntryResponse> entries = statementRepository.getStatementEntries(
                accountId, fromTime, toTime, null, null
            );
            return new StatementResponse(
                accountSummary, effFrom, effTo, openingBalance, closingBalance, totalDebits, totalCredits,
                entries, null, null, null, null
            );
        }
    }
}

