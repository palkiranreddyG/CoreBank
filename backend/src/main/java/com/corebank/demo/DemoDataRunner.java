package com.corebank.demo;

import com.corebank.account.AccountRepository;
import com.corebank.account.AccountResponse;
import com.corebank.account.AccountService;
import com.corebank.account.AccountStatus;
import com.corebank.account.CreateAccountRequest;
import com.corebank.admin.AdminReconciliationService;
import com.corebank.common.security.CurrentUser;
import com.corebank.customer.CustomerService;
import com.corebank.customer.ProfileCompletionRequest;
import com.corebank.identity.AuthService;
import com.corebank.identity.MpinService;
import com.corebank.identity.RegisterRequest;
import com.corebank.identity.UserRepository;
import com.corebank.kyc.KycService;
import com.corebank.kyc.KycSubmissionItem;
import com.corebank.ledger.BranchOperationRequest;
import com.corebank.ledger.LedgerService;
import com.corebank.ledger.RecipientVerificationService;
import com.corebank.ledger.TransferRequest;
import com.corebank.ledger.VerifyRecipientResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.CommandLineRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

/**
 * Demo seed data runner — enabled ONLY with the "demo" Spring profile.
 * Never activates in prod or test. All credentials and MPINs are demo-only.
 */
@Component
@Profile("demo")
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

    private final AuthService authService;
    private final CustomerService customerService;
    private final KycService kycService;
    private final AccountService accountService;
    private final AccountRepository accountRepository;
    private final MpinService mpinService;
    private final RecipientVerificationService verificationService;
    private final LedgerService ledgerService;
    private final AdminReconciliationService reconciliationService;
    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final JdbcTemplate jdbcTemplate;

    @Value("${admin.email:admin@corebank.local}")
    private String adminEmail;

    public DemoDataRunner(
            AuthService authService,
            CustomerService customerService,
            KycService kycService,
            AccountService accountService,
            AccountRepository accountRepository,
            MpinService mpinService,
            RecipientVerificationService verificationService,
            LedgerService ledgerService,
            AdminReconciliationService reconciliationService,
            UserRepository userRepository,
            PasswordEncoder passwordEncoder,
            JdbcTemplate jdbcTemplate) {
        this.authService = authService;
        this.customerService = customerService;
        this.kycService = kycService;
        this.accountService = accountService;
        this.accountRepository = accountRepository;
        this.mpinService = mpinService;
        this.verificationService = verificationService;
        this.ledgerService = ledgerService;
        this.reconciliationService = reconciliationService;
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.jdbcTemplate = jdbcTemplate;
    }

    @Override
    public void run(String... args) {
        try {
            // Always ensure TELLER demo account exists and is active/unlocked even on already-seeded DBs
            long tellerId = ensureTeller();

            if (userRepository.existsByEmail(ALICE_EMAIL)) {
                log.info("[DEMO] Demo users already exist — teller verified, skipping customer re-seed.");
                System.exit(0);
                return;
            }

            log.info("[DEMO] Seeding v2 demo data...");
            CurrentUser teller = currentUser(tellerId);
            CurrentUser admin = adminUser();

            // 1. Register & onboard 4 APPROVED customers + 1 KYC_PENDING + 1 KYC_REJECTED
            long aliceId = onboardApprovedCustomer(admin, ALICE_EMAIL, "DemoAlice@2024", "Alice Sharma",
                "9810001001", LocalDate.of(1990, 3, 15), "12 MG Road, Bengaluru",
                "Software Engineer", "10L_25L", "PAN", "ABCDE1234F", ALICE_MPIN);
            long bobId   = onboardApprovedCustomer(admin, BOB_EMAIL,   "DemoBob@2024",   "Bob Mehta",
                "9820001002", LocalDate.of(1985, 7, 22), "45 Park Street, Kolkata",
                "Architect", "10L_25L", "PAN", "FGHIJ5678K", BOB_MPIN);
            long carolId = onboardApprovedCustomer(admin, CAROL_EMAIL, "DemoCarol@2024", "Carol Nair",
                "9830001003", LocalDate.of(1995, 11, 8), "7 Anna Salai, Chennai",
                "Product Designer", "5L_10L", "PASSPORT", "P9876543", CAROL_MPIN);
            long daveId  = onboardApprovedCustomer(admin, DAVE_EMAIL,  "DemoDave@2024",  "Dave Patel",
                "9840001004", LocalDate.of(1988, 5, 30), "22 CG Road, Ahmedabad",
                "Consultant", "25L_PLUS", "AADHAAR", "999900001111", DAVE_MPIN);

            // KYC_PENDING customer
            submitKycOnly(EVE_EMAIL, "DemoEve@2024", "Eve Verma",
                "9850001005", LocalDate.of(1994, 4, 10), "18 Park Lane, Pune",
                "Analyst", "5L_10L", "PAN", "EVEPK1122M");

            // KYC_REJECTED customer
            KycSubmissionItem frankSub = submitKycOnly(FRANK_EMAIL, "DemoFrank@2024", "Frank Rao",
                "9860001006", LocalDate.of(1991, 9, 5), "9 Jubilee Hills, Hyderabad",
                "Self Employed", "5L_10L", "DRIVING_LICENCE", "DL0199990001");
            kycService.reject(admin, frankSub.id(), "Synthetic document number mismatch in demo verification.");

            CurrentUser alice = currentUser(aliceId);
            CurrentUser bob   = currentUser(bobId);
            CurrentUser carol = currentUser(carolId);
            CurrentUser dave  = currentUser(daveId);

            // Auto-opened first SAVINGS accounts + extra CURRENT accounts for Alice and Dave
            var aliceSavings = accountRepository.findByCustomerId(alice.customerId()).get(0);
            AccountResponse aliceCurrent = accountService.openAccount(alice, new CreateAccountRequest("CURRENT"));
            var bobSavings   = accountRepository.findByCustomerId(bob.customerId()).get(0);
            var carolSavings = accountRepository.findByCustomerId(carol.customerId()).get(0);
            var daveSavings  = accountRepository.findByCustomerId(dave.customerId()).get(0);
            AccountResponse daveCurrent = accountService.openAccount(dave, new CreateAccountRequest("CURRENT"));

            // Branch deposits performed by TELLER
            branchDeposit(teller, aliceSavings.id(), "50000.00", "CASH",   "RCPT-DEMO-001", "Initial branch deposit");
            branchDeposit(teller, aliceCurrent.id(), "10000.00", "CHEQUE", "RCPT-DEMO-002", "Business seed capital");
            branchDeposit(teller, bobSavings.id(),   "30000.00", "CASH",   "RCPT-DEMO-003", "Opening deposit");
            branchDeposit(teller, carolSavings.id(), "20000.00", "DD",     "RCPT-DEMO-004", "Demand draft deposit");
            branchDeposit(teller, daveSavings.id(),  "80000.00", "CASH",   "RCPT-DEMO-005", "Opening deposit");
            branchDeposit(teller, daveCurrent.id(),  "15000.00", "CASH",   "RCPT-DEMO-006", "Current account seed");

            // Branch withdrawals performed by TELLER
            branchWithdraw(teller, aliceSavings.id(), "5000.00", "CASH", "RCPT-WDR-001", "Counter withdrawal");
            branchWithdraw(teller, bobSavings.id(),   "3000.00", "CASH", "RCPT-WDR-002", "Counter withdrawal");

            // Verified customer-to-customer transfers with MPIN
            transfer(alice, aliceSavings.id(), bobSavings.accountNumber(),   "2000.00", "Rent split", ALICE_MPIN);
            transfer(dave,  daveSavings.id(),  carolSavings.accountNumber(), "5000.00", "Gift transfer", DAVE_MPIN);
            transfer(carol, carolSavings.id(), aliceSavings.accountNumber(), "1500.00", "Loan repayment", CAROL_MPIN);

            // Freeze Dave's current account
            accountService.adminChangeStatus(admin, daveCurrent.id(), AccountStatus.FROZEN,
                "Demo frozen account for testing");

            log.info("[DEMO] Seed complete. Running reconciliation...");
            var recon = reconciliationService.runReconciliation(admin);
            log.info("[DEMO] Reconciliation: status={}, accounts={}, transactions={}",
                recon.status(), recon.accountsChecked(), recon.transactionsChecked());

            if (!"OK".equals(recon.status())) {
                log.warn("[DEMO] Reconciliation MISMATCH after seeding: {}", recon.mismatches());
            }
        } catch (Exception e) {
            log.error("[DEMO] Seed failed: {}", e.getMessage(), e);
        }

        log.info("[DEMO] Demo data seeding finished. Exiting...");
        System.exit(0);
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

    private long onboardApprovedCustomer(
            CurrentUser admin,
            String email,
            String password,
            String name,
            String phone,
            LocalDate dob,
            String address,
            String occupation,
            String incomeBand,
            String docType,
            String docNumber,
            String mpin) {
        KycSubmissionItem sub = submitKycOnly(email, password, name, phone, dob, address, occupation, incomeBand, docType, docNumber);
        kycService.approve(admin, sub.id());
        var user = userRepository.findByEmail(email).orElseThrow();
        jdbcTemplate.update(
            "UPDATE customers SET onboarding_ack_at = COALESCE(onboarding_ack_at, now()), onboarding_acknowledged = TRUE, updated_at = now() WHERE user_id = ?",
            user.id()
        );
        CurrentUser cu = currentUser(user.id());
        mpinService.setMpin(cu, mpin);
        return user.id();
    }

    private KycSubmissionItem submitKycOnly(
            String email,
            String password,
            String name,
            String phone,
            LocalDate dob,
            String address,
            String occupation,
            String incomeBand,
            String docType,
            String docNumber) {
        var reg = authService.register(new RegisterRequest(email, password, name, phone, dob, address));
        long userId = reg.userId();
        // Activate email directly in demo seed (simulated OTP already dispatched under demo profile)
        jdbcTemplate.update("UPDATE users SET status = 'ACTIVE', updated_at = now() WHERE id = ?", userId);
        jdbcTemplate.update("UPDATE customers SET status = 'EMAIL_VERIFIED', updated_at = now() WHERE user_id = ?", userId);
        CurrentUser cu = currentUser(userId);
        customerService.completeProfile(cu, new ProfileCompletionRequest(address, occupation, incomeBand));
        return kycService.submitKyc(cu, docType, docNumber, null);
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
