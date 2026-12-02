package com.corebank.identity;

import com.corebank.audit.AuditService;
import com.corebank.common.error.BusinessException;
import com.corebank.common.error.ConflictException;
import com.corebank.common.error.FieldErrorItem;
import com.corebank.common.error.FieldValidationException;
import com.corebank.common.error.NotFoundException;
import com.corebank.common.error.RateLimitException;
import com.corebank.common.security.CurrentUser;
import com.corebank.common.security.JwtTokenProvider;
import com.corebank.customer.CustomerRepository;
import com.corebank.notification.NotificationService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.Period;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Service managing user registration, authentication, JWT tokens, and refresh token rotation.
 */
@Service
public class AuthService {

    private static final String DUMMY_HASH = "$2a$12$e8Y7z7rG8t3q4R3W8e9z0u1x2y3z4a5b6c7d8e9f0g1h2i3j4k5l6";
    private static final String REFRESH_COOKIE_NAME = "refreshToken";
    private static final int OTP_EXPIRY_MINUTES = 10;
    private static final int OTP_MAX_ATTEMPTS = 5;
    private static final int OTP_MAX_RESENDS_PER_HOUR = 3;

    private final UserRepository userRepository;
    private final CustomerRepository customerRepository;
    private final EmailOtpRepository otpRepository;
    private final EmailOtpAttemptService otpAttemptService;
    private final MailSender mailSender;
    private final JwtTokenProvider jwtTokenProvider;
    private final PasswordPolicyValidator passwordPolicyValidator;
    private final AuditService auditService;
    private final NotificationService notificationService;
    private final PasswordEncoder passwordEncoder;
    private final SecureRandom secureRandom;
    private final boolean cookieSecure;
    private final boolean exposeDevOtp;
    private final List<String> allowedOrigins;

    public AuthService(
            UserRepository userRepository,
            CustomerRepository customerRepository,
            EmailOtpRepository otpRepository,
            EmailOtpAttemptService otpAttemptService,
            MailSender mailSender,
            JwtTokenProvider jwtTokenProvider,
            PasswordPolicyValidator passwordPolicyValidator,
            AuditService auditService,
            NotificationService notificationService,
            PasswordEncoder passwordEncoder,
            Environment env,
            @Value("${cors.allowed-origins:http://localhost:4200}") String allowedOriginsStr) {
        this.userRepository = userRepository;
        this.customerRepository = customerRepository;
        this.otpRepository = otpRepository;
        this.otpAttemptService = otpAttemptService;
        this.mailSender = mailSender;
        this.jwtTokenProvider = jwtTokenProvider;
        this.passwordPolicyValidator = passwordPolicyValidator;
        this.auditService = auditService;
        this.notificationService = notificationService;
        this.passwordEncoder = passwordEncoder;
        this.secureRandom = new SecureRandom();

        boolean isDevOrTest = env.acceptsProfiles(Profiles.of("dev", "test"));
        this.cookieSecure = !isDevOrTest;
        this.exposeDevOtp = env.acceptsProfiles(Profiles.of("dev", "demo"));

        this.allowedOrigins = Arrays.stream(allowedOriginsStr.split(","))
            .map(String::trim)
            .filter(s -> !s.isEmpty())
            .toList();
    }

    public PasswordEncoder getPasswordEncoder() {
        return passwordEncoder;
    }

    @Transactional
    public RegisterResponse register(RegisterRequest request) {
        List<FieldErrorItem> fieldErrors = new ArrayList<>();

        if (!passwordPolicyValidator.isValid(request.password())) {
            fieldErrors.add(new FieldErrorItem(
                "password",
                "Password must be at least 10 characters and include uppercase, lowercase, and numeric digits."
            ));
        }

        LocalDate dob = request.dateOfBirth();
        if (dob != null) {
            LocalDate today = LocalDate.now();
            if (dob.isAfter(today) || Period.between(dob, today).getYears() < 18) {
                fieldErrors.add(new FieldErrorItem("dateOfBirth", "Customer must be at least 18 years of age."));
            }
        } else {
            fieldErrors.add(new FieldErrorItem("dateOfBirth", "Date of birth is required."));
        }

        if (!fieldErrors.isEmpty()) {
            throw new FieldValidationException(fieldErrors);
        }

        String email = request.email().trim().toLowerCase();
        String phone = request.phone().trim();

        if (userRepository.existsByEmail(email)) {
            throw new ConflictException("RESOURCE_ALREADY_EXISTS", "A customer with this email or phone already exists.");
        }
        if (userRepository.existsByPhone(phone)) {
            throw new ConflictException("RESOURCE_ALREADY_EXISTS", "A customer with this email or phone already exists.");
        }

        String hash = passwordEncoder.encode(request.password());
        Long userId = userRepository.createUser(email, hash, "PENDING_EMAIL");
        userRepository.addRoleToUser(userId, "CUSTOMER");

        Long customerId = userRepository.createCustomer(
            userId,
            request.fullName().trim(),
            phone,
            dob,
            request.address() != null ? request.address().trim() : null,
            "PENDING_EMAIL"
        );

        String otpCode = generateSixDigitOtp();
        otpRepository.insert(userId, passwordEncoder.encode(otpCode), OffsetDateTime.now().plusMinutes(OTP_EXPIRY_MINUTES), false);
        mailSender.sendVerificationOtp(email, otpCode);

        auditService.record(
            userId,
            "REGISTER",
            "CUSTOMER",
            customerId.toString(),
            Map.of("email", email, "fullName", request.fullName().trim())
        );

        return new RegisterResponse(
            userId,
            customerId,
            email,
            request.fullName().trim(),
            phone,
            dob,
            request.address(),
            "PENDING_EMAIL",
            exposeDevOtp ? otpCode : null
        );
    }

    @Transactional
    public void verifyEmail(VerifyEmailRequest request) {
        String email = request.email().trim().toLowerCase();
        String otp = request.otp() != null ? request.otp().trim() : "";

        UserRecord user = userRepository.findByEmail(email)
            .orElseThrow(() -> new BusinessException("INVALID_OTP", "Invalid or expired verification code."));

        if (!"PENDING_EMAIL".equalsIgnoreCase(user.status())) {
            throw new BusinessException("EMAIL_ALREADY_VERIFIED", "Email address is already verified.");
        }

        EmailOtpRecord record = otpRepository.findLatestUnconsumedByUserId(user.id())
            .orElseThrow(() -> new BusinessException("INVALID_OTP", "Invalid or expired verification code."));

        if (record.expiresAt().isBefore(OffsetDateTime.now())) {
            throw new BusinessException("OTP_EXPIRED", "Verification code has expired. Please request a new code.");
        }

        if (record.attemptCount() >= OTP_MAX_ATTEMPTS) {
            throw new BusinessException("OTP_MAX_ATTEMPTS", "Maximum verification attempts exceeded. Please request a new code.");
        }

        if (!otp.matches("^[0-9]{6}$") || !passwordEncoder.matches(otp, record.otpHash())) {
            otpAttemptService.recordFailedAttempt(record.id());
            auditService.recordIndependent(user.id(), "OTP_VERIFY_FAILED", "USER", user.id().toString(), Map.of());
            throw new BusinessException("INVALID_OTP", "Invalid or expired verification code.");
        }

        otpRepository.markConsumed(record.id());
        userRepository.updateUserStatus(user.id(), "ACTIVE");
        customerRepository.updateStatusByUserId(user.id(), "EMAIL_VERIFIED");
        auditService.record(user.id(), "EMAIL_VERIFIED", "USER", user.id().toString(), Map.of("email", email));
    }

    @Transactional
    public ResendOtpResponse resendOtp(ResendOtpRequest request) {
        String email = request.email().trim().toLowerCase();
        var optUser = userRepository.findByEmail(email);

        if (optUser.isPresent()) {
            UserRecord user = optUser.get();
            if ("PENDING_EMAIL".equalsIgnoreCase(user.status())) {
                int recentResends = otpRepository.countResendsInLastHour(user.id());
                if (recentResends >= OTP_MAX_RESENDS_PER_HOUR) {
                    throw new RateLimitException("OTP_RESEND_LIMIT_EXCEEDED", "Too many OTP resend requests. Please try again later.");
                }
                otpRepository.invalidatePendingOtps(user.id());
                String otpCode = generateSixDigitOtp();
                otpRepository.insert(user.id(), passwordEncoder.encode(otpCode), OffsetDateTime.now().plusMinutes(OTP_EXPIRY_MINUTES), true);
                mailSender.sendVerificationOtp(user.email(), otpCode);
                auditService.record(user.id(), "OTP_RESENT", "USER", user.id().toString(), Map.of());
                return new ResendOtpResponse(
                    "ok",
                    "If the account is pending verification, a verification code has been sent.",
                    exposeDevOtp ? otpCode : null
                );
            }
        }

        return new ResendOtpResponse(
            "ok",
            "If the account is pending verification, a verification code has been sent.",
            null
        );
    }

    @Transactional
    public void changePassword(CurrentUser currentUser, ChangePasswordRequest request) {
        if (currentUser == null) {
            throw new NotFoundException("USER_NOT_FOUND", "Authenticated user not found.");
        }

        UserRecord user = userRepository.findById(currentUser.userId())
            .orElseThrow(() -> new NotFoundException("USER_NOT_FOUND", "User not found."));

        if (!passwordEncoder.matches(request.currentPassword(), user.passwordHash())) {
            auditService.recordIndependent(
                currentUser.userId(),
                "PASSWORD_CHANGE_FAILED",
                "USER",
                currentUser.userId().toString(),
                Map.of("reason", "INVALID_CURRENT_PASSWORD")
            );
            throw new BusinessException("INVALID_CURRENT_PASSWORD", "Current password is incorrect.");
        }

        if (!passwordPolicyValidator.isValid(request.newPassword())) {
            throw new FieldValidationException(List.of(
                new FieldErrorItem("newPassword", "Password must be at least 10 characters and include uppercase, lowercase, and numeric digits.")
            ));
        }

        String newHash = passwordEncoder.encode(request.newPassword());
        userRepository.updatePasswordHash(user.id(), newHash);
        userRepository.revokeAllRefreshTokensForUser(user.id());

        auditService.record(user.id(), "PASSWORD_CHANGED", "USER", user.id().toString(), Map.of());
        notificationService.notifyInTransaction(
            user.id(),
            "PASSWORD_CHANGED",
            "Password Changed",
            "Your account password was changed and active sessions were signed out."
        );
    }

    private String generateSixDigitOtp() {
        return String.format("%06d", secureRandom.nextInt(1_000_000));
    }

    @Transactional(noRollbackFor = BadCredentialsException.class)
    public AuthResponse login(LoginRequest request, HttpServletResponse response) {
        String email = request.email().trim().toLowerCase();
        var optUser = userRepository.findByEmail(email);

        if (optUser.isEmpty()) {
            passwordEncoder.matches(request.password(), DUMMY_HASH);
            auditService.record(null, "LOGIN_FAILURE", "USER", null, Map.of("email", email, "reason", "UNKNOWN_USER"));
            throw new BadCredentialsException("Invalid email or password");
        }

        UserRecord user = optUser.get();

        if ("DISABLED".equalsIgnoreCase(user.status()) || "PENDING_EMAIL".equalsIgnoreCase(user.status())) {
            auditService.record(user.id(), "LOGIN_FAILURE", "USER", user.id().toString(), Map.of("reason", user.status().toUpperCase()));
            throw new BadCredentialsException("Invalid email or password");
        }

        if (user.lockedUntil() != null && user.lockedUntil().isAfter(OffsetDateTime.now())) {
            auditService.record(user.id(), "LOGIN_FAILURE", "USER", user.id().toString(), Map.of("reason", "LOCKED"));
            throw new BadCredentialsException("Invalid email or password");
        }

        if (!passwordEncoder.matches(request.password(), user.passwordHash())) {
            int newCount = user.failedLoginCount() + 1;
            OffsetDateTime lockedUntil = newCount >= 5 ? OffsetDateTime.now().plusMinutes(15) : null;
            userRepository.updateFailedLogin(user.id(), newCount, lockedUntil);
            auditService.record(user.id(), "LOGIN_FAILURE", "USER", user.id().toString(), Map.of("failedAttempts", newCount));
            throw new BadCredentialsException("Invalid email or password");
        }

        userRepository.resetFailedLogin(user.id());
        auditService.record(user.id(), "LOGIN_SUCCESS", "USER", user.id().toString(), Map.of("email", user.email()));

        String accessToken = jwtTokenProvider.generateAccessToken(user.id(), user.email(), user.roles());
        issueRefreshTokenCookie(user.id(), null, response);

        return new AuthResponse(
            accessToken,
            jwtTokenProvider.getAccessTokenExpirationSeconds(),
            new UserSummary(user.id(), user.email(), user.roles())
        );
    }

    @Transactional(noRollbackFor = BadCredentialsException.class)
    public AuthResponse refresh(String rawToken, HttpServletRequest request, HttpServletResponse response) {
        validateOrigin(request);

        if (rawToken == null || rawToken.isBlank()) {
            throw new BadCredentialsException("Refresh token is missing");
        }

        String hash = sha256Hex(rawToken);
        var optRecord = userRepository.findRefreshTokenByHash(hash);

        if (optRecord.isEmpty()) {
            clearRefreshTokenCookie(response);
            throw new BadCredentialsException("Invalid refresh token");
        }

        RefreshTokenRecord record = optRecord.get();

        if (record.revokedAt() != null) {
            userRepository.revokeFamily(record.familyId());
            auditService.record(
                record.userId(),
                "TOKEN_REUSE_DETECTED",
                "REFRESH_TOKEN",
                record.id().toString(),
                Map.of("familyId", record.familyId().toString())
            );
            clearRefreshTokenCookie(response);
            throw new BadCredentialsException("Revoked refresh token reused; security family revoked");
        }

        if (record.expiresAt().isBefore(OffsetDateTime.now())) {
            clearRefreshTokenCookie(response);
            throw new BadCredentialsException("Refresh token has expired");
        }

        UserRecord user = userRepository.findById(record.userId())
            .orElseThrow(() -> new BadCredentialsException("User associated with refresh token not found"));

        if (!"ACTIVE".equalsIgnoreCase(user.status()) || (user.lockedUntil() != null && user.lockedUntil().isAfter(OffsetDateTime.now()))) {
            clearRefreshTokenCookie(response);
            throw new BadCredentialsException("Account is locked or inactive");
        }

        Long newId = issueRefreshTokenCookie(user.id(), record.familyId(), response);
        userRepository.rotateRefreshToken(record.id(), newId);

        String newAccessToken = jwtTokenProvider.generateAccessToken(user.id(), user.email(), user.roles());

        return new AuthResponse(
            newAccessToken,
            jwtTokenProvider.getAccessTokenExpirationSeconds(),
            new UserSummary(user.id(), user.email(), user.roles())
        );
    }

    @Transactional
    public void logout(String rawToken, HttpServletRequest request, HttpServletResponse response) {
        validateOrigin(request);

        if (rawToken != null && !rawToken.isBlank()) {
            String hash = sha256Hex(rawToken);
            userRepository.findRefreshTokenByHash(hash).ifPresent(record -> {
                userRepository.revokeFamily(record.familyId());
                auditService.record(
                    record.userId(),
                    "LOGOUT",
                    "REFRESH_TOKEN",
                    record.id().toString(),
                    Map.of("familyId", record.familyId().toString())
                );
            });
        }

        clearRefreshTokenCookie(response);
    }

    private void validateOrigin(HttpServletRequest request) {
        String origin = request.getHeader("Origin");
        if (origin != null && !origin.isBlank() && !allowedOrigins.contains(origin)) {
            throw new AccessDeniedException("CORS Origin not allowed: " + origin);
        }
    }

    private Long issueRefreshTokenCookie(Long userId, UUID familyId, HttpServletResponse response) {
        byte[] randomBytes = new byte[32];
        secureRandom.nextBytes(randomBytes);
        String rawToken = HexFormat.of().formatHex(randomBytes);
        String tokenHash = sha256Hex(rawToken);

        UUID resolvedFamilyId = familyId != null ? familyId : UUID.randomUUID();
        OffsetDateTime expiresAt = OffsetDateTime.now().plusDays(7);

        Long tokenId = userRepository.saveRefreshToken(userId, resolvedFamilyId, tokenHash, expiresAt);

        ResponseCookie cookie = ResponseCookie.from(REFRESH_COOKIE_NAME, rawToken)
            .httpOnly(true)
            .secure(cookieSecure)
            .sameSite("Strict")
            .path("/api/v1/auth")
            .maxAge(Duration.ofDays(7))
            .build();

        response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());
        return tokenId;
    }

    private void clearRefreshTokenCookie(HttpServletResponse response) {
        ResponseCookie cookie = ResponseCookie.from(REFRESH_COOKIE_NAME, "")
            .httpOnly(true)
            .secure(cookieSecure)
            .sameSite("Strict")
            .path("/api/v1/auth")
            .maxAge(0)
            .build();
        response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());
    }

    private String sha256Hex(String input) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] digest = md.digest(input.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 algorithm not available", e);
        }
    }
}
