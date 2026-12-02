package com.corebank.admin;

import com.corebank.account.AccountResponse;
import com.corebank.account.AccountService;
import com.corebank.account.AccountStatus;
import com.corebank.account.AdminAccountStatusRequest;
import com.corebank.common.security.CurrentUser;
import com.corebank.ledger.BranchExecutionResult;
import com.corebank.ledger.BranchOperationRequest;
import com.corebank.ledger.BranchTransactionResponse;
import com.corebank.ledger.LedgerService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * REST controller for administrative and branch account operations.
 */
@RestController
@RequestMapping("/api/v1/admin/accounts")
public class AdminAccountController {

    private final AccountService accountService;
    private final AdminService adminService;
    private final LedgerService ledgerService;

    public AdminAccountController(AccountService accountService, AdminService adminService, LedgerService ledgerService) {
        this.accountService = accountService;
        this.adminService = adminService;
        this.ledgerService = ledgerService;
    }

    @GetMapping
    @PreAuthorize("hasAnyRole('TELLER', 'ADMIN')")
    public ResponseEntity<AdminPageResponse<AdminAccountItem>> getAccounts(
            @RequestParam(value = "q", required = false) String q,
            @RequestParam(value = "type", required = false) String type,
            @RequestParam(value = "status", required = false) String status,
            @RequestParam(value = "page", defaultValue = "0") int page,
            @RequestParam(value = "size", defaultValue = "20") int size) {
        return ResponseEntity.ok(adminService.searchAccounts(q, type, status, page, size));
    }

    @PostMapping("/{id}/branch-deposits")
    @PreAuthorize("hasAnyRole('TELLER', 'ADMIN')")
    public ResponseEntity<BranchTransactionResponse> branchDeposit(
            @PathVariable Long id,
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
            @Valid @RequestBody BranchOperationRequest request) {
        CurrentUser employee = CurrentUser.getCurrentUser();
        BranchExecutionResult result = ledgerService.executeBranchDeposit(employee, id, idempotencyKey, request);
        if (result.isReplay()) {
            return ResponseEntity.ok()
                .header("Idempotent-Replay", "true")
                .body(result.response());
        }
        return ResponseEntity.status(HttpStatus.CREATED).body(result.response());
    }

    @PostMapping("/{id}/branch-withdrawals")
    @PreAuthorize("hasAnyRole('TELLER', 'ADMIN')")
    public ResponseEntity<BranchTransactionResponse> branchWithdrawal(
            @PathVariable Long id,
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
            @Valid @RequestBody BranchOperationRequest request) {
        CurrentUser employee = CurrentUser.getCurrentUser();
        BranchExecutionResult result = ledgerService.executeBranchWithdrawal(employee, id, idempotencyKey, request);
        if (result.isReplay()) {
            return ResponseEntity.ok()
                .header("Idempotent-Replay", "true")
                .body(result.response());
        }
        return ResponseEntity.status(HttpStatus.CREATED).body(result.response());
    }

    @PostMapping("/{id}/freeze")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<AccountResponse> freezeAccount(
            @PathVariable Long id,
            @Valid @RequestBody AdminAccountStatusRequest request) {
        CurrentUser adminUser = CurrentUser.getCurrentUser();
        AccountResponse response = accountService.adminChangeStatus(adminUser, id, AccountStatus.FROZEN, request.reason());
        return ResponseEntity.ok(response);
    }

    @PostMapping("/{id}/unfreeze")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<AccountResponse> unfreezeAccount(
            @PathVariable Long id,
            @Valid @RequestBody AdminAccountStatusRequest request) {
        CurrentUser adminUser = CurrentUser.getCurrentUser();
        AccountResponse response = accountService.adminChangeStatus(adminUser, id, AccountStatus.ACTIVE, request.reason());
        return ResponseEntity.ok(response);
    }

    @PostMapping("/{id}/close")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<AccountResponse> closeAccount(
            @PathVariable Long id,
            @Valid @RequestBody AdminAccountStatusRequest request) {
        CurrentUser adminUser = CurrentUser.getCurrentUser();
        AccountResponse response = accountService.adminChangeStatus(adminUser, id, AccountStatus.CLOSED, request.reason());
        return ResponseEntity.ok(response);
    }
}
