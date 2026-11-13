package com.corebank.interest;

import com.corebank.common.security.CurrentUser;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.YearMonth;
import java.util.List;

/**
 * Administrative controller for configuring interest rates and triggering monthly interest accruals.
 */
@RestController
@RequestMapping("/api/v1/admin/interest")
@PreAuthorize("hasRole('ADMIN')")
public class InterestAdminController {

    private final InterestService interestService;

    public InterestAdminController(InterestService interestService) {
        this.interestService = interestService;
    }

    @PostMapping("/run")
    public ResponseEntity<InterestRunResult> runInterest(@Valid @RequestBody RunInterestRequest request) {
        CurrentUser currentUser = CurrentUser.getCurrentUser();
        Long adminUserId = currentUser != null ? currentUser.userId() : null;

        YearMonth month = YearMonth.parse(request.month());
        InterestRunResult result = interestService.runForMonth(month, adminUserId);
        return ResponseEntity.ok(result);
    }

    @GetMapping("/config")
    public ResponseEntity<List<InterestConfigResponse>> getConfigurations() {
        return ResponseEntity.ok(interestService.getConfigurations());
    }

    @PostMapping("/config")
    public ResponseEntity<InterestConfigResponse> createConfiguration(
            @Valid @RequestBody SetInterestConfigRequest request) {
        CurrentUser currentUser = CurrentUser.getCurrentUser();
        Long adminUserId = currentUser != null ? currentUser.userId() : null;

        InterestConfigResponse response = interestService.createConfiguration(request, adminUserId);
        return ResponseEntity.status(HttpStatus.CREATED).body(response);
    }
}

