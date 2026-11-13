package com.corebank.admin;

import com.corebank.account.AccountResponse;
import com.corebank.account.AccountService;
import com.corebank.account.AccountStatus;
import com.corebank.account.AdminAccountStatusRequest;
import com.corebank.common.security.CurrentUser;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * REST controller for administrative account operations.
 * Protected by Spring Security requiring ROLE_ADMIN authority.
 */
@RestController
@RequestMapping("/api/v1/admin/accounts")
public class AdminAccountController {

    private final AccountService accountService;

    public AdminAccountController(AccountService accountService) {
        this.accountService = accountService;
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

