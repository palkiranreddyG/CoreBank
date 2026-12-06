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
import com.corebank.identity.MailSender;
import com.corebank.identity.UserRecord;
import com.corebank.identity.UserRepository;
import com.corebank.notification.NotificationService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * Service managing simulated Indian KYC onboarding submissions and employee review workflows.
 * All KYC documents and checks are simulated; no external government APIs are called.
 */
@Service
public class KycService {

    private static final Logger log = LoggerFactory.getLogger(KycService.class);
    private static final int MAX_FILE_BYTES = 1_048_576; // 1 MB
    private static final Pattern PAN_PATTERN = Pattern.compile("^[A-Z]{5}[0-9]{4}[A-Z]$");
    private static final Pattern AADHAAR_PATTERN = Pattern.compile("^[0-9]{12}$");
    private static final Pattern PASSPORT_PATTERN = Pattern.compile("^[A-Z][0-9]{7}$");
    private static final Pattern VOTER_ID_PATTERN = Pattern.compile("^[A-Z]{3}[0-9]{7}$");
    private static final Pattern DL_PATTERN = Pattern.compile("^[A-Z0-9-]{8,20}$");
    private static final Pattern PIN_PATTERN = Pattern.compile("^[1-9][0-9]{5}$");

    private final KycRepository kycRepository;
    private final CustomerRepository customerRepository;
    private final UserRepository userRepository;
    private final AccountService accountService;
    private final AuditService auditService;
    private final NotificationService notificationService;
    private final MailSender mailSender;

    public KycService(
            KycRepository kycRepository,
            CustomerRepository customerRepository,
            UserRepository userRepository,
            AccountService accountService,
            AuditService auditService,
            NotificationService notificationService,
            MailSender mailSender) {
        this.kycRepository = kycRepository;
        this.customerRepository = customerRepository;
        this.userRepository = userRepository;
        this.accountService = accountService;
        this.auditService = auditService;
        this.notificationService = notificationService;
        this.mailSender = mailSender;
    }

    @Transactional
    public KycSubmissionItem submitKyc(
            CurrentUser currentUser,
            String rawDocumentType,
            String rawDocumentNumber,
            MultipartFile file) {
        return submitKyc(currentUser, rawDocumentType, rawDocumentNumber, file, KycAdditionalDetails.empty());
    }

    @Transactional
    public KycSubmissionItem submitKyc(
            CurrentUser currentUser,
            String rawDocumentType,
            String rawDocumentNumber,
            MultipartFile file,
            KycAdditionalDetails details) {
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

        KycAdditionalDetails safeDetails = details != null ? details : KycAdditionalDetails.empty();
        List<FieldErrorItem> fieldErrors = new ArrayList<>();

        KycDocumentType docType = parseDocumentType(rawDocumentType);
        String docNumber = rawDocumentNumber != null ? rawDocumentNumber.trim().toUpperCase() : "";
        if (docNumber.length() < 4 || docNumber.length() > 30) {
            fieldErrors.add(new FieldErrorItem("documentNumber", "documentNumber must be between 4 and 30 characters."));
        } else {
            validateDocumentFormat(docType, docNumber, "documentNumber", fieldErrors);
        }

        boolean hasPan = safeDetails.hasPan() == null || safeDetails.hasPan();
        boolean form60Declared = Boolean.TRUE.equals(safeDetails.form60Declared());
        String panMasked = null;
        String panHash = null;

        if (safeDetails.hasPan() != null) {
            if (hasPan) {
                String pan = safeDetails.panNumber() != null ? safeDetails.panNumber().trim().toUpperCase() : "";
                if (!PAN_PATTERN.matcher(pan).matches()) {
                    fieldErrors.add(new FieldErrorItem("panNumber", "Valid 10-character PAN (e.g. ABCDE1234F) is required unless Form 60 is declared."));
                } else {
                    panMasked = maskDocumentNumber(pan);
                    panHash = sha256Hex("PAN:" + pan);
                }
            } else if (!form60Declared) {
                fieldErrors.add(new FieldErrorItem("form60Declared", "Form 60 declaration is required when PAN is not provided."));
            }
        } else if (docType == KycDocumentType.PAN && fieldErrors.isEmpty()) {
            panMasked = maskDocumentNumber(docNumber);
            panHash = sha256Hex("PAN:" + docNumber);
        }

        String ovdType = null;
        String ovdMasked = null;
        String ovdHash = null;
        if (safeDetails.ovdType() != null && !safeDetails.ovdType().isBlank()) {
            KycDocumentType parsedOvd = parseDocumentType(safeDetails.ovdType());
            if (parsedOvd == KycDocumentType.PAN) {
                fieldErrors.add(new FieldErrorItem("ovdType", "Select an Officially Valid Document (Aadhaar, Passport, Voter ID, or Driving Licence)."));
            } else {
                ovdType = parsedOvd.name();
                String ovdNum = safeDetails.ovdNumber() != null ? safeDetails.ovdNumber().trim().toUpperCase() : docNumber;
                validateDocumentFormat(parsedOvd, ovdNum, "ovdNumber", fieldErrors);
                ovdMasked = maskDocumentNumber(ovdNum);
                ovdHash = sha256Hex(ovdType + ":" + ovdNum);
            }
        }

        String postalCode = trimOrNull(safeDetails.postalCode());
        if (postalCode != null && !PIN_PATTERN.matcher(postalCode).matches()) {
            fieldErrors.add(new FieldErrorItem("postalCode", "PIN code must be a valid 6-digit Indian postal code."));
        }

        if (!fieldErrors.isEmpty()) {
            throw new FieldValidationException(fieldErrors);
        }

        if (safeDetails.requireDocument() && (file == null || file.isEmpty())) {
            throw new BusinessException("DOCUMENT_REQUIRED", "A supporting identity/OVD document (PNG, JPG, or PDF) is required.");
        }

        String masked = maskDocumentNumber(docNumber);
        String docHash = sha256Hex(docType.name() + ":" + docNumber);

        String fileName = null;
        String contentType = null;
        Integer sizeBytes = null;
        byte[] data = null;

        if (file != null) {
            if (file.isEmpty()) {
                throw new BusinessException("INVALID_DOCUMENT_FILE", "Uploaded document file cannot be empty.");
            }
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

        String fatherOrSpouse = trimOrNull(safeDetails.fatherOrSpouseName());
        String nationality = trimOrNull(safeDetails.nationality());
        String addressLine = trimOrNull(safeDetails.addressLine());
        String city = trimOrNull(safeDetails.city());
        String state = trimOrNull(safeDetails.state());
        String occupation = trimOrNull(safeDetails.occupation());
        String incomeBand = trimOrNull(safeDetails.incomeBand());

        if (fatherOrSpouse != null || nationality != null || addressLine != null || city != null || state != null || postalCode != null || occupation != null || incomeBand != null) {
            String combinedAddress = buildCombinedAddress(addressLine, city, state, postalCode);
            customerRepository.updateKycDemographicDetails(
                customer.id(),
                fatherOrSpouse,
                nationality,
                combinedAddress,
                city,
                state,
                postalCode,
                occupation,
                incomeBand
            );
        }

        Long submissionId = kycRepository.insert(
            customer.id(),
            docType.name(),
            masked,
            docHash,
            fileName,
            contentType,
            sizeBytes,
            data,
            hasPan,
            form60Declared,
            panMasked,
            panHash,
            ovdType,
            ovdMasked,
            ovdHash,
            fatherOrSpouse,
            nationality,
            addressLine != null ? addressLine : customer.address(),
            city,
            state,
            postalCode,
            occupation != null ? occupation : customer.occupation(),
            incomeBand != null ? incomeBand : customer.incomeBand()
        );

        customerRepository.updateStatus(customer.id(), "KYC_PENDING");

        auditService.record(
            currentUser.userId(),
            "KYC_SUBMITTED",
            "KYC_SUBMISSION",
            submissionId.toString(),
            Map.of("documentType", docType.name(), "maskedDocumentNumber", masked, "simulated", true)
        );

        for (Long adminUserId : userRepository.findUserIdsByRole("ADMIN")) {
            notificationService.notifyInTransaction(
                adminUserId,
                "KYC_SUBMITTED",
                "New KYC Submission",
                customer.fullName() + " submitted " + docType.name() + " KYC (#" + submissionId + ") for review."
            );
        }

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
    public long countPending() {
        return kycRepository.countSubmissions("PENDING");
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

        CustomerRecord customer = customerRepository.findByIdForUpdate(submission.customerId())
            .orElseThrow(() -> new NotFoundException("CUSTOMER_NOT_FOUND", "Customer not found: " + submission.customerId()));

        kycRepository.updateDecision(submissionId, "APPROVED", null, adminUser.userId());
        customerRepository.updateStatus(customer.id(), "KYC_APPROVED");

        // Auto-open the customer's first SAVINGS account upon KYC approval (idempotent/duplicate-safe)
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

        Boolean emailDelivered = null;
        String emailError = null;
        String customerEmail = userRepository.findById(customer.userId()).map(UserRecord::email).orElse(null);
        if (customerEmail != null) {
            try {
                mailSender.sendKycApprovedEmail(customerEmail, customer.fullName(), maskedAcct);
                emailDelivered = true;
            } catch (RuntimeException ex) {
                log.warn("KYC approved for customerId={}, but email delivery failed: {}", customer.id(), ex.getMessage());
                emailDelivered = false;
                emailError = ex.getMessage();
            }
        }

        return KycSubmissionItem.from(kycRepository.findById(submissionId).orElseThrow(), emailDelivered, emailError);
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

        CustomerRecord customer = customerRepository.findByIdForUpdate(submission.customerId())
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

        Boolean emailDelivered = null;
        String emailError = null;
        String customerEmail = userRepository.findById(customer.userId()).map(UserRecord::email).orElse(null);
        if (customerEmail != null) {
            try {
                mailSender.sendKycRejectedEmail(customerEmail, customer.fullName(), trimmedReason);
                emailDelivered = true;
            } catch (RuntimeException ex) {
                log.warn("KYC rejected for customerId={}, but email delivery failed: {}", customer.id(), ex.getMessage());
                emailDelivered = false;
                emailError = ex.getMessage();
            }
        }

        return KycSubmissionItem.from(kycRepository.findById(submissionId).orElseThrow(), emailDelivered, emailError);
    }

    private KycDocumentType parseDocumentType(String raw) {
        if (raw == null || raw.isBlank()) {
            throw new FieldValidationException(List.of(
                new FieldErrorItem("documentType", "documentType must be AADHAAR, PAN, PASSPORT, VOTER_ID, DRIVING_LICENCE, NPR_LETTER, or NREGA_JOB_CARD.")
            ));
        }
        try {
            return KycDocumentType.valueOf(raw.trim().toUpperCase());
        } catch (IllegalArgumentException e) {
            throw new FieldValidationException(List.of(
                new FieldErrorItem("documentType", "documentType must be AADHAAR, PAN, PASSPORT, VOTER_ID, DRIVING_LICENCE, NPR_LETTER, or NREGA_JOB_CARD.")
            ));
        }
    }

    private void validateDocumentFormat(KycDocumentType type, String value, String fieldName, List<FieldErrorItem> errors) {
        boolean valid = switch (type) {
            case PAN -> PAN_PATTERN.matcher(value).matches();
            case AADHAAR -> AADHAAR_PATTERN.matcher(value).matches();
            case PASSPORT -> PASSPORT_PATTERN.matcher(value).matches();
            case VOTER_ID -> VOTER_ID_PATTERN.matcher(value).matches();
            case DRIVING_LICENCE -> DL_PATTERN.matcher(value).matches();
            case NPR_LETTER, NREGA_JOB_CARD -> value.length() >= 6 && value.length() <= 30;
        };
        if (!valid) {
            String msg = switch (type) {
                case PAN -> "PAN must be 10 characters (e.g. ABCDE1234F).";
                case AADHAAR -> "Aadhaar number must be exactly 12 numeric digits.";
                case PASSPORT -> "Indian Passport number must be 1 letter followed by 7 digits (e.g. A1234567).";
                case VOTER_ID -> "Voter ID (EPIC) must be 3 letters followed by 7 digits (e.g. ABC1234567).";
                case DRIVING_LICENCE -> "Driving Licence number must be 8 to 20 alphanumeric characters.";
                default -> "Document number format is invalid.";
            };
            errors.add(new FieldErrorItem(fieldName, msg));
        }
    }

    private String trimOrNull(String s) {
        if (s == null) return null;
        String t = s.trim();
        return t.isEmpty() ? null : t;
    }

    private String buildCombinedAddress(String addressLine, String city, String state, String postalCode) {
        List<String> parts = new ArrayList<>();
        if (addressLine != null) parts.add(addressLine);
        if (city != null) parts.add(city);
        if (state != null) parts.add(state);
        if (postalCode != null) parts.add(postalCode);
        return parts.isEmpty() ? null : String.join(", ", parts);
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
