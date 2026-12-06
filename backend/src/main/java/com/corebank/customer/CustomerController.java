package com.corebank.customer;

import com.corebank.common.security.CurrentUser;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * REST controller for customer profile operations.
 */
@RestController
@RequestMapping("/api/v1/customers")
public class CustomerController {

    private final CustomerService customerService;

    public CustomerController(CustomerService customerService) {
        this.customerService = customerService;
    }

    @GetMapping("/me")
    public ResponseEntity<CustomerProfileResponse> getMyProfile() {
        CurrentUser currentUser = CurrentUser.getCurrentUser();
        CustomerProfileResponse profile = customerService.getProfile(currentUser);
        return ResponseEntity.ok(profile);
    }

    @PutMapping("/me")
    public ResponseEntity<CustomerProfileResponse> updateMyProfile(@Valid @RequestBody UpdateCustomerProfileRequest request) {
        CurrentUser currentUser = CurrentUser.getCurrentUser();
        CustomerProfileResponse updated = customerService.updateProfile(currentUser, request);
        return ResponseEntity.ok(updated);
    }

    @PutMapping("/me/profile-completion")
    public ResponseEntity<CustomerProfileResponse> completeMyProfile(@Valid @RequestBody ProfileCompletionRequest request) {
        CurrentUser currentUser = CurrentUser.getCurrentUser();
        CustomerProfileResponse updated = customerService.completeProfile(currentUser, request);
        return ResponseEntity.ok(updated);
    }

    @PostMapping({"/me/onboarding/acknowledge", "/me/acknowledge-onboarding"})
    @PreAuthorize("hasRole('CUSTOMER')")
    public ResponseEntity<CustomerProfileResponse> acknowledgeOnboarding() {
        CurrentUser currentUser = CurrentUser.getCurrentUser();
        return ResponseEntity.ok(customerService.acknowledgeOnboarding(currentUser));
    }
}

