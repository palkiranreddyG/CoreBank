package com.corebank.ledger;

import com.corebank.common.security.CurrentUser;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * REST controller for managing verified transfer beneficiaries.
 */
@RestController
@RequestMapping("/api/v1/beneficiaries")
@PreAuthorize("hasRole('CUSTOMER')")
public class BeneficiaryController {

    private final BeneficiaryService beneficiaryService;

    public BeneficiaryController(BeneficiaryService beneficiaryService) {
        this.beneficiaryService = beneficiaryService;
    }

    @PostMapping
    public ResponseEntity<BeneficiaryResponse> create(@Valid @RequestBody CreateBeneficiaryRequest request) {
        CurrentUser currentUser = CurrentUser.getCurrentUser();
        BeneficiaryResponse created = beneficiaryService.addBeneficiary(currentUser, request);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @GetMapping
    public ResponseEntity<List<BeneficiaryResponse>> list() {
        CurrentUser currentUser = CurrentUser.getCurrentUser();
        return ResponseEntity.ok(beneficiaryService.listBeneficiaries(currentUser));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable Long id) {
        CurrentUser currentUser = CurrentUser.getCurrentUser();
        beneficiaryService.removeBeneficiary(currentUser, id);
        return ResponseEntity.noContent().build();
    }
}
