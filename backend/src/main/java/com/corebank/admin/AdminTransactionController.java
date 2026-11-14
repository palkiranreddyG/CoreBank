package com.corebank.admin;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * REST controller for administrative transaction querying.
 * Requires ROLE_ADMIN privilege.
 */
@RestController
@RequestMapping("/api/v1/admin/transactions")
public class AdminTransactionController {

    private final AdminService adminService;

    public AdminTransactionController(AdminService adminService) {
        this.adminService = adminService;
    }

    @GetMapping
    public ResponseEntity<AdminPageResponse<AdminTransactionItem>> getTransactions(
            @RequestParam(value = "from", required = false) String from,
            @RequestParam(value = "to", required = false) String to,
            @RequestParam(value = "type", required = false) String type,
            @RequestParam(value = "accountNumber", required = false) String accountNumber,
            @RequestParam(value = "page", defaultValue = "0") int page,
            @RequestParam(value = "size", defaultValue = "20") int size) {
        return ResponseEntity.ok(adminService.searchTransactions(from, to, type, accountNumber, page, size));
    }
}

