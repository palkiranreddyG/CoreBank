package com.corebank.admin;

import com.corebank.account.AccountResponse;
import com.corebank.account.AccountService;
import com.corebank.account.AccountStatus;
import com.corebank.account.AdminAccountStatusRequest;
import com.corebank.common.security.CurrentUser;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * REST controller for administrative account operations.
 * Protected by Spring Security requiring ROLE_ADMIN authority.
 */
@RestController
@RequestMapping("/api/v1/admin/accounts")
public class AdminAccountController {

    private final AccountService accountService;
    private final AdminService adminService;

    public AdminAccountController(AccountService accountService, AdminService adminService) {
        this.accountService = accountService;
        this.adminService = adminService;
    }

    @GetMapping
    public ResponseEntity<AdminPageResponse<AdminAccountItem>> getAccounts(
            @RequestParam(value = "q", required = false) String q,
            @RequestParam(value = "type", required = false) String type,
            @RequestParam(value = "status", required = false) String status,
            @RequestParam(value = "page", defaultValue = "0") int page,
            @RequestParam(value = "size", defaultValue = "20") int size) {
        return ResponseEntity.ok(adminService.searchAccounts(q, type, status, page, size));
    }

    @PostMapping("/{id}/freeze")
    public ResponseEntity<AccountResponse> freezeAccount(
            @PathVariable Long id,
            @Valid @RequestBody AdminAccountStatusRequest request) {
        CurrentUser adminUser = CurrentUser.getCurrentUser();
        AccountResponse response = accountService.adminChangeStatus(adminUser, id, AccountStatus.FROZEN, request.reason());
        return ResponseEntity.ok(response);
    }

    @PostMapping("/{id}/unfreeze")
    public ResponseEntity<AccountResponse> unfreezeAccount(
            @PathVariable Long id,
            @Valid @RequestBody AdminAccountStatusRequest request) {
        CurrentUser adminUser = CurrentUser.getCurrentUser();
        AccountResponse response = accountService.adminChangeStatus(adminUser, id, AccountStatus.ACTIVE, request.reason());
        return ResponseEntity.ok(response);
    }

    @PostMapping("/{id}/close")
    public ResponseEntity<AccountResponse> closeAccount(
            @PathVariable Long id,
            @Valid @RequestBody AdminAccountStatusRequest request) {
        CurrentUser adminUser = CurrentUser.getCurrentUser();
        AccountResponse response = accountService.adminChangeStatus(adminUser, id, AccountStatus.CLOSED, request.reason());
        return ResponseEntity.ok(response);
    }
}
