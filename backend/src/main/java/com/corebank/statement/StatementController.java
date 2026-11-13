package com.corebank.statement;

import com.corebank.common.security.CurrentUser;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;

/**
 * REST controller for account transaction history, mini-statements, and periodic statements.
 */
@RestController
@RequestMapping("/api/v1/accounts")
public class StatementController {

    private final StatementService statementService;

    public StatementController(StatementService statementService) {
        this.statementService = statementService;
    }

    @GetMapping("/{id}/transactions")
    public ResponseEntity<TransactionPageResponse> getTransactions(
            @PathVariable("id") Long id,
            @RequestParam(value = "page", defaultValue = "0") int page,
            @RequestParam(value = "size", defaultValue = "20") int size,
            @RequestParam(value = "sort", defaultValue = "desc") String sort,
            @RequestParam(value = "from", required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(value = "to", required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(value = "type", required = false) String type) {

        CurrentUser currentUser = CurrentUser.getCurrentUser();
        TransactionPageResponse response = statementService.getTransactions(
            currentUser, id, page, size, sort, from, to, type
        );
        return ResponseEntity.ok(response);
    }

    @GetMapping("/{id}/mini-statement")
    public ResponseEntity<List<TransactionItemResponse>> getMiniStatement(
            @PathVariable("id") Long id) {

        CurrentUser currentUser = CurrentUser.getCurrentUser();
        List<TransactionItemResponse> response = statementService.getMiniStatement(currentUser, id);
        return ResponseEntity.ok(response);
    }

    @GetMapping("/{id}/statement")
    public ResponseEntity<StatementResponse> getStatement(
            @PathVariable("id") Long id,
            @RequestParam(value = "from", required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(value = "to", required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(value = "page", required = false) Integer page,
            @RequestParam(value = "size", required = false) Integer size) {

        CurrentUser currentUser = CurrentUser.getCurrentUser();
        StatementResponse response = statementService.getStatement(currentUser, id, from, to, page, size);
        return ResponseEntity.ok(response);
    }
}

