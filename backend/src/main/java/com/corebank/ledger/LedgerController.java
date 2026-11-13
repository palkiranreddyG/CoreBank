package com.corebank.ledger;

import com.corebank.common.security.CurrentUser;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * REST controller for deposit and withdrawal transactions on customer bank accounts.
 */
@RestController
@RequestMapping("/api/v1/accounts/{id}")
public class LedgerController {

    private final LedgerService ledgerService;

    public LedgerController(LedgerService ledgerService) {
        this.ledgerService = ledgerService;
    }

    @PostMapping("/deposits")
    public ResponseEntity<TransactionResponse> deposit(
            @PathVariable Long id,
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
            @Valid @RequestBody DepositRequest request) {
        CurrentUser currentUser = CurrentUser.getCurrentUser();
        LedgerExecutionResult result = ledgerService.executeDeposit(currentUser, id, idempotencyKey, request);

        if (result.isReplay()) {
            return ResponseEntity.ok()
                .header("Idempotent-Replay", "true")
                .body(result.response());
        }

        return ResponseEntity.status(HttpStatus.CREATED).body(result.response());
    }

    @PostMapping("/withdrawals")
    public ResponseEntity<TransactionResponse> withdraw(
            @PathVariable Long id,
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
            @Valid @RequestBody WithdrawalRequest request) {
        CurrentUser currentUser = CurrentUser.getCurrentUser();
        LedgerExecutionResult result = ledgerService.executeWithdrawal(currentUser, id, idempotencyKey, request);

        if (result.isReplay()) {
            return ResponseEntity.ok()
                .header("Idempotent-Replay", "true")
                .body(result.response());
        }

        return ResponseEntity.status(HttpStatus.CREATED).body(result.response());
    }
}

