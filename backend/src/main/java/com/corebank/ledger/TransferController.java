package com.corebank.ledger;

import com.corebank.common.security.ClientIpResolver;
import com.corebank.common.security.CurrentUser;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * REST controller for recipient verification and fund transfers between accounts.
 */
@RestController
@RequestMapping("/api/v1/transfers")
@PreAuthorize("hasRole('CUSTOMER')")
public class TransferController {

    private final LedgerService ledgerService;
    private final RecipientVerificationService recipientVerificationService;
    private final ClientIpResolver clientIpResolver;

    public TransferController(
            LedgerService ledgerService,
            RecipientVerificationService recipientVerificationService,
            ClientIpResolver clientIpResolver) {
        this.ledgerService = ledgerService;
        this.recipientVerificationService = recipientVerificationService;
        this.clientIpResolver = clientIpResolver;
    }

    @PostMapping("/verify-recipient")
    public ResponseEntity<VerifyRecipientResponse> verifyRecipient(
            @Valid @RequestBody VerifyRecipientRequest request,
            HttpServletRequest httpRequest) {
        CurrentUser currentUser = CurrentUser.getCurrentUser();
        String clientIp = clientIpResolver.resolve(httpRequest);
        VerifyRecipientResponse response = recipientVerificationService.verifyRecipient(
            currentUser, request.accountNumber(), clientIp);
        return ResponseEntity.ok(response);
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
