package com.corebank.admin;

import com.corebank.common.security.CurrentUser;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * REST controller for administrative reconciliation operations.
 */
@RestController
@RequestMapping("/api/v1/admin")
public class AdminReconciliationController {

    private final AdminReconciliationService reconciliationService;

    public AdminReconciliationController(AdminReconciliationService reconciliationService) {
        this.reconciliationService = reconciliationService;
    }

    @GetMapping("/reconciliation")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ReconciliationResponse> getReconciliation() {
        CurrentUser currentUser = CurrentUser.getCurrentUser();
        ReconciliationResponse response = reconciliationService.runReconciliation(currentUser);
        return ResponseEntity.ok(response);
    }
}

