package com.corebank.admin;

import com.corebank.common.error.NotFoundException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.OffsetDateTime;
import java.time.YearMonth;
import java.util.List;

/**
 * Service orchestrating administrative search, reporting, and statistics.
 * Strictly read-only operations with sanitized inputs and masked outputs.
 */
@Service
@Transactional(readOnly = true)
public class AdminService {

    private final AdminRepository adminRepository;

    public AdminService(AdminRepository adminRepository) {
        this.adminRepository = adminRepository;
    }

    public AdminPageResponse<AdminCustomerItem> searchCustomers(String q, String status, int page, int size) {
        int normPage = Math.max(page, 0);
        int normSize = size <= 0 ? 20 : Math.min(size, 100);
        int offset = normPage * normSize;

        long totalElements = adminRepository.countCustomers(q, status);
        int totalPages = normSize == 0 ? 0 : (int) Math.ceil((double) totalElements / normSize);
        List<AdminCustomerItem> content = adminRepository.findCustomers(q, status, normSize, offset);

        return new AdminPageResponse<>(content, normPage, normSize, totalElements, totalPages);
    }

    public AdminCustomerDetailResponse getCustomerDetails(Long id) {
        AdminRepository.CustomerRaw raw = adminRepository.findCustomerById(id)
            .orElseThrow(() -> new NotFoundException("Customer not found: " + id));

        List<AdminCustomerAccountItem> accounts = adminRepository.findAccountsByCustomerId(id);

        return new AdminCustomerDetailResponse(
            raw.id(),
            raw.fullName(),
            AdminMaskingUtils.maskEmail(raw.email()),
            AdminMaskingUtils.maskPhone(raw.phone()),
            raw.dateOfBirth(),
            raw.address(),
            raw.status(),
            raw.createdAt(),
            raw.updatedAt(),
            accounts
        );
    }

    public AdminPageResponse<AdminAccountItem> searchAccounts(String q, String type, String status, int page, int size) {
        int normPage = Math.max(page, 0);
        int normSize = size <= 0 ? 20 : Math.min(size, 100);
        int offset = normPage * normSize;

        long totalElements = adminRepository.countAccounts(q, type, status);
        int totalPages = normSize == 0 ? 0 : (int) Math.ceil((double) totalElements / normSize);
        List<AdminAccountItem> content = adminRepository.findAccounts(q, type, status, normSize, offset);

        return new AdminPageResponse<>(content, normPage, normSize, totalElements, totalPages);
    }

    public AdminPageResponse<AdminTransactionItem> searchTransactions(
            String fromStr,
            String toStr,
            String type,
            String accountNumber,
            int page,
            int size) {

        int normPage = Math.max(page, 0);
        int normSize = size <= 0 ? 20 : Math.min(size, 100);
        int offset = normPage * normSize;

        OffsetDateTime from = AdminDateUtils.parseDateOrDateTime(fromStr, false);
        OffsetDateTime to = AdminDateUtils.parseDateOrDateTime(toStr, true);

        long totalElements = adminRepository.countTransactions(from, to, type, accountNumber);
        int totalPages = normSize == 0 ? 0 : (int) Math.ceil((double) totalElements / normSize);
        List<AdminTransactionItem> content = adminRepository.findTransactions(from, to, type, accountNumber, normSize, offset);

        return new AdminPageResponse<>(content, normPage, normSize, totalElements, totalPages);
    }

    public List<MonthlySummaryItem> getMonthlySummary(Integer year) {
        int targetYear = (year == null || year <= 0) ? java.time.LocalDate.now(AdminDateUtils.BUSINESS_ZONE).getYear() : year;
        return adminRepository.getMonthlySummary(targetYear);
    }

    public AdminStatsResponse getStats() {
        return adminRepository.getStats();
    }

    public List<TopAccountItem> getTopAccounts(Integer n, String fromStr, String toStr) {
        int limit = (n == null || n <= 0) ? 10 : Math.min(n, 50);
        OffsetDateTime from = AdminDateUtils.parseDateOrDateTime(fromStr, false);
        OffsetDateTime to = AdminDateUtils.parseDateOrDateTime(toStr, true);
        return adminRepository.getTopAccounts(limit, from, to);
    }

    public InterestReportResponse getInterestReport(String monthStr) {
        if (monthStr == null || monthStr.isBlank()) {
            throw new IllegalArgumentException("Month parameter is required (format: yyyy-MM)");
        }
        YearMonth month = YearMonth.parse(monthStr.trim());
        return adminRepository.getInterestReport(month);
    }

    public AdminPageResponse<AdminAuditItem> searchAuditLogs(
            Long actorUserId,
            String action,
            String fromStr,
            String toStr,
            int page,
            int size) {

        int normPage = Math.max(page, 0);
        int normSize = size <= 0 ? 20 : Math.min(size, 100);
        int offset = normPage * normSize;

        OffsetDateTime from = AdminDateUtils.parseDateOrDateTime(fromStr, false);
        OffsetDateTime to = AdminDateUtils.parseDateOrDateTime(toStr, true);

        long totalElements = adminRepository.countAuditLogs(actorUserId, action, from, to);
        int totalPages = normSize == 0 ? 0 : (int) Math.ceil((double) totalElements / normSize);
        List<AdminAuditItem> content = adminRepository.findAuditLogs(actorUserId, action, from, to, normSize, offset);

        return new AdminPageResponse<>(content, normPage, normSize, totalElements, totalPages);
    }
}

