package com.corebank.admin;

import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * REST controller for administrative reports and analytics.
 * Requires ROLE_ADMIN privilege.
 */
@RestController
@RequestMapping("/api/v1/admin/reports")
@PreAuthorize("hasRole('ADMIN')")
public class AdminReportController {

    private final AdminService adminService;

    public AdminReportController(AdminService adminService) {
        this.adminService = adminService;
    }

    @GetMapping("/monthly-summary")
    public ResponseEntity<List<MonthlySummaryItem>> getMonthlySummary(
            @RequestParam(value = "year", required = false) Integer year) {
        return ResponseEntity.ok(adminService.getMonthlySummary(year));
    }

    @GetMapping("/stats")
    public ResponseEntity<AdminStatsResponse> getStats() {
        return ResponseEntity.ok(adminService.getStats());
    }

    @GetMapping("/top-accounts")
    public ResponseEntity<List<TopAccountItem>> getTopAccounts(
            @RequestParam(value = "n", defaultValue = "10") Integer n,
            @RequestParam(value = "from", required = false) String from,
            @RequestParam(value = "to", required = false) String to) {
        return ResponseEntity.ok(adminService.getTopAccounts(n, from, to));
    }

    @GetMapping("/interest")
    public ResponseEntity<InterestReportResponse> getInterestReport(
            @RequestParam(value = "month") String month) {
        return ResponseEntity.ok(adminService.getInterestReport(month));
    }
}

