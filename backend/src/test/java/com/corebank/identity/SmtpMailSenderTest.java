package com.corebank.identity;

import com.corebank.common.error.EmailDeliveryException;
import jakarta.mail.Session;
import jakarta.mail.internet.MimeMessage;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.mail.MailSendException;
import org.springframework.mail.javamail.JavaMailSender;

import java.util.Properties;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class SmtpMailSenderTest {

    @SuppressWarnings("unchecked")
    private ObjectProvider<JavaMailSender> providerOf(JavaMailSender sender) {
        ObjectProvider<JavaMailSender> provider = mock(ObjectProvider.class);
        when(provider.getIfAvailable()).thenReturn(sender);
        return provider;
    }

    @Test
    void throwsEmailDeliveryExceptionWithoutExposingCredentialsWhenUnconfigured() {
        JavaMailSender javaMailSender = mock(JavaMailSender.class);
        SmtpMailSender smtp = new SmtpMailSender(
            providerOf(javaMailSender),
            "smtp.gmail.com",
            "",
            "",
            "",
            true
        );

        assertThatThrownBy(() -> smtp.sendVerificationOtp("user@gmail.com", "123456"))
            .isInstanceOf(EmailDeliveryException.class)
            .satisfies(ex -> {
                assertThat(ex.getMessage()).doesNotContain("123456");
                assertThat(ex.getMessage()).doesNotContain("smtp.gmail.com");
                assertThat(ex.getMessage()).contains("not configured");
            });
    }

    @Test
    void sendsOtpAndKycEmailsViaJavaMailSenderAndWrapsSmtpFailuresSafely() {
        JavaMailSender javaMailSender = mock(JavaMailSender.class);
        MimeMessage mimeMessage = new MimeMessage(Session.getInstance(new Properties()));
        when(javaMailSender.createMimeMessage()).thenReturn(mimeMessage);

        SmtpMailSender smtp = new SmtpMailSender(
            providerOf(javaMailSender),
            "smtp.gmail.com",
            "sender@gmail.com",
            "app-secret-password",
            "sender@gmail.com",
            true
        );

        smtp.sendVerificationOtp("customer@gmail.com", "987654");
        smtp.sendKycApprovedEmail("customer@gmail.com", "Aarav Mehta", "****1001");
        smtp.sendKycRejectedEmail("customer@gmail.com", "Aarav Mehta", "Blurry PAN image");
        verify(javaMailSender, org.mockito.Mockito.times(3)).send(any(MimeMessage.class));

        doThrow(new MailSendException("Authentication failed for app-secret-password"))
            .when(javaMailSender).send(any(MimeMessage.class));

        assertThatThrownBy(() -> smtp.sendVerificationOtp("customer@gmail.com", "112233"))
            .isInstanceOf(EmailDeliveryException.class)
            .satisfies(ex -> {
                assertThat(ex.getMessage()).doesNotContain("112233");
                assertThat(ex.getMessage()).doesNotContain("app-secret-password");
            });
    }
}
