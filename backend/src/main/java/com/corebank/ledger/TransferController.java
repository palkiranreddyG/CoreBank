package com.corebank.ledger;

import com.corebank.common.security.CurrentUser;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * REST controller for fund transfers between accounts.
 */
@RestController
@RequestMapping("/api/v1/transfers")
public class TransferController {

    private final LedgerService ledgerService;

    public TransferController(LedgerService ledgerService) {
        this.ledgerService = ledgerService;
    }

    @PostMapping
    public ResponseEntity<TransferResponse> transfer(
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
            @Valid @RequestBody TransferRequest request) {
        CurrentUser currentUser = CurrentUser.getCurrentUser();
        TransferExecutionResult result = ledgerService.executeTransfer(currentUser, idempotencyKey, request);

        if (result.isReplay()) {
            return ResponseEntity.ok()
                .header("Idempotent-Replay", "true")
                .body(result.response());
        }

        return ResponseEntity.status(HttpStatus.CREATED).body(result.response());
    }
}

