package com.corebank.statement;

import com.corebank.common.security.CurrentUser;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * REST controller for viewing a single transaction receipt by reference.
 */
@RestController
@RequestMapping("/api/v1/transactions")
public class TransactionReceiptController {

    private final TransactionReceiptService receiptService;

    public TransactionReceiptController(TransactionReceiptService receiptService) {
        this.receiptService = receiptService;
    }

    @GetMapping("/{reference}")
    public ResponseEntity<TransactionReceiptResponse> getReceipt(@PathVariable String reference) {
        CurrentUser currentUser = CurrentUser.getCurrentUser();
        return ResponseEntity.ok(receiptService.getReceipt(currentUser, reference));
    }
}
