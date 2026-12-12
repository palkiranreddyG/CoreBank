package com.corebank.identity;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.annotation.Order;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

/**
 * On startup, initializes the default administrator account if none exists.
 * Password is never logged.
 */
@Component
@Order(1)
public class AdminBootstrapRunner implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(AdminBootstrapRunner.class);

    private final UserRepository userRepository;
    private final PasswordPolicyValidator passwordPolicyValidator;
    private final PasswordEncoder passwordEncoder;
    private final String adminEmail;
    private final String adminPassword;

    public AdminBootstrapRunner(
            UserRepository userRepository,
            PasswordPolicyValidator passwordPolicyValidator,
            PasswordEncoder passwordEncoder,
            @Value("${admin.email:${ADMIN_EMAIL:}}") String adminEmail,
            @Value("${admin.password:${ADMIN_PASSWORD:}}") String adminPassword) {
        this.userRepository = userRepository;
        this.passwordPolicyValidator = passwordPolicyValidator;
        this.passwordEncoder = passwordEncoder;
        this.adminEmail = adminEmail != null ? adminEmail.trim() : "";
        this.adminPassword = adminPassword != null ? adminPassword : "";
    }

    @Override
    public void run(ApplicationArguments args) {
        if (userRepository.countAdmins() > 0) {
            return;
        }

        if (adminEmail.isBlank() || adminPassword.isBlank()) {
            log.info("No ADMIN user exists and ADMIN_EMAIL / ADMIN_PASSWORD are not configured; skipping admin bootstrap.");
            return;
        }

        if (!passwordPolicyValidator.isValid(adminPassword)) {
            log.warn("ADMIN_PASSWORD does not satisfy password security policy; skipping admin bootstrap.");
            return;
        }

        String email = adminEmail.toLowerCase();
        if (userRepository.existsByEmail(email)) {
            log.info("User with email {} already exists; assigning ADMIN role.", email);
            userRepository.findByEmail(email).ifPresent(user -> userRepository.addRoleToUser(user.id(), "ADMIN"));
            return;
        }

        String hash = passwordEncoder.encode(adminPassword);
        Long userId = userRepository.createUser(email, hash, "ACTIVE");
        userRepository.addRoleToUser(userId, "ADMIN");
        log.info("Admin user successfully bootstrapped with email: {}", email);
    }
}
