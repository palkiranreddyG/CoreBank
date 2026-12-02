package com.corebank;

import com.corebank.account.AccountRepository;
import com.corebank.account.AccountResponse;
import com.corebank.account.AccountService;
import com.corebank.account.CreateAccountRequest;
import com.corebank.common.security.CurrentUser;
import com.corebank.common.security.JwtTokenProvider;
import com.corebank.customer.CustomerService;
import com.corebank.customer.ProfileCompletionRequest;
import com.corebank.identity.AuthService;
import com.corebank.identity.MpinService;
import com.corebank.identity.RegisterRequest;
import com.corebank.identity.UserRecord;
import com.corebank.identity.UserRepository;
import com.corebank.identity.VerifyEmailRequest;
import com.corebank.kyc.KycService;
import com.corebank.kyc.KycSubmissionItem;
import com.corebank.ledger.BranchOperationRequest;
import com.corebank.ledger.BranchTransactionResponse;
import com.corebank.ledger.LedgerService;
import com.corebank.ledger.RecipientVerificationService;
import com.corebank.ledger.TransferRequest;
import com.corebank.ledger.TransferResponse;
import com.corebank.ledger.VerifyRecipientResponse;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

/**
 * Shared integration test helper for v2 workflows:
 * teller creation, KYC-approved customer onboarding, branch deposits/withdrawals, MPIN, and verified transfers.
 */
@Component
public class TestSupport {

    public static final String DEFAULT_MPIN = "482916";

    @Autowired private AuthService authService;
    @Autowired private CustomerService customerService;
    @Autowired private KycService kycService;
    @Autowired private AccountService accountService;
    @Autowired private AccountRepository accountRepository;
    @Autowired private MpinService mpinService;
    @Autowired private RecipientVerificationService verificationService;
    @Autowired private LedgerService ledgerService;
    @Autowired private UserRepository userRepository;
    @Autowired private JwtTokenProvider jwtTokenProvider;
    @Autowired private PasswordEncoder passwordEncoder;
    @Autowired private TestMailSender testMailSender;

    public record TestEmployee(Long userId, String email, String token, CurrentUser currentUser) {}

    public record TestCustomer(
        Long userId,
        Long customerId,
        String email,
        String phone,
        String fullName,
        String token,
        CurrentUser currentUser,
        Long primaryAccountId,
        String primaryAccountNumber,
        String mpin
    ) {}

    public String uniqueEmail(String prefix) {
        return prefix + "." + UUID.randomUUID().toString().replace("-", "").substring(0, 10) + "@example.com";
    }

    public String uniquePhone() {
        return "9" + String.format("%09d", Math.abs(UUID.randomUUID().getLeastSignificantBits()) % 1_000_000_000L);
    }

    public TestEmployee getAdmin() {
        UserRecord admin = userRepository.findByEmail("admin@corebank.local")
            .orElseThrow(() -> new IllegalStateException("Admin bootstrap user not found"));
        String token = jwtTokenProvider.generateAccessToken(admin.id(), admin.email(), admin.roles());
        return new TestEmployee(admin.id(), admin.email(), token,
            new CurrentUser(admin.id(), admin.customerId(), admin.email(), admin.roles()));
    }

    public TestEmployee createTeller() {
        String email = uniqueEmail("teller");
        String hash = passwordEncoder.encode("TellerPass123!");
        Long userId = userRepository.createUser(email, hash, "ACTIVE");
        userRepository.addRoleToUser(userId, "TELLER");
        UserRecord user = userRepository.findById(userId).orElseThrow();
        String token = jwtTokenProvider.generateAccessToken(user.id(), user.email(), user.roles());
        return new TestEmployee(user.id(), user.email(), token,
            new CurrentUser(user.id(), user.customerId(), user.email(), user.roles()));
    }

    public TestCustomer createVerifiedCustomerWithoutKyc(String prefix, String password) {
        String email = uniqueEmail(prefix);
        String phone = uniquePhone();
        String fullName = prefix + " User";
        var reg = authService.register(new RegisterRequest(
            email, password, fullName, phone, LocalDate.of(1992, 5, 15), "100 MG Road, Bengaluru"
        ));
        String otp = testMailSender.getLastOtp(email);
        authService.verifyEmail(new VerifyEmailRequest(email, otp));
        UserRecord user = userRepository.findById(reg.userId()).orElseThrow();
        String token = jwtTokenProvider.generateAccessToken(user.id(), user.email(), user.roles());
        CurrentUser cu = new CurrentUser(user.id(), user.customerId(), user.email(), user.roles());
        return new TestCustomer(user.id(), reg.customerId(), email, phone, fullName, token, cu, null, null, null);
    }

    public TestCustomer createApprovedCustomer(String prefix) {
        return createApprovedCustomer(prefix, "StrongPassword123!", DEFAULT_MPIN);
    }

    public TestCustomer createApprovedCustomer(String prefix, String password, String mpin) {
        TestCustomer verified = createVerifiedCustomerWithoutKyc(prefix, password);
        customerService.completeProfile(
            verified.currentUser(),
            new ProfileCompletionRequest("100 MG Road, Bengaluru", "Engineer", "10L_25L")
        );
        KycSubmissionItem sub = kycService.submitKyc(
            verified.currentUser(),
            "PAN",
            "ABCDE" + String.format("%04d", Math.abs(UUID.randomUUID().hashCode()) % 10000) + "F",
            null
        );
        TestEmployee admin = getAdmin();
        kycService.approve(admin.currentUser(), sub.id());
        mpinService.setMpin(verified.currentUser(), mpin);
        var accounts = accountRepository.findByCustomerId(verified.customerId());
        var primary = accounts.get(0);
        return new TestCustomer(
            verified.userId(),
            verified.customerId(),
            verified.email(),
            verified.phone(),
            verified.fullName(),
            verified.token(),
            verified.currentUser(),
            primary.id(),
            primary.accountNumber(),
            mpin
        );
    }

    public AccountResponse openAdditionalAccount(TestCustomer customer, String type) {
        return accountService.openAccount(customer.currentUser(), new CreateAccountRequest(type));
    }

    public BranchTransactionResponse branchDeposit(Long accountId, BigDecimal amount, String remarks) {
        TestEmployee teller = createTeller();
        return ledgerService.executeBranchDeposit(
            teller.currentUser(),
            accountId,
            UUID.randomUUID().toString(),
            new BranchOperationRequest(amount, "CASH", "RCPT-" + UUID.randomUUID().toString().substring(0, 12), remarks)
        ).response();
    }

    public BranchTransactionResponse branchDeposit(Long accountId, String amount) {
        return branchDeposit(accountId, new BigDecimal(amount), "Test branch deposit");
    }

    public BranchTransactionResponse branchWithdraw(Long accountId, String amount) {
        TestEmployee teller = createTeller();
        return ledgerService.executeBranchWithdrawal(
            teller.currentUser(),
            accountId,
            UUID.randomUUID().toString(),
            new BranchOperationRequest(new BigDecimal(amount), "CASH", "WDR-" + UUID.randomUUID().toString().substring(0, 12), "Test branch withdrawal")
        ).response();
    }

    public String verifyRecipientToken(TestCustomer caller, String toAccountNumber) {
        VerifyRecipientResponse res = verificationService.verifyRecipient(
            caller.currentUser(), toAccountNumber, "127.0.0.1"
        );
        return res.verificationToken();
    }

    public TransferResponse verifiedTransfer(TestCustomer sender, Long fromAccountId, String toAccountNumber, String amount, String description) {
        String token = verifyRecipientToken(sender, toAccountNumber);
        return ledgerService.executeTransfer(
            sender.currentUser(),
            UUID.randomUUID().toString(),
            new TransferRequest(fromAccountId, toAccountNumber, new BigDecimal(amount), description, token, sender.mpin())
        ).response();
    }
}
