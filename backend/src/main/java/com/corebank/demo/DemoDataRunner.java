package com.corebank.demo;

import com.corebank.account.AccountRecord;
import com.corebank.account.AccountRepository;
import com.corebank.account.AccountResponse;
import com.corebank.account.AccountService;
import com.corebank.account.AccountStatus;
import com.corebank.account.CreateAccountRequest;
import com.corebank.admin.AdminReconciliationService;
import com.corebank.common.security.CurrentUser;
import com.corebank.customer.CustomerRecord;
import com.corebank.customer.CustomerRepository;
import com.corebank.identity.MpinRecord;
import com.corebank.identity.MpinRepository;
import com.corebank.identity.MpinService;
import com.corebank.identity.UserRepository;
import com.corebank.kyc.KycRepository;
import com.corebank.kyc.KycSubmissionRecord;
import com.corebank.ledger.BranchOperationRequest;
import com.corebank.ledger.LedgerRepository;
import com.corebank.ledger.LedgerService;
import com.corebank.ledger.RecipientVerificationService;
import com.corebank.ledger.TransferRequest;
import com.corebank.ledger.VerifyRecipientResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.CommandLineRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.core.annotation.Order;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDate;
import java.util.HexFormat;
import java.util.Optional;
import java.util.UUID;

/**
 * Idempotent demo seed runner — enabled ONLY with the "demo" Spring profile for the dev DB.
 * Never activates in prod or test. All credentials and MPINs are demo-only.
 */
@Component
@Profile("demo")
@Order(2)
public class DemoDataRunner implements CommandLineRunner {

    private static final Logger log = LoggerFactory.getLogger(DemoDataRunner.class);

    private static final String TELLER_EMAIL = "teller@demo.corebank.local";
    private static final String ALICE_EMAIL  = "alice@demo.corebank.local";
    private static final String BOB_EMAIL    = "bob@demo.corebank.local";
    private static final String CAROL_EMAIL  = "carol@demo.corebank.local";
    private static final String DAVE_EMAIL   = "dave@demo.corebank.local";
    private static final String EVE_EMAIL    = "eve@demo.corebank.local";
    private static final String FRANK_EMAIL  = "frank@demo.corebank.local";

    private static final String ALICE_MPIN = "482916";
    private static final String BOB_MPIN   = "739284";
    private static final String CAROL_MPIN = "258369";
    private static final String DAVE_MPIN  = "619473";

    private static final String FRANK_REJECTION_REASON =
        "Synthetic document number mismatch in demo verification.";

    private final CustomerRepository customerRepository;
    private final KycRepository kycRepository;
    private final AccountService accountService;
    private final AccountRepository accountRepository;
    private final MpinService mpinService;
    private final MpinRepository mpinRepository;
    private final RecipientVerificationService verificationService;
    private final LedgerService ledgerService;
    private final LedgerRepository ledgerRepository;
    private final AdminReconciliationService reconciliationService;
    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final JdbcTemplate jdbcTemplate;

    @Value("${admin.email:admin@corebank.local}")
    private String adminEmail;

    public DemoDataRunner(
            CustomerRepository customerRepository,
            KycRepository kycRepository,
            AccountService accountService,
            AccountRepository accountRepository,
            MpinService mpinService,
            MpinRepository mpinRepository,
            RecipientVerificationService verificationService,
            LedgerService ledgerService,
            LedgerRepository ledgerRepository,
            AdminReconciliationService reconciliationService,
            UserRepository userRepository,
            PasswordEncoder passwordEncoder,
            JdbcTemplate jdbcTemplate) {
        this.customerRepository = customerRepository;
        this.kycRepository = kycRepository;
        this.accountService = accountService;
        this.accountRepository = accountRepository;
        this.mpinService = mpinService;
        this.mpinRepository = mpinRepository;
        this.verificationService = verificationService;
        this.ledgerService = ledgerService;
        this.ledgerRepository = ledgerRepository;
        this.reconciliationService = reconciliationService;
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.jdbcTemplate = jdbcTemplate;
    }

    @Override
    public void run(String... args) {
        int exitCode = 0;
        try {
            String dbName = jdbcTemplate.queryForObject("SELECT current_database()", String.class);
            if ("corebank_test".equalsIgnoreCase(dbName)) {
                throw new IllegalStateException("[DEMO] Refusing to seed test database: " + dbName);
            }

            long tellerId = ensureTeller();
            CurrentUser teller = currentUser(tellerId);
            CurrentUser admin = adminUser();

            // 1. Seed/repair 4 KYC_APPROVED customers directly (no KYC requests needed) with MPINs
            CustomerRecord aliceRec = ensureApprovedCustomer(
                ALICE_EMAIL, "DemoAlice@2024", "Alice Sharma", "9810001001",
                LocalDate.of(1990, 3, 15), "12 MG Road, Bengaluru",
                "Software Engineer", "10L_25L", ALICE_MPIN);
            CustomerRecord bobRec = ensureApprovedCustomer(
                BOB_EMAIL, "DemoBob@2024", "Bob Mehta", "9820001002",
                LocalDate.of(1985, 7, 22), "45 Park Street, Kolkata",
                "Architect", "10L_25L", BOB_MPIN);
            CustomerRecord carolRec = ensureApprovedCustomer(
                CAROL_EMAIL, "DemoCarol@2024", "Carol Nair", "9830001003",
                LocalDate.of(1995, 11, 8), "7 Anna Salai, Chennai",
                "Product Designer", "5L_10L", CAROL_MPIN);
            CustomerRecord daveRec = ensureApprovedCustomer(
                DAVE_EMAIL, "DemoDave@2024", "Dave Patel", "9840001004",
                LocalDate.of(1988, 5, 30), "22 CG Road, Ahmedabad",
                "Consultant", "25L_PLUS", DAVE_MPIN);

            // 2. Seed/repair KYC_PENDING (Eve) and KYC_REJECTED (Frank)
            ensurePendingKycCustomer(
                EVE_EMAIL, "DemoEve@2024", "Eve Verma", "9850001005",
                LocalDate.of(1994, 4, 10), "18 Park Lane, Pune",
                "Analyst", "5L_10L", "PAN", "EVEPK1122M");
            ensureRejectedKycCustomer(
                admin, FRANK_EMAIL, "DemoFrank@2024", "Frank Rao", "9860001006",
                LocalDate.of(1991, 9, 5), "9 Jubilee Hills, Hyderabad",
                "Self Employed", "5L_10L", "DRIVING_LICENCE", "DL0199990001", FRANK_REJECTION_REASON);

            CurrentUser alice = currentUser(aliceRec.userId());
            CurrentUser bob   = currentUser(bobRec.userId());
            CurrentUser carol = currentUser(carolRec.userId());
            CurrentUser dave  = currentUser(daveRec.userId());

            // 3. Ensure expected accounts exist in expected states
            AccountRecord aliceSavings = ensureAccount(admin, alice, "SAVINGS", AccountStatus.ACTIVE);
            AccountRecord aliceCurrent = ensureAccount(admin, alice, "CURRENT", AccountStatus.ACTIVE);
            AccountRecord bobSavings   = ensureAccount(admin, bob,   "SAVINGS", AccountStatus.ACTIVE);
            AccountRecord carolSavings = ensureAccount(admin, carol, "SAVINGS", AccountStatus.ACTIVE);
            AccountRecord daveSavings  = ensureAccount(admin, dave,  "SAVINGS", AccountStatus.ACTIVE);
            AccountRecord daveCurrent  = ensureAccount(admin, dave,  "CURRENT", null);

            // 4. Seed initial balances and sample transfers only when accounts are unfunded and demo receipts unused
            boolean freshSeed = seedDepositIfZero(teller, aliceSavings, "50000.00", "CASH", "RCPT-DEMO-001", "Initial branch deposit");
            seedDepositIfZero(teller, aliceCurrent, "10000.00", "CHEQUE", "RCPT-DEMO-002", "Business seed capital");
            seedDepositIfZero(teller, bobSavings,   "30000.00", "CASH",   "RCPT-DEMO-003", "Opening deposit");
            seedDepositIfZero(teller, carolSavings, "20000.00", "DD",     "RCPT-DEMO-004", "Demand draft deposit");
            seedDepositIfZero(teller, daveSavings,  "80000.00", "CASH",   "RCPT-DEMO-005", "Opening deposit");

            if (daveCurrent.balance().compareTo(BigDecimal.ZERO) == 0
                    && !ledgerRepository.existsBranchOperationByTypeAndReceipt("DEPOSIT", "RCPT-DEMO-006")) {
                if (!AccountStatus.ACTIVE.name().equalsIgnoreCase(daveCurrent.status())) {
                    accountService.adminChangeStatus(admin, daveCurrent.id(), AccountStatus.ACTIVE,
                        "Demo seed deposit preparation");
                }
                branchDeposit(teller, daveCurrent.id(), "15000.00", "CASH", "RCPT-DEMO-006", "Current account seed");
            }
            ensureAccountStatus(admin, daveCurrent.id(), AccountStatus.FROZEN, "Demo frozen account for testing");

            if (freshSeed) {
                if (!ledgerRepository.existsBranchOperationByTypeAndReceipt("WITHDRAWAL", "RCPT-WDR-001")) {
                    branchWithdraw(teller, aliceSavings.id(), "5000.00", "CASH", "RCPT-WDR-001", "Counter withdrawal");
                }
                if (!ledgerRepository.existsBranchOperationByTypeAndReceipt("WITHDRAWAL", "RCPT-WDR-002")) {
                    branchWithdraw(teller, bobSavings.id(),   "3000.00", "CASH", "RCPT-WDR-002", "Counter withdrawal");
                }
                transfer(alice, aliceSavings.id(), bobSavings.accountNumber(),   "2000.00", "Rent split", ALICE_MPIN);
                transfer(dave,  daveSavings.id(),  carolSavings.accountNumber(), "5000.00", "Gift transfer", DAVE_MPIN);
                transfer(carol, carolSavings.id(), aliceSavings.accountNumber(), "1500.00", "Loan repayment", CAROL_MPIN);
            }

            log.info("[DEMO] Seed/repair complete. Running reconciliation...");
            var recon = reconciliationService.runReconciliation(admin);
            log.info("[DEMO] Reconciliation: status={}, accounts={}, transactions={}",
                recon.status(), recon.accountsChecked(), recon.transactionsChecked());

            if (!"OK".equals(recon.status())) {
                log.warn("[DEMO] Reconciliation MISMATCH after seeding: {}", recon.mismatches());
            }
        } catch (Exception e) {
            log.error("[DEMO] Seed failed: {}", e.getMessage(), e);
            exitCode = 1;
        }

        log.info("[DEMO] Demo data seeding finished (exitCode={}). Exiting...", exitCode);
        System.exit(exitCode);
    }

    private long ensureTeller() {
        String hash = passwordEncoder.encode("DemoTeller@2024");
        var existing = userRepository.findByEmail(TELLER_EMAIL);
        if (existing.isPresent()) {
            long userId = existing.get().id();
            jdbcTemplate.update(
                "UPDATE users SET password_hash = ?, status = 'ACTIVE', failed_login_count = 0, locked_until = NULL, updated_at = now() WHERE id = ?",
                hash, userId
            );
            userRepository.addRoleToUser(userId, "TELLER");
            log.info("[DEMO] Verified/repaired teller user: {} (userId={})", TELLER_EMAIL, userId);
            return userId;
        }
        Long userId = userRepository.createUser(TELLER_EMAIL, hash, "ACTIVE");
        userRepository.addRoleToUser(userId, "TELLER");
        log.info("[DEMO] Created teller user: {} (userId={})", TELLER_EMAIL, userId);
        return userId;
    }

    private CustomerRecord ensureApprovedCustomer(
            String email,
            String password,
            String fullName,
            String phone,
            LocalDate dob,
            String address,
            String occupation,
            String incomeBand,
            String mpin) {
        CustomerRecord customer = ensureUserAndCustomer(
            email, password, fullName, phone, dob, address, occupation, incomeBand,
            "KYC_APPROVED", true
        );
        ensureMpin(customer.userId(), mpin);
        log.info("[DEMO] Verified/repaired KYC_APPROVED customer: {} (userId={}, customerId={})",
            email, customer.userId(), customer.id());
        return customer;
    }

    private void ensurePendingKycCustomer(
            String email,
            String password,
            String fullName,
            String phone,
            LocalDate dob,
            String address,
            String occupation,
            String incomeBand,
            String docType,
            String docNumber) {
        CustomerRecord customer = ensureUserAndCustomer(
            email, password, fullName, phone, dob, address, occupation, incomeBand,
            "KYC_PENDING", false
        );
        Optional<KycSubmissionRecord> latest = kycRepository.findLatestByCustomerId(customer.id());
        if (latest.isEmpty() || !"PENDING".equalsIgnoreCase(latest.get().status())) {
            insertKycSubmission(customer, docType, docNumber);
        }
        log.info("[DEMO] Verified/repaired KYC_PENDING customer: {} (userId={}, customerId={})",
            email, customer.userId(), customer.id());
    }

    private void ensureRejectedKycCustomer(
            CurrentUser admin,
            String email,
            String password,
            String fullName,
            String phone,
            LocalDate dob,
            String address,
            String occupation,
            String incomeBand,
            String docType,
            String docNumber,
            String rejectionReason) {
        CustomerRecord customer = ensureUserAndCustomer(
            email, password, fullName, phone, dob, address, occupation, incomeBand,
            "KYC_REJECTED", false
        );
        Optional<KycSubmissionRecord> latest = kycRepository.findLatestByCustomerId(customer.id());
        if (latest.isEmpty()) {
            Long subId = insertKycSubmission(customer, docType, docNumber);
            kycRepository.updateDecision(subId, "REJECTED", rejectionReason, admin.userId());
        } else if (!"REJECTED".equalsIgnoreCase(latest.get().status())) {
            kycRepository.updateDecision(latest.get().id(), "REJECTED", rejectionReason, admin.userId());
        }
        log.info("[DEMO] Verified/repaired KYC_REJECTED customer: {} (userId={}, customerId={})",
            email, customer.userId(), customer.id());
    }

    private CustomerRecord ensureUserAndCustomer(
            String email,
            String password,
            String fullName,
            String phone,
            LocalDate dob,
            String address,
            String occupation,
            String incomeBand,
            String targetStatus,
            boolean onboardingAcknowledged) {
        String normalizedEmail = email.trim().toLowerCase();
        String passwordHash = passwordEncoder.encode(password);

        var existingUser = userRepository.findByEmail(normalizedEmail);
        long userId;
        if (existingUser.isPresent()) {
            userId = existingUser.get().id();
            jdbcTemplate.update(
                "UPDATE users SET password_hash = ?, status = 'ACTIVE', failed_login_count = 0, locked_until = NULL, updated_at = now() WHERE id = ?",
                passwordHash, userId
            );
        } else {
            userId = userRepository.createUser(normalizedEmail, passwordHash, "ACTIVE");
        }
        userRepository.addRoleToUser(userId, "CUSTOMER");

        var existingCustomer = customerRepository.findByUserId(userId);
        if (existingCustomer.isPresent()) {
            CustomerRecord current = existingCustomer.get();
            String targetPhone = customerRepository.existsByPhoneExcludingCustomer(phone, current.id())
                ? current.phone()
                : phone;
            if (onboardingAcknowledged) {
                jdbcTemplate.update(
                    "UPDATE customers SET full_name = ?, phone = ?, date_of_birth = ?, address = ?, " +
                    "occupation = ?, income_band = ?, status = ?, onboarding_acknowledged = TRUE, " +
                    "onboarding_ack_at = COALESCE(onboarding_ack_at, now()), updated_at = now() WHERE id = ?",
                    fullName, targetPhone, dob, address, occupation, incomeBand, targetStatus, current.id()
                );
            } else {
                jdbcTemplate.update(
                    "UPDATE customers SET full_name = ?, phone = ?, date_of_birth = ?, address = ?, " +
                    "occupation = ?, income_band = ?, status = ?, onboarding_acknowledged = FALSE, " +
                    "onboarding_ack_at = NULL, updated_at = now() WHERE id = ?",
                    fullName, targetPhone, dob, address, occupation, incomeBand, targetStatus, current.id()
                );
            }
        } else {
            if (onboardingAcknowledged) {
                jdbcTemplate.update(
                    "INSERT INTO customers (user_id, full_name, phone, date_of_birth, address, occupation, income_band, status, onboarding_acknowledged, onboarding_ack_at) " +
                    "VALUES (?, ?, ?, ?, ?, ?, ?, ?, TRUE, now())",
                    userId, fullName, phone, dob, address, occupation, incomeBand, targetStatus
                );
            } else {
                jdbcTemplate.update(
                    "INSERT INTO customers (user_id, full_name, phone, date_of_birth, address, occupation, income_band, status, onboarding_acknowledged, onboarding_ack_at) " +
                    "VALUES (?, ?, ?, ?, ?, ?, ?, ?, FALSE, NULL)",
                    userId, fullName, phone, dob, address, occupation, incomeBand, targetStatus
                );
            }
        }

        return customerRepository.findByUserId(userId).orElseThrow();
    }

    private void ensureMpin(Long userId, String rawMpin) {
        String mpin = mpinService.validateMpinFormatAndStrength(rawMpin);
        Optional<MpinRecord> existing = mpinRepository.findByUserId(userId);
        if (existing.isEmpty()) {
            mpinRepository.insert(userId, passwordEncoder.encode(mpin));
            return;
        }
        MpinRecord current = existing.get();
        if (!passwordEncoder.matches(mpin, current.mpinHash())
                || current.failedAttempts() > 0
                || current.lockedUntil() != null) {
            mpinRepository.updateHashAndReset(userId, passwordEncoder.encode(mpin));
        }
    }

    private AccountRecord ensureAccount(CurrentUser admin, CurrentUser owner, String type, AccountStatus desiredStatus) {
        Optional<AccountRecord> existing = accountRepository.findByCustomerId(owner.customerId()).stream()
            .filter(acc -> !AccountStatus.CLOSED.name().equalsIgnoreCase(acc.status()))
            .filter(acc -> type.equalsIgnoreCase(acc.type()))
            .findFirst();

        AccountRecord account;
        if (existing.isPresent()) {
            account = existing.get();
        } else {
            AccountResponse created = accountService.openAccount(owner, new CreateAccountRequest(type));
            account = accountRepository.findById(created.id()).orElseThrow();
        }

        if (desiredStatus != null && !desiredStatus.name().equalsIgnoreCase(account.status())) {
            accountService.adminChangeStatus(admin, account.id(), desiredStatus, "Demo account status alignment");
            account = accountRepository.findById(account.id()).orElseThrow();
        }
        return account;
    }

    private void ensureAccountStatus(CurrentUser admin, Long accountId, AccountStatus targetStatus, String reason) {
        AccountRecord account = accountRepository.findById(accountId).orElseThrow();
        if (!targetStatus.name().equalsIgnoreCase(account.status())) {
            accountService.adminChangeStatus(admin, accountId, targetStatus, reason);
        }
    }

    private boolean seedDepositIfZero(
            CurrentUser teller,
            AccountRecord account,
            String amount,
            String method,
            String receiptRef,
            String remarks) {
        if (account.balance().compareTo(BigDecimal.ZERO) == 0
                && !ledgerRepository.existsBranchOperationByTypeAndReceipt("DEPOSIT", receiptRef)) {
            branchDeposit(teller, account.id(), amount, method, receiptRef, remarks);
            return true;
        }
        return false;
    }

    private Long insertKycSubmission(CustomerRecord customer, String docType, String docNumber) {
        String normalizedType = docType.trim().toUpperCase();
        String normalizedNum = docNumber.trim().toUpperCase();
        String masked = maskDocumentNumber(normalizedNum);
        String hash = sha256Hex(normalizedType + ":" + normalizedNum);
        boolean isPan = "PAN".equals(normalizedType);
        return kycRepository.insert(
            customer.id(),
            normalizedType,
            masked,
            hash,
            null,
            null,
            null,
            null,
            isPan,
            false,
            isPan ? masked : null,
            isPan ? hash : null,
            isPan ? null : normalizedType,
            isPan ? null : masked,
            isPan ? null : hash,
            null,
            "Indian",
            customer.address(),
            null,
            null,
            null,
            customer.occupation(),
            customer.incomeBand()
        );
    }

    private String maskDocumentNumber(String docNumber) {
        if (docNumber.length() <= 4) {
            return "****";
        }
        return "*".repeat(docNumber.length() - 4) + docNumber.substring(docNumber.length() - 4);
    }

    private String sha256Hex(String input) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(md.digest(input.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 unavailable", e);
        }
    }

    private CurrentUser currentUser(long userId) {
        var user = userRepository.findById(userId).orElseThrow();
        return new CurrentUser(userId, user.customerId(), user.email(), user.roles());
    }

    private CurrentUser adminUser() {
        var admin = userRepository.findByEmail(adminEmail)
            .orElseThrow(() -> new IllegalStateException("[DEMO] Admin user not found: " + adminEmail));
        return new CurrentUser(admin.id(), admin.customerId(), admin.email(), admin.roles());
    }

    private void branchDeposit(CurrentUser teller, Long accountId, String amount, String method, String receiptRef, String remarks) {
        ledgerService.executeBranchDeposit(teller, accountId, UUID.randomUUID().toString(),
            new BranchOperationRequest(new BigDecimal(amount), method, receiptRef, remarks));
    }

    private void branchWithdraw(CurrentUser teller, Long accountId, String amount, String method, String receiptRef, String remarks) {
        ledgerService.executeBranchWithdrawal(teller, accountId, UUID.randomUUID().toString(),
            new BranchOperationRequest(new BigDecimal(amount), method, receiptRef, remarks));
    }

    private void transfer(CurrentUser user, Long fromId, String toAccountNumber, String amount, String desc, String mpin) {
        VerifyRecipientResponse verified = verificationService.verifyRecipient(user, toAccountNumber, "127.0.0.1");
        ledgerService.executeTransfer(user, UUID.randomUUID().toString(),
            new TransferRequest(fromId, toAccountNumber, new BigDecimal(amount), desc, verified.verificationToken(), mpin));
    }
}
