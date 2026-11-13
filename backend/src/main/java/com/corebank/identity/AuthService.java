package com.corebank.identity;

import com.corebank.audit.AuditService;
import com.corebank.common.error.ConflictException;
import com.corebank.common.error.FieldErrorItem;
import com.corebank.common.error.FieldValidationException;
import com.corebank.common.security.JwtTokenProvider;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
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

    private final UserRepository userRepository;
    private final JwtTokenProvider jwtTokenProvider;
    private final PasswordPolicyValidator passwordPolicyValidator;
    private final AuditService auditService;
    private final PasswordEncoder passwordEncoder;
    private final SecureRandom secureRandom;
    private final boolean cookieSecure;
    private final List<String> allowedOrigins;

    public AuthService(
            UserRepository userRepository,
            JwtTokenProvider jwtTokenProvider,
            PasswordPolicyValidator passwordPolicyValidator,
            AuditService auditService,
            Environment env,
            @Value("${cors.allowed-origins:http://localhost:4200}") String allowedOriginsStr) {
        this.userRepository = userRepository;
        this.jwtTokenProvider = jwtTokenProvider;
        this.passwordPolicyValidator = passwordPolicyValidator;
        this.auditService = auditService;
        this.passwordEncoder = new BCryptPasswordEncoder(12);
        this.secureRandom = new SecureRandom();

        boolean isDevOrTest = env.acceptsProfiles(org.springframework.core.env.Profiles.of("dev", "test"));
        this.cookieSecure = !isDevOrTest;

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
        Long userId = userRepository.createUser(email, hash, "ACTIVE");
        userRepository.addRoleToUser(userId, "CUSTOMER");

        Long customerId = userRepository.createCustomer(
            userId,
            request.fullName().trim(),
            phone,
            dob,
            request.address() != null ? request.address().trim() : null
        );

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
            "ACTIVE"
        );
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

        if ("DISABLED".equalsIgnoreCase(user.status())) {
            auditService.record(user.id(), "LOGIN_FAILURE", "USER", user.id().toString(), Map.of("reason", "DISABLED"));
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
