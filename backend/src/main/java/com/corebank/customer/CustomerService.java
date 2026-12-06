package com.corebank.customer;

import com.corebank.audit.AuditService;
import com.corebank.common.error.BusinessException;
import com.corebank.common.error.ConflictException;
import com.corebank.common.error.FieldErrorItem;
import com.corebank.common.error.FieldValidationException;
import com.corebank.common.error.NotFoundException;
import com.corebank.common.security.CurrentUser;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Service managing customer profile inquiries and updates.
 */
@Service
public class CustomerService {

    private final CustomerRepository customerRepository;
    private final AuditService auditService;

    public CustomerService(CustomerRepository customerRepository, AuditService auditService) {
        this.customerRepository = customerRepository;
        this.auditService = auditService;
    }

    public CustomerProfileResponse getProfile(CurrentUser currentUser) {
        if (currentUser == null) {
            throw new NotFoundException("CUSTOMER_NOT_FOUND", "Authenticated customer profile not found.");
        }

        CustomerRecord customer = customerRepository.findByUserId(currentUser.userId())
            .orElseThrow(() -> new NotFoundException("CUSTOMER_NOT_FOUND", "Customer profile not found for user."));

        return CustomerProfileResponse.from(customer);
    }

    @Transactional
    public CustomerProfileResponse updateProfile(CurrentUser currentUser, UpdateCustomerProfileRequest request) {
        if (currentUser == null) {
            throw new NotFoundException("CUSTOMER_NOT_FOUND", "Authenticated customer profile not found.");
        }

        CustomerRecord customer = customerRepository.findByUserId(currentUser.userId())
            .orElseThrow(() -> new NotFoundException("CUSTOMER_NOT_FOUND", "Customer profile not found for user."));

        List<FieldErrorItem> fieldErrors = new ArrayList<>();
        if (request.fullName() == null || request.fullName().trim().isEmpty()) {
            fieldErrors.add(new FieldErrorItem("fullName", "Full name is required."));
        } else if (request.fullName().trim().length() > 120) {
            fieldErrors.add(new FieldErrorItem("fullName", "Full name cannot exceed 120 characters."));
        }

        if (request.phone() == null || request.phone().trim().isEmpty()) {
            fieldErrors.add(new FieldErrorItem("phone", "Phone number is required."));
        } else {
            String p = request.phone().trim();
            if (p.length() < 7 || p.length() > 20) {
                fieldErrors.add(new FieldErrorItem("phone", "Phone number must be between 7 and 20 digits."));
            }
        }

        if (request.address() != null && request.address().trim().length() > 300) {
            fieldErrors.add(new FieldErrorItem("address", "Address cannot exceed 300 characters."));
        }

        if (!fieldErrors.isEmpty()) {
            throw new FieldValidationException(fieldErrors);
        }

        String trimmedPhone = request.phone().trim();
        String trimmedFullName = request.fullName().trim();
        String trimmedAddress = request.address() != null ? request.address().trim() : null;

        if (customerRepository.existsByPhoneExcludingCustomer(trimmedPhone, customer.id())) {
            throw new ConflictException("RESOURCE_ALREADY_EXISTS", "A customer with this phone number already exists.");
        }

        customerRepository.updateProfile(customer.id(), trimmedFullName, trimmedPhone, trimmedAddress);

        auditService.record(
            currentUser.userId(),
            "CUSTOMER_PROFILE_UPDATED",
            "CUSTOMER",
            customer.id().toString(),
            Map.of("phone", trimmedPhone, "fullName", trimmedFullName)
        );

        CustomerRecord updated = customerRepository.findById(customer.id())
            .orElseThrow(() -> new NotFoundException("CUSTOMER_NOT_FOUND", "Updated customer profile not found."));

        return CustomerProfileResponse.from(updated);
    }

    @Transactional
    public CustomerProfileResponse completeProfile(CurrentUser currentUser, ProfileCompletionRequest request) {
        if (currentUser == null) {
            throw new NotFoundException("CUSTOMER_NOT_FOUND", "Authenticated customer profile not found.");
        }

        CustomerRecord customer = customerRepository.findByUserId(currentUser.userId())
            .orElseThrow(() -> new NotFoundException("CUSTOMER_NOT_FOUND", "Customer profile not found for user."));

        String status = customer.status();
        if (!"EMAIL_VERIFIED".equalsIgnoreCase(status)
                && !"PROFILE_COMPLETE".equalsIgnoreCase(status)
                && !"KYC_REJECTED".equalsIgnoreCase(status)) {
            throw new BusinessException(
                "INVALID_CUSTOMER_STATUS",
                "Profile completion is not allowed in current status: " + status
            );
        }

        String nextStatus = "EMAIL_VERIFIED".equalsIgnoreCase(status) ? "PROFILE_COMPLETE" : status;
        customerRepository.updateProfileCompletion(
            customer.id(),
            request.address().trim(),
            request.occupation().trim(),
            request.incomeBand().trim(),
            nextStatus
        );

        auditService.record(
            currentUser.userId(),
            "CUSTOMER_PROFILE_COMPLETED",
            "CUSTOMER",
            customer.id().toString(),
            Map.of("status", nextStatus, "occupation", request.occupation().trim(), "incomeBand", request.incomeBand().trim())
        );

        CustomerRecord updated = customerRepository.findById(customer.id())
            .orElseThrow(() -> new NotFoundException("CUSTOMER_NOT_FOUND", "Updated customer profile not found."));
        return CustomerProfileResponse.from(updated);
    }

    @Transactional
    public CustomerProfileResponse acknowledgeOnboarding(CurrentUser currentUser) {
        if (currentUser == null) {
            throw new NotFoundException("CUSTOMER_NOT_FOUND", "Authenticated customer profile not found.");
        }
        CustomerRecord customer = customerRepository.findByUserId(currentUser.userId())
            .orElseThrow(() -> new NotFoundException("CUSTOMER_NOT_FOUND", "Customer profile not found for user."));

        if (!"KYC_APPROVED".equalsIgnoreCase(customer.status())
                && !"ACTIVE".equalsIgnoreCase(customer.status())) {
            throw new BusinessException(
                "INVALID_CUSTOMER_STATUS",
                "Onboarding can only be acknowledged after KYC approval. Current status: " + customer.status()
            );
        }

        if (customer.onboardingAckAt() == null) {
            customerRepository.markOnboardingAcknowledged(customer.id());
            auditService.record(
                currentUser.userId(),
                "ONBOARDING_ACKNOWLEDGED",
                "CUSTOMER",
                customer.id().toString(),
                Map.of("status", customer.status())
            );
        }

        CustomerRecord updated = customerRepository.findById(customer.id())
            .orElseThrow(() -> new NotFoundException("CUSTOMER_NOT_FOUND", "Updated customer profile not found."));
        return CustomerProfileResponse.from(updated);
    }
}

