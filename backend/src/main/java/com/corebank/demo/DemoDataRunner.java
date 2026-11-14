package com.corebank.demo;

import com.corebank.account.AccountResponse;
import com.corebank.account.AccountService;
import com.corebank.account.AccountStatus;
import com.corebank.account.CreateAccountRequest;
import com.corebank.admin.AdminReconciliationService;
import com.corebank.common.security.CurrentUser;
import com.corebank.identity.AuthService;
import com.corebank.identity.RegisterRequest;
import com.corebank.identity.UserRepository;
import com.corebank.ledger.DepositRequest;
import com.corebank.ledger.LedgerService;
import com.corebank.ledger.TransferRequest;
import com.corebank.ledger.WithdrawalRequest;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.CommandLineRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Set;
import java.util.UUID;

/**
 * Demo seed data runner — enabled ONLY with the "demo" Spring profile.
 * Never activates in prod or test.
 *
 * <p>DEMO CREDENTIALS (documented in README):
 * <ul>
 *   <li>alice@demo.corebank.local / DemoAlice@2024</li>
 *   <li>bob@demo.corebank.local   / DemoBob@2024</li>
 *   <li>carol@demo.corebank.local / DemoCarol@2024</li>
 *   <li>dave@demo.corebank.local  / DemoDave@2024</li>
 * </ul>
 */
@Component
@Profile("demo")
public class DemoDataRunner implements CommandLineRunner {

    private static final Logger log = LoggerFactory.getLogger(DemoDataRunner.class);

    private static final String ALICE_EMAIL = "alice@demo.corebank.local";
    private static final String BOB_EMAIL   = "bob@demo.corebank.local";
    private static final String CAROL_EMAIL = "carol@demo.corebank.local";
    private static final String DAVE_EMAIL  = "dave@demo.corebank.local";

    private final AuthService authService;
    private final AccountService accountService;
    private final LedgerService ledgerService;
    private final AdminReconciliationService reconciliationService;
    private final UserRepository userRepository;

    @Value("${admin.email:admin@corebank.local}")
    private String adminEmail;

    public DemoDataRunner(
            AuthService authService,
            AccountService accountService,
            LedgerService ledgerService,
            AdminReconciliationService reconciliationService,
            UserRepository userRepository) {
        this.authService = authService;
        this.accountService = accountService;
        this.ledgerService = ledgerService;
        this.reconciliationService = reconciliationService;
        this.userRepository = userRepository;
    }

    @Override
    public void run(String... args) {
        if (userRepository.existsByEmail(ALICE_EMAIL)) {
            log.info("[DEMO] Demo users already exist — skipping seed.");
            System.exit(0);
            return;
        }

        log.info("[DEMO] Seeding demo data...");

        try {
            // Register 4 demo customers
            long aliceId = registerUser(ALICE_EMAIL, "DemoAlice@2024", "Alice Sharma",
                "9810001001", LocalDate.of(1990, 3, 15), "12 MG Road, Bengaluru");
            long bobId   = registerUser(BOB_EMAIL,   "DemoBob@2024",   "Bob Mehta",
                "9820001002", LocalDate.of(1985, 7, 22), "45 Park Street, Kolkata");
            long carolId = registerUser(CAROL_EMAIL, "DemoCarol@2024", "Carol Nair",
                "9830001003", LocalDate.of(1995, 11, 8), "7 Anna Salai, Chennai");
            long daveId  = registerUser(DAVE_EMAIL,  "DemoDave@2024",  "Dave Patel",
                "9840001004", LocalDate.of(1988, 5, 30), "22 CG Road, Ahmedabad");

            // Build CurrentUser proxies from real user records
            CurrentUser alice = currentUser(aliceId);
            CurrentUser bob   = currentUser(bobId);
            CurrentUser carol = currentUser(carolId);
            CurrentUser dave  = currentUser(daveId);
            CurrentUser admin = adminUser();

            // Open accounts
            AccountResponse aliceSavings = accountService.openAccount(alice, new CreateAccountRequest("SAVINGS"));
            AccountResponse aliceCurrent = accountService.openAccount(alice, new CreateAccountRequest("CURRENT"));
            AccountResponse bobSavings   = accountService.openAccount(bob,   new CreateAccountRequest("SAVINGS"));
            AccountResponse carolSavings = accountService.openAccount(carol, new CreateAccountRequest("SAVINGS"));
            AccountResponse daveSavings  = accountService.openAccount(dave,  new CreateAccountRequest("SAVINGS"));
            AccountResponse daveCurrent  = accountService.openAccount(dave,  new CreateAccountRequest("CURRENT"));

            // Deposits
            deposit(alice, aliceSavings.id(), "50000.00", "Initial salary deposit");
            deposit(alice, aliceCurrent.id(), "10000.00", "Business seed capital");
            deposit(bob,   bobSavings.id(),   "30000.00", "Opening deposit");
            deposit(carol, carolSavings.id(), "20000.00", "Opening deposit");
            deposit(dave,  daveSavings.id(),  "80000.00", "Opening deposit");
            deposit(dave,  daveCurrent.id(),  "15000.00", "Current account seed");

            // Withdrawals
            withdraw(alice, aliceSavings.id(), "5000.00", "Monthly expenses");
            withdraw(bob,   bobSavings.id(),   "3000.00", "Grocery withdrawal");

            // Transfers
            transfer(alice, aliceSavings.id(), bobSavings.accountNumber(),   "2000.00", "Rent split");
            transfer(dave,  daveSavings.id(),  carolSavings.accountNumber(), "5000.00", "Gift transfer");
            transfer(carol, carolSavings.id(), aliceSavings.accountNumber(), "1500.00", "Loan repayment");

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

    private long registerUser(String email, String password, String name,
                              String phone, LocalDate dob, String address) {
        var req = new RegisterRequest(email, password, name, phone, dob, address);
        var resp = authService.register(req);
        log.info("[DEMO] Created user: {} (userId={})", email, resp.userId());
        return resp.userId();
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

    private void deposit(CurrentUser user, Long accountId, String amount, String desc) {
        ledgerService.executeDeposit(user, accountId, UUID.randomUUID().toString(),
            new DepositRequest(new BigDecimal(amount), desc));
    }

    private void withdraw(CurrentUser user, Long accountId, String amount, String desc) {
        ledgerService.executeWithdrawal(user, accountId, UUID.randomUUID().toString(),
            new WithdrawalRequest(new BigDecimal(amount), desc));
    }

    private void transfer(CurrentUser user, Long fromId, String toAccountNumber, String amount, String desc) {
        ledgerService.executeTransfer(user, UUID.randomUUID().toString(),
            new TransferRequest(fromId, toAccountNumber, new BigDecimal(amount), desc));
    }
}
