package com.corebank.kyc;

import com.corebank.admin.AdminPageResponse;
import com.corebank.common.security.CurrentUser;
import jakarta.validation.Valid;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/**
 * Employee REST controller for reviewing simulated KYC submissions.
 * TELLER and ADMIN can view; only ADMIN can approve or reject.
 */
@RestController
@RequestMapping("/api/v1/admin/kyc")
public class AdminKycController {

    private final KycService kycService;

    public AdminKycController(KycService kycService) {
        this.kycService = kycService;
    }

    @GetMapping("/submissions")
    @PreAuthorize("hasAnyRole('TELLER', 'ADMIN')")
    public ResponseEntity<AdminPageResponse<KycSubmissionItem>> listSubmissions(
            @RequestParam(value = "status", required = false) String status,
            @RequestParam(value = "page", defaultValue = "0") int page,
            @RequestParam(value = "size", defaultValue = "20") int size) {
        return ResponseEntity.ok(kycService.listSubmissions(status, page, size));
    }

    @GetMapping("/pending-count")
    @PreAuthorize("hasAnyRole('TELLER', 'ADMIN')")
    public ResponseEntity<Map<String, Long>> getPendingCount() {
        return ResponseEntity.ok(Map.of("pendingCount", kycService.countPending()));
    }

    @GetMapping("/submissions/{id}/document")
    @PreAuthorize("hasAnyRole('TELLER', 'ADMIN')")
    public ResponseEntity<byte[]> getDocument(
            @PathVariable Long id,
            @RequestParam(value = "download", defaultValue = "true") boolean download) {
        KycDocumentPayload payload = kycService.getDocument(id);
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.parseMediaType(payload.contentType()));
        ContentDisposition disposition = download
            ? ContentDisposition.attachment().filename(payload.fileName()).build()
            : ContentDisposition.inline().filename(payload.fileName()).build();
        headers.setContentDisposition(disposition);
        headers.set("X-Content-Type-Options", "nosniff");
        return ResponseEntity.ok().headers(headers).body(payload.data());
    }

    @PostMapping("/{id}/approve")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<KycSubmissionItem> approve(@PathVariable Long id) {
        CurrentUser adminUser = CurrentUser.getCurrentUser();
        return ResponseEntity.ok(kycService.approve(adminUser, id));
    }

    @PostMapping("/{id}/reject")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<KycSubmissionItem> reject(
            @PathVariable Long id,
            @Valid @RequestBody KycRejectRequest request) {
        CurrentUser adminUser = CurrentUser.getCurrentUser();
        return ResponseEntity.ok(kycService.reject(adminUser, id, request.reason()));
    }
}
