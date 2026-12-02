package com.corebank.admin;

import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * REST controller for administrative customer search and profile inspection.
 * Accessible to TELLER and ADMIN roles.
 */
@RestController
@RequestMapping("/api/v1/admin/customers")
@PreAuthorize("hasAnyRole('TELLER', 'ADMIN')")
public class AdminCustomerController {

    private final AdminService adminService;

    public AdminCustomerController(AdminService adminService) {
        this.adminService = adminService;
    }

    @GetMapping
    public ResponseEntity<AdminPageResponse<AdminCustomerItem>> getCustomers(
            @RequestParam(value = "q", required = false) String q,
            @RequestParam(value = "status", required = false) String status,
            @RequestParam(value = "page", defaultValue = "0") int page,
            @RequestParam(value = "size", defaultValue = "20") int size) {
        return ResponseEntity.ok(adminService.searchCustomers(q, status, page, size));
    }

    @GetMapping("/{id}")
    public ResponseEntity<AdminCustomerDetailResponse> getCustomerById(@PathVariable("id") Long id) {
        return ResponseEntity.ok(adminService.getCustomerDetails(id));
    }
}

