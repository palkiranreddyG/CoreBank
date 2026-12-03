package com.corebank.ledger;

import com.corebank.account.AccountRecord;
import com.corebank.audit.AuditService;
import com.corebank.common.error.BusinessException;
import com.corebank.common.error.ConflictException;
import com.corebank.common.error.NotFoundException;
import com.corebank.common.security.CurrentUser;
import com.corebank.customer.CustomerRecord;
import com.corebank.customer.CustomerRepository;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;

/**
 * Service managing customer saved beneficiaries (max 20, verified recipients only, masked outputs).
 */
@Service
public class BeneficiaryService {

    private static final int MAX_BENEFICIARIES = 20;

    private final BeneficiaryRepository beneficiaryRepository;
    private final CustomerRepository customerRepository;
    private final RecipientVerificationService verificationService;
    private final AuditService auditService;

    public BeneficiaryService(
            BeneficiaryRepository beneficiaryRepository,
            CustomerRepository customerRepository,
            RecipientVerificationService verificationService,
            AuditService auditService) {
        this.beneficiaryRepository = beneficiaryRepository;
        this.customerRepository = customerRepository;
        this.verificationService = verificationService;
        this.auditService = auditService;
    }

    @Transactional
    public BeneficiaryResponse addBeneficiary(CurrentUser currentUser, CreateBeneficiaryRequest request) {
        CustomerRecord customer = customerRepository.findByUserId(currentUser.userId())
            .orElseThrow(() -> new NotFoundException("CUSTOMER_NOT_FOUND", "Customer profile not found."));

        AccountRecord recipientAccount = verificationService.validateTokenForBeneficiary(
            currentUser.userId(), request.verificationToken());

        if (beneficiaryRepository.countActiveByCustomerId(customer.id()) >= MAX_BENEFICIARIES) {
            throw new BusinessException(
                "BENEFICIARY_LIMIT_EXCEEDED",
                "Maximum limit of " + MAX_BENEFICIARIES + " beneficiaries reached."
            );
        }

        if (beneficiaryRepository.existsActive(customer.id(), recipientAccount.id())) {
            throw new ConflictException("DUPLICATE_BENEFICIARY", "This recipient account is already saved as a beneficiary.");
        }

        String nickname = request.nickname().trim();
        Long id;
        try {
            id = beneficiaryRepository.insert(customer.id(), recipientAccount.id(), nickname);
        } catch (DuplicateKeyException e) {
            throw new ConflictException("DUPLICATE_BENEFICIARY", "This recipient account is already saved as a beneficiary.");
        }

        auditService.record(
            currentUser.userId(),
            "BENEFICIARY_ADDED",
            "BENEFICIARY",
            id.toString(),
            Map.of("nickname", nickname)
        );

        return beneficiaryRepository.findActiveByIdAndCustomerId(id, customer.id())
            .orElseThrow(() -> new NotFoundException("BENEFICIARY_NOT_FOUND", "Saved beneficiary not found."));
    }

    @Transactional(readOnly = true)
    public List<BeneficiaryResponse> listBeneficiaries(CurrentUser currentUser) {
        CustomerRecord customer = customerRepository.findByUserId(currentUser.userId())
            .orElseThrow(() -> new NotFoundException("CUSTOMER_NOT_FOUND", "Customer profile not found."));
        return beneficiaryRepository.findActiveByCustomerId(customer.id());
    }

    @Transactional
    public PrepareBeneficiaryTransferResponse prepareTransfer(CurrentUser currentUser, Long beneficiaryId, String clientIp) {
        CustomerRecord customer = customerRepository.findByUserId(currentUser.userId())
            .orElseThrow(() -> new NotFoundException("CUSTOMER_NOT_FOUND", "Customer profile not found."));

        BeneficiaryRepository.BeneficiaryTarget target = beneficiaryRepository
            .findTargetByIdAndCustomerId(beneficiaryId, customer.id())
            .orElseThrow(() -> new NotFoundException("BENEFICIARY_NOT_FOUND", "Beneficiary not found: " + beneficiaryId));

        VerifyRecipientResponse verified = verificationService.verifyRecipient(currentUser, target.accountNumber(), clientIp);
        return new PrepareBeneficiaryTransferResponse(
            target.id(),
            target.accountNumber(),
            verified.maskedAccountNumber(),
            verified.registeredName(),
            target.nickname(),
            verified.verificationToken()
        );
    }

    @Transactional
    public void removeBeneficiary(CurrentUser currentUser, Long beneficiaryId) {
        CustomerRecord customer = customerRepository.findByUserId(currentUser.userId())
            .orElseThrow(() -> new NotFoundException("CUSTOMER_NOT_FOUND", "Customer profile not found."));

        int updated = beneficiaryRepository.softDelete(beneficiaryId, customer.id());
        if (updated == 0) {
            throw new NotFoundException("BENEFICIARY_NOT_FOUND", "Beneficiary not found: " + beneficiaryId);
        }

        auditService.record(
            currentUser.userId(),
            "BENEFICIARY_REMOVED",
            "BENEFICIARY",
            beneficiaryId.toString(),
            Map.of()
        );
    }
}
