package com.corebank.kyc;

import com.corebank.account.AccountResponse;
import com.corebank.account.AccountService;
import com.corebank.admin.AdminPageResponse;
import com.corebank.audit.AuditService;
import com.corebank.common.error.BusinessException;
import com.corebank.common.error.FieldErrorItem;
import com.corebank.common.error.FieldValidationException;
import com.corebank.common.error.NotFoundException;
import com.corebank.common.security.CurrentUser;
import com.corebank.customer.CustomerRecord;
import com.corebank.customer.CustomerRepository;
import com.corebank.notification.NotificationService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;

/**
 * Service managing simulated KYC onboarding submissions and employee review workflows.
 * All KYC documents and checks are simulated; no external government APIs are called.
 */
@Service
public class KycService {

    private static final int MAX_FILE_BYTES = 1_048_576; // 1 MB

    private final KycRepository kycRepository;
    private final CustomerRepository customerRepository;
    private final AccountService accountService;
    private final AuditService auditService;
    private final NotificationService notificationService;

    public KycService(
            KycRepository kycRepository,
            CustomerRepository customerRepository,
            AccountService accountService,
            AuditService auditService,
            NotificationService notificationService) {
        this.kycRepository = kycRepository;
        this.customerRepository = customerRepository;
        this.accountService = accountService;
        this.auditService = auditService;
        this.notificationService = notificationService;
    }

    @Transactional
    public KycSubmissionItem submitKyc(
            CurrentUser currentUser,
            String rawDocumentType,
            String rawDocumentNumber,
            MultipartFile file) {
        if (currentUser == null) {
            throw new NotFoundException("CUSTOMER_NOT_FOUND", "Authenticated customer not found.");
        }

        CustomerRecord customer = customerRepository.findByUserId(currentUser.userId())
            .orElseThrow(() -> new NotFoundException("CUSTOMER_NOT_FOUND", "Customer profile not found."));

        if (!"PROFILE_COMPLETE".equalsIgnoreCase(customer.status())
                && !"KYC_REJECTED".equalsIgnoreCase(customer.status())) {
            throw new BusinessException(
                "INVALID_KYC_STATE",
                "KYC submission is only permitted when profile is PROFILE_COMPLETE or KYC_REJECTED. Current status: " + customer.status()
            );
        }

        KycDocumentType docType = parseDocumentType(rawDocumentType);
        String docNumber = rawDocumentNumber != null ? rawDocumentNumber.trim() : "";
        if (docNumber.length() < 4 || docNumber.length() > 30) {
            throw new FieldValidationException(List.of(
                new FieldErrorItem("documentNumber", "documentNumber must be between 4 and 30 characters.")
            ));
        }

        String masked = maskDocumentNumber(docNumber);
        String docHash = sha256Hex(docType.name() + ":" + docNumber.toUpperCase());

        String fileName = null;
        String contentType = null;
        Integer sizeBytes = null;
        byte[] data = null;

        if (file != null && !file.isEmpty()) {
            if (file.getSize() > MAX_FILE_BYTES) {
                throw new BusinessException("FILE_TOO_LARGE", "Uploaded document exceeds maximum allowed size of 1 MB.");
            }
            try {
                byte[] bytes = file.getBytes();
                if (bytes.length > MAX_FILE_BYTES) {
                    throw new BusinessException("FILE_TOO_LARGE", "Uploaded document exceeds maximum allowed size of 1 MB.");
                }
                contentType = detectMagicContentType(bytes);
                if (contentType == null) {
                    throw new BusinessException("INVALID_DOCUMENT_FILE", "Document must be a valid PNG, JPG, or PDF file.");
                }
                fileName = sanitizeFileName(file.getOriginalFilename(), contentType);
                sizeBytes = bytes.length;
                data = bytes;
            } catch (IOException e) {
                throw new BusinessException("INVALID_DOCUMENT_FILE", "Unable to read uploaded document file.");
            }
        }

        Long submissionId = kycRepository.insert(
            customer.id(),
            docType.name(),
            masked,
            docHash,
            fileName,
            contentType,
            sizeBytes,
            data
        );

        customerRepository.updateStatus(customer.id(), "KYC_PENDING");

        auditService.record(
            currentUser.userId(),
            "KYC_SUBMITTED",
            "KYC_SUBMISSION",
            submissionId.toString(),
            Map.of("documentType", docType.name(), "maskedDocumentNumber", masked, "simulated", true)
        );

        KycSubmissionRecord saved = kycRepository.findById(submissionId)
            .orElseThrow(() -> new NotFoundException("KYC_NOT_FOUND", "Saved KYC submission not found."));
        return KycSubmissionItem.from(saved);
    }

    @Transactional(readOnly = true)
    public KycStatusResponse getStatus(CurrentUser currentUser) {
        if (currentUser == null) {
            throw new NotFoundException("CUSTOMER_NOT_FOUND", "Authenticated customer not found.");
        }
        CustomerRecord customer = customerRepository.findByUserId(currentUser.userId())
            .orElseThrow(() -> new NotFoundException("CUSTOMER_NOT_FOUND", "Customer profile not found."));

        KycSubmissionItem latest = kycRepository.findLatestByCustomerId(customer.id())
            .map(KycSubmissionItem::from)
            .orElse(null);

        return new KycStatusResponse(customer.status(), latest, true);
    }

    @Transactional(readOnly = true)
    public AdminPageResponse<KycSubmissionItem> listSubmissions(String status, int page, int size) {
        int normPage = Math.max(page, 0);
        int normSize = size <= 0 ? 20 : Math.min(size, 100);
        int offset = normPage * normSize;

        long total = kycRepository.countSubmissions(status);
        int totalPages = normSize == 0 ? 0 : (int) Math.ceil((double) total / normSize);
        List<KycSubmissionItem> items = kycRepository.findSubmissions(status, normSize, offset)
            .stream()
            .map(KycSubmissionItem::from)
            .toList();

        return new AdminPageResponse<>(items, normPage, normSize, total, totalPages);
    }

    @Transactional(readOnly = true)
    public KycDocumentPayload getDocument(Long submissionId) {
        return kycRepository.findDocumentById(submissionId)
            .orElseThrow(() -> new NotFoundException("KYC_DOCUMENT_NOT_FOUND", "KYC document not found for submission: " + submissionId));
    }

    @Transactional
    public KycSubmissionItem approve(CurrentUser adminUser, Long submissionId) {
        KycSubmissionRecord submission = kycRepository.findByIdForUpdate(submissionId)
            .orElseThrow(() -> new NotFoundException("KYC_NOT_FOUND", "KYC submission not found: " + submissionId));

        if (!"PENDING".equalsIgnoreCase(submission.status())) {
            throw new BusinessException("INVALID_KYC_TRANSITION", "Only PENDING KYC submissions can be approved.");
        }

        CustomerRecord customer = customerRepository.findById(submission.customerId())
            .orElseThrow(() -> new NotFoundException("CUSTOMER_NOT_FOUND", "Customer not found: " + submission.customerId()));

        kycRepository.updateDecision(submissionId, "APPROVED", null, adminUser.userId());
        customerRepository.updateStatus(customer.id(), "KYC_APPROVED");

        // Auto-open the customer's first SAVINGS account upon KYC approval
        AccountResponse openedAccount = accountService.openInitialSavingsAccountForKyc(adminUser.userId(), customer);

        auditService.record(
            adminUser.userId(),
            "KYC_APPROVED",
            "KYC_SUBMISSION",
            submissionId.toString(),
            Map.of(
                "customerId", customer.id().toString(),
                "autoOpenedAccountId", openedAccount.id().toString(),
                "simulated", true
            )
        );

        String maskedAcct = "****" + openedAccount.accountNumber().substring(openedAccount.accountNumber().length() - 4);
        notificationService.notifyInTransaction(
            customer.userId(),
            "KYC_APPROVED",
            "KYC Approved & Savings Account Opened",
            "Your simulated KYC verification is approved. Savings account " + maskedAcct + " has been opened."
        );

        return KycSubmissionItem.from(kycRepository.findById(submissionId).orElseThrow());
    }

    @Transactional
    public KycSubmissionItem reject(CurrentUser adminUser, Long submissionId, String reason) {
        if (reason == null || reason.trim().length() < 5) {
            throw new FieldValidationException(List.of(
                new FieldErrorItem("reason", "Rejection reason must be at least 5 characters.")
            ));
        }

        KycSubmissionRecord submission = kycRepository.findByIdForUpdate(submissionId)
            .orElseThrow(() -> new NotFoundException("KYC_NOT_FOUND", "KYC submission not found: " + submissionId));

        if (!"PENDING".equalsIgnoreCase(submission.status())) {
            throw new BusinessException("INVALID_KYC_TRANSITION", "Only PENDING KYC submissions can be rejected.");
        }

        CustomerRecord customer = customerRepository.findById(submission.customerId())
            .orElseThrow(() -> new NotFoundException("CUSTOMER_NOT_FOUND", "Customer not found: " + submission.customerId()));

        String trimmedReason = reason.trim();
        kycRepository.updateDecision(submissionId, "REJECTED", trimmedReason, adminUser.userId());
        customerRepository.updateStatus(customer.id(), "KYC_REJECTED");

        auditService.record(
            adminUser.userId(),
            "KYC_REJECTED",
            "KYC_SUBMISSION",
            submissionId.toString(),
            Map.of("customerId", customer.id().toString(), "reason", trimmedReason, "simulated", true)
        );

        notificationService.notifyInTransaction(
            customer.userId(),
            "KYC_REJECTED",
            "KYC Submission Rejected",
            "Your simulated KYC submission was rejected: " + trimmedReason + ". You may resubmit."
        );

        return KycSubmissionItem.from(kycRepository.findById(submissionId).orElseThrow());
    }

    private KycDocumentType parseDocumentType(String raw) {
        if (raw == null || raw.isBlank()) {
            throw new FieldValidationException(List.of(
                new FieldErrorItem("documentType", "documentType must be AADHAAR, PAN, PASSPORT, or DRIVING_LICENCE.")
            ));
        }
        try {
            return KycDocumentType.valueOf(raw.trim().toUpperCase());
        } catch (IllegalArgumentException e) {
            throw new FieldValidationException(List.of(
                new FieldErrorItem("documentType", "documentType must be AADHAAR, PAN, PASSPORT, or DRIVING_LICENCE.")
            ));
        }
    }

    private String maskDocumentNumber(String docNumber) {
        if (docNumber.length() <= 4) {
            return "****";
        }
        return "*".repeat(docNumber.length() - 4) + docNumber.substring(docNumber.length() - 4);
    }

    private String detectMagicContentType(byte[] bytes) {
        if (bytes.length >= 8
                && (bytes[0] & 0xFF) == 0x89
                && bytes[1] == 0x50 && bytes[2] == 0x4E && bytes[3] == 0x47
                && bytes[4] == 0x0D && bytes[5] == 0x0A && bytes[6] == 0x1A && bytes[7] == 0x0A) {
            return "image/png";
        }
        if (bytes.length >= 3
                && (bytes[0] & 0xFF) == 0xFF
                && (bytes[1] & 0xFF) == 0xD8
                && (bytes[2] & 0xFF) == 0xFF) {
            return "image/jpeg";
        }
        if (bytes.length >= 4
                && bytes[0] == 0x25 && bytes[1] == 0x50 && bytes[2] == 0x44 && bytes[3] == 0x46) {
            return "application/pdf";
        }
        return null;
    }

    private String sanitizeFileName(String original, String contentType) {
        String ext = switch (contentType) {
            case "image/png" -> ".png";
            case "image/jpeg" -> ".jpg";
            case "application/pdf" -> ".pdf";
            default -> ".bin";
        };
        if (original == null || original.isBlank()) {
            return "kyc-document" + ext;
        }
        String base = original.replaceAll("[^a-zA-Z0-9._-]", "_");
        if (base.length() > 120) {
            base = base.substring(0, 120);
        }
        return base;
    }

    private String sha256Hex(String input) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(md.digest(input.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 unavailable", e);
        }
    }
}
