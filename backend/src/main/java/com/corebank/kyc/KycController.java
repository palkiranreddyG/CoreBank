package com.corebank.kyc;

import com.corebank.common.security.CurrentUser;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/**
 * Customer REST controller for simulated KYC onboarding submissions and status inquiry.
 */
@RestController
@RequestMapping("/api/v1/kyc")
@PreAuthorize("hasRole('CUSTOMER')")
public class KycController {

    private final KycService kycService;

    public KycController(KycService kycService) {
        this.kycService = kycService;
    }

    @PostMapping(value = "/submissions", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<KycSubmissionItem> submitMultipart(
            @RequestParam("documentType") String documentType,
            @RequestParam("documentNumber") String documentNumber,
            @RequestParam(value = "hasPan", required = false) Boolean hasPan,
            @RequestParam(value = "panNumber", required = false) String panNumber,
            @RequestParam(value = "form60Declared", required = false) Boolean form60Declared,
            @RequestParam(value = "ovdType", required = false) String ovdType,
            @RequestParam(value = "ovdNumber", required = false) String ovdNumber,
            @RequestParam(value = "fatherOrSpouseName", required = false) String fatherOrSpouseName,
            @RequestParam(value = "nationality", required = false) String nationality,
            @RequestParam(value = "addressLine", required = false) String addressLine,
            @RequestParam(value = "city", required = false) String city,
            @RequestParam(value = "state", required = false) String state,
            @RequestParam(value = "postalCode", required = false) String postalCode,
            @RequestParam(value = "occupation", required = false) String occupation,
            @RequestParam(value = "incomeBand", required = false) String incomeBand,
            @RequestParam(value = "requireDocument", defaultValue = "false") boolean requireDocument,
            @RequestPart(value = "file", required = false) MultipartFile file) {
        CurrentUser currentUser = CurrentUser.getCurrentUser();
        KycAdditionalDetails details = new KycAdditionalDetails(
            hasPan, panNumber, form60Declared, ovdType, ovdNumber,
            fatherOrSpouseName, nationality, addressLine, city, state, postalCode,
            occupation, incomeBand, requireDocument
        );
        KycSubmissionItem response = kycService.submitKyc(currentUser, documentType, documentNumber, file, details);
        return ResponseEntity.status(HttpStatus.CREATED).body(response);
    }

    @PostMapping(value = "/submissions", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<KycSubmissionItem> submitJson(@Valid @RequestBody KycSubmissionRequest request) {
        CurrentUser currentUser = CurrentUser.getCurrentUser();
        KycSubmissionItem response = kycService.submitKyc(currentUser, request.documentType(), request.documentNumber(), null);
        return ResponseEntity.status(HttpStatus.CREATED).body(response);
    }

    @GetMapping("/status")
    public ResponseEntity<KycStatusResponse> getStatus() {
        CurrentUser currentUser = CurrentUser.getCurrentUser();
        return ResponseEntity.ok(kycService.getStatus(currentUser));
    }
}
