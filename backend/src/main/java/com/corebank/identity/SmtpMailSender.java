package com.corebank.identity;

import com.corebank.common.error.EmailDeliveryException;
import jakarta.annotation.PostConstruct;
import jakarta.mail.MessagingException;
import jakarta.mail.internet.MimeMessage;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.mail.MailException;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;

/**
 * Real SMTP email sender using environment-configured Gmail SMTP credentials.
 * Never logs OTP codes, SMTP usernames, or passwords.
 */
@Component
@Profile({"!test & !demo"})
public class SmtpMailSender implements MailSender {

    private static final Logger log = LoggerFactory.getLogger(SmtpMailSender.class);

    private final ObjectProvider<JavaMailSender> mailSenderProvider;
    private final String smtpHost;
    private final String smtpUsername;
    private final String smtpPassword;
    private final String fromAddress;
    private final boolean smtpAuth;

    public SmtpMailSender(
            ObjectProvider<JavaMailSender> mailSenderProvider,
            @Value("${spring.mail.host:smtp.gmail.com}") String smtpHost,
            @Value("${spring.mail.username:}") String smtpUsername,
            @Value("${spring.mail.password:}") String smtpPassword,
            @Value("${corebank.mail.from:}") String fromAddress,
            @Value("${spring.mail.properties.mail.smtp.auth:true}") boolean smtpAuth) {
        this.mailSenderProvider = mailSenderProvider;
        this.smtpHost = smtpHost;
        this.smtpUsername = smtpUsername;
        this.smtpPassword = smtpPassword;
        this.fromAddress = fromAddress;
        this.smtpAuth = smtpAuth;
    }

    @PostConstruct
    void logMailConfiguration() {
        boolean hasCreds = smtpUsername != null && !smtpUsername.isBlank()
            && smtpPassword != null && !smtpPassword.isBlank();
        boolean configured = !smtpAuth || hasCreds;
        String effectiveFrom = (fromAddress != null && !fromAddress.isBlank())
            ? fromAddress.trim()
            : (smtpUsername != null && !smtpUsername.isBlank() ? smtpUsername.trim() : "<unset>");
        log.info("mail: smtp configured={} host={} from={}", configured, smtpHost, effectiveFrom);
    }

    @Override
    public void sendVerificationOtp(String email, String otpCode) {
        String subject = "CoreBank — Verify Your Email Address";
        String body = """
            Hello,

            Thank you for registering with CoreBank.
            Your 6-digit email verification code is:

                %s

            This code expires in 10 minutes. Do not share this code with anyone.
            If you did not initiate this registration, you can safely ignore this message.

            Regards,
            CoreBank Security Team
            """.formatted(otpCode);

        sendTextEmail(email, subject, body);
    }

    @Override
    public void sendKycApprovedEmail(String email, String fullName, String maskedAccountNumber) {
        String name = (fullName == null || fullName.isBlank()) ? "Customer" : fullName.trim();
        String subject = "CoreBank — KYC Approved & Savings Account Opened";
        String body = """
            Hello %s,

            Congratulations! Your KYC verification has been approved by our compliance team.

            Your primary Savings account (%s) is now active and ready to use.
            Please sign in to your CoreBank portal to view your account details and configure your Transaction MPIN.

            Regards,
            CoreBank Onboarding Team
            """.formatted(name, maskedAccountNumber);

        sendTextEmail(email, subject, body);
    }

    @Override
    public void sendKycRejectedEmail(String email, String fullName, String reason) {
        String name = (fullName == null || fullName.isBlank()) ? "Customer" : fullName.trim();
        String cleanReason = (reason == null || reason.isBlank())
            ? "Submitted KYC details or document could not be verified."
            : reason.trim();
        String subject = "CoreBank — KYC Verification Action Required";
        String body = """
            Hello %s,

            Your recent KYC verification submission was not approved for the following reason:

                %s

            How to resubmit:
            1. Sign in to your CoreBank portal.
            2. Review the rejection reason shown on your onboarding screen and click "Resubmit KYC".
            3. Verify your PAN / Form 60 and Officially Valid Document (OVD) details, and upload a clear PNG, JPG, or PDF copy (max 1 MB).

            Regards,
            CoreBank Onboarding Team
            """.formatted(name, cleanReason);

        sendTextEmail(email, subject, body);
    }

    private void sendTextEmail(String to, String subject, String body) {
        JavaMailSender mailSender = mailSenderProvider.getIfAvailable();
        if (mailSender == null) {
            log.error("SMTP mail sender bean is unavailable; cannot deliver email.");
            throw new EmailDeliveryException("Email delivery service is currently unavailable. Please try again later.");
        }
        if (smtpAuth && (smtpUsername == null || smtpUsername.isBlank() || smtpPassword == null || smtpPassword.isBlank())) {
            log.error("SMTP authentication is enabled for host {} but SMTP credentials are not configured.", smtpHost);
            throw new EmailDeliveryException("Email delivery is not configured on this server. Please contact support.");
        }
        String sender = (fromAddress != null && !fromAddress.isBlank()) ? fromAddress.trim() : smtpUsername.trim();
        if (sender.isBlank()) {
            sender = "noreply@corebank.local";
        }

        try {
            MimeMessage message = mailSender.createMimeMessage();
            MimeMessageHelper helper = new MimeMessageHelper(message, false, StandardCharsets.UTF_8.name());
            helper.setFrom(sender);
            helper.setTo(to);
            helper.setSubject(subject);
            helper.setText(body, false);
            mailSender.send(message);
        } catch (MailException | MessagingException ex) {
            log.error("SMTP delivery failed via host {} ({}): {}", smtpHost, ex.getClass().getName(), ex.getMessage());
            throw new EmailDeliveryException("Unable to deliver email to the provided address. Please verify your email and try again.");
        }
    }
}
