package com.corebank;

import com.corebank.account.AccountRepository;
import com.corebank.common.security.RateLimitFilter;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.nio.charset.StandardCharsets;
import java.time.OffsetDateTime;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class OnboardingOtpKycIT {

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private JdbcTemplate jdbcTemplate;
    @Autowired private AccountRepository accountRepository;
    @Autowired private RateLimitFilter rateLimitFilter;
    @Autowired private TestMailSender testMailSender;
    @Autowired private TestSupport testSupport;

    @BeforeEach
    void reset() {
        rateLimitFilter.clear();
        testMailSender.clear();
    }

    private Long registerPending(String email, String phone) throws Exception {
        MvcResult res = mockMvc.perform(post("/api/v1/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {
                        "email": "%s",
                        "password": "StrongPassword123!",
                        "fullName": "Onboarding User",
                        "phone": "%s",
                        "dateOfBirth": "1993-02-10",
                        "address": "10 Main St"
                    }
                    """.formatted(email, phone)))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.status").value("PENDING_EMAIL"))
            .andExpect(jsonPath("$.devOtp").doesNotExist())
            .andExpect(header().doesNotExist("X-Dev-Otp"))
            .andReturn();
        return objectMapper.readTree(res.getResponse().getContentAsString()).get("userId").asLong();
    }

    @Test
    @DisplayName("OTP: hashed at rest, login blocked until verified, max 5 attempts, expiry, resend 3/hour")
    void otpLifecycleAttemptsExpiryAndResendLimit() throws Exception {
        String email = testSupport.uniqueEmail("otp");
        String phone = testSupport.uniquePhone();
        Long userId = registerPending(email, phone);
        String otp = testMailSender.getLastOtp(email);
        assertThat(otp).matches("^[0-9]{6}$");

        // OTP stored BCrypt-hashed, never plaintext
        String storedHash = jdbcTemplate.queryForObject(
            "SELECT otp_hash FROM email_otps WHERE user_id = ? ORDER BY id DESC LIMIT 1",
            String.class, userId);
        assertThat(storedHash).isNotEqualTo(otp).startsWith("$2");

        // Login blocked while PENDING_EMAIL with generic message
        mockMvc.perform(post("/api/v1/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"email":"%s","password":"StrongPassword123!"}
                    """.formatted(email)))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.message").value("Authentication required or credentials invalid"));

        // 5 failed OTP attempts -> 6th attempt even with correct OTP blocked
        for (int i = 0; i < 5; i++) {
            mockMvc.perform(post("/api/v1/auth/verify-email")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("""
                        {"email":"%s","otp":"000000"}
                        """.formatted(email)))
                .andExpect(status().isUnprocessableEntity());
        }
        mockMvc.perform(post("/api/v1/auth/verify-email")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"email":"%s","otp":"%s"}
                    """.formatted(email, otp)))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.code").value("OTP_MAX_ATTEMPTS"));

        // Resend 3 times allowed, 4th blocked with 429
        for (int i = 0; i < 3; i++) {
            mockMvc.perform(post("/api/v1/auth/resend-otp")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("""
                        {"email":"%s"}
                        """.formatted(email)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.devOtp").doesNotExist());
        }
        mockMvc.perform(post("/api/v1/auth/resend-otp")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"email":"%s"}
                    """.formatted(email)))
            .andExpect(status().isTooManyRequests());

        // Backdate latest OTP expiry -> OTP_EXPIRED
        String latestOtp = testMailSender.getLastOtp(email);
        jdbcTemplate.update(
            "UPDATE email_otps SET expires_at = now() - INTERVAL '1 minute' WHERE user_id = ? AND consumed_at IS NULL",
            userId);
        mockMvc.perform(post("/api/v1/auth/verify-email")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"email":"%s","otp":"%s"}
                    """.formatted(email, latestOtp)))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.code").value("OTP_EXPIRED"));

        // Extend expiry back and verify successfully
        jdbcTemplate.update(
            "UPDATE email_otps SET expires_at = now() + INTERVAL '5 minutes' WHERE user_id = ? AND consumed_at IS NULL",
            userId);
        mockMvc.perform(post("/api/v1/auth/verify-email")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"email":"%s","otp":"%s"}
                    """.formatted(email, latestOtp)))
            .andExpect(status().isOk());

        // Login now succeeds
        mockMvc.perform(post("/api/v1/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"email":"%s","password":"StrongPassword123!"}
                    """.formatted(email)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.accessToken").isString());
    }

    @Test
    @DisplayName("KYC state machine: profile completion, magic-byte doc upload, rejection, resubmission, approval auto-opens SAVINGS")
    void kycStateMachineWithRejectionResubmissionAndApproval() throws Exception {
        TestSupport.TestCustomer unapproved = testSupport.createVerifiedCustomerWithoutKyc("kycflow", "StrongPassword123!");
        TestSupport.TestEmployee teller = testSupport.createTeller();
        TestSupport.TestEmployee admin = testSupport.getAdmin();

        // Cannot submit KYC before profile completion
        mockMvc.perform(post("/api/v1/kyc/submissions")
                .header("Authorization", "Bearer " + unapproved.token())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"documentType":"PAN","documentNumber":"ABCDE1234F"}
                    """))
            .andExpect(status().isUnprocessableEntity());

        // Cannot open account while not KYC_APPROVED
        mockMvc.perform(post("/api/v1/accounts")
                .header("Authorization", "Bearer " + unapproved.token())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"type":"SAVINGS"}
                    """))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.code").value("CUSTOMER_KYC_NOT_APPROVED"));

        // Profile completion -> PROFILE_COMPLETE
        mockMvc.perform(put("/api/v1/customers/me/profile-completion")
                .header("Authorization", "Bearer " + unapproved.token())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"address":"42 Residency Rd","occupation":"Designer","incomeBand":"10L_25L"}
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("PROFILE_COMPLETE"));

        // Spoofed PNG magic bytes rejected
        MockMultipartFile badFile = new MockMultipartFile(
            "file", "fake.png", "image/png", "NOT_A_PNG_FILE".getBytes(StandardCharsets.UTF_8));
        mockMvc.perform(multipart("/api/v1/kyc/submissions")
                .file(badFile)
                .param("documentType", "PAN")
                .param("documentNumber", "ABCDE1234F")
                .header("Authorization", "Bearer " + unapproved.token()))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.code").value("INVALID_DOCUMENT_FILE"));

        // Oversized (>1MB) file rejected
        byte[] tooBig = new byte[1_048_577];
        tooBig[0] = (byte) 0x89; tooBig[1] = 0x50; tooBig[2] = 0x4E; tooBig[3] = 0x47;
        tooBig[4] = 0x0D; tooBig[5] = 0x0A; tooBig[6] = 0x1A; tooBig[7] = 0x0A;
        MockMultipartFile bigFile = new MockMultipartFile("file", "big.png", "image/png", tooBig);
        mockMvc.perform(multipart("/api/v1/kyc/submissions")
                .file(bigFile)
                .param("documentType", "PAN")
                .param("documentNumber", "ABCDE1234F")
                .header("Authorization", "Bearer " + unapproved.token()))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.code").value("FILE_TOO_LARGE"));

        // Valid PNG magic bytes accepted -> KYC_PENDING
        byte[] validPng = new byte[]{(byte) 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 1, 2, 3, 4};
        MockMultipartFile goodFile = new MockMultipartFile("file", "id.png", "image/png", validPng);
        MvcResult sub1 = mockMvc.perform(multipart("/api/v1/kyc/submissions")
                .file(goodFile)
                .param("documentType", "PAN")
                .param("documentNumber", "ABCDE1234F")
                .header("Authorization", "Bearer " + unapproved.token()))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.maskedDocumentNumber").value("******234F"))
            .andExpect(jsonPath("$.hasDocument").value(true))
            .andExpect(jsonPath("$.status").value("PENDING"))
            .andReturn();
        Long sub1Id = objectMapper.readTree(sub1.getResponse().getContentAsString()).get("id").asLong();

        // Teller views queue and downloads document with nosniff + Content-Disposition
        mockMvc.perform(get("/api/v1/admin/kyc/submissions?status=PENDING")
                .header("Authorization", "Bearer " + teller.token()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.content[?(@.id == " + sub1Id + ")]").exists());

        mockMvc.perform(get("/api/v1/admin/kyc/submissions/" + sub1Id + "/document")
                .header("Authorization", "Bearer " + teller.token()))
            .andExpect(status().isOk())
            .andExpect(header().string("X-Content-Type-Options", "nosniff"))
            .andExpect(header().string("Content-Disposition", org.hamcrest.Matchers.containsString("attachment")));

        // Reject requires reason >= 5 chars
        mockMvc.perform(post("/api/v1/admin/kyc/" + sub1Id + "/reject")
                .header("Authorization", "Bearer " + admin.token())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"reason":"bad"}
                    """))
            .andExpect(status().isBadRequest());

        // Reject submission
        mockMvc.perform(post("/api/v1/admin/kyc/" + sub1Id + "/reject")
                .header("Authorization", "Bearer " + admin.token())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"reason":"Blurred synthetic document image"}
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("REJECTED"));

        mockMvc.perform(get("/api/v1/kyc/status")
                .header("Authorization", "Bearer " + unapproved.token()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.customerStatus").value("KYC_REJECTED"))
            .andExpect(jsonPath("$.simulated").value(true));

        // Resubmit PDF -> KYC_PENDING
        byte[] validPdf = "%PDF-1.4\n%test\n".getBytes(StandardCharsets.US_ASCII);
        MockMultipartFile pdfFile = new MockMultipartFile("file", "id.pdf", "application/pdf", validPdf);
        MvcResult sub2 = mockMvc.perform(multipart("/api/v1/kyc/submissions")
                .file(pdfFile)
                .param("documentType", "AADHAAR")
                .param("documentNumber", "999988887777")
                .header("Authorization", "Bearer " + unapproved.token()))
            .andExpect(status().isCreated())
            .andReturn();
        Long sub2Id = objectMapper.readTree(sub2.getResponse().getContentAsString()).get("id").asLong();

        // Approve -> KYC_APPROVED + auto-opens first SAVINGS account
        mockMvc.perform(post("/api/v1/admin/kyc/" + sub2Id + "/approve")
                .header("Authorization", "Bearer " + admin.token()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("APPROVED"));

        var accounts = accountRepository.findByCustomerId(unapproved.customerId());
        assertThat(accounts).hasSize(1);
        assertThat(accounts.get(0).type()).isEqualTo("SAVINGS");
        assertThat(accounts.get(0).status()).isEqualTo("ACTIVE");

        // Re-approving an already approved submission must fail and never create a duplicate Savings account
        mockMvc.perform(post("/api/v1/admin/kyc/" + sub2Id + "/approve")
                .header("Authorization", "Bearer " + admin.token()))
            .andExpect(status().isUnprocessableEntity());
        assertThat(accountRepository.findByCustomerId(unapproved.customerId())).hasSize(1);

        // Customer onboarding acknowledgement workflow (CUSTOMER-only, sets onboarding_ack_at idempotently)
        mockMvc.perform(post("/api/v1/customers/me/onboarding/acknowledge")
                .header("Authorization", "Bearer " + teller.token()))
            .andExpect(status().isForbidden());

        mockMvc.perform(post("/api/v1/customers/me/onboarding/acknowledge")
                .header("Authorization", "Bearer " + admin.token()))
            .andExpect(status().isForbidden());

        mockMvc.perform(get("/api/v1/customers/me")
                .header("Authorization", "Bearer " + unapproved.token()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.onboardingAcknowledged").value(false))
            .andExpect(jsonPath("$.onboardingAckAt").doesNotExist());

        MvcResult ack1 = mockMvc.perform(post("/api/v1/customers/me/onboarding/acknowledge")
                .header("Authorization", "Bearer " + unapproved.token()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.onboardingAcknowledged").value(true))
            .andExpect(jsonPath("$.onboardingAckAt").isNotEmpty())
            .andReturn();
        String firstAckAt = objectMapper.readTree(ack1.getResponse().getContentAsString()).get("onboardingAckAt").asText();

        // Calling acknowledge again is idempotent and preserves original onboardingAckAt
        mockMvc.perform(post("/api/v1/customers/me/onboarding/acknowledge")
                .header("Authorization", "Bearer " + unapproved.token()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.onboardingAcknowledged").value(true))
            .andExpect(jsonPath("$.onboardingAckAt").value(firstAckAt));
    }

    @Test
    @DisplayName("Indian KYC requirements, admin notification, decision emails, document preview, and email failure rollback on OTP")
    void indianKycFlowAdminNotificationAndEmailDelivery() throws Exception {
        // 1. OTP delivery failure rolls back registration cleanly
        String failEmail = testSupport.uniqueEmail("mailfail");
        testMailSender.failNextSend(new com.corebank.common.error.EmailDeliveryException("SMTP delivery unavailable"));
        mockMvc.perform(post("/api/v1/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {
                        "email": "%s",
                        "password": "StrongPassword123!",
                        "fullName": "Mail Fail User",
                        "phone": "%s",
                        "dateOfBirth": "1994-05-10"
                    }
                    """.formatted(failEmail, testSupport.uniquePhone())))
            .andExpect(status().isBadGateway())
            .andExpect(jsonPath("$.code").value("EMAIL_DELIVERY_FAILED"));
        Integer userCount = jdbcTemplate.queryForObject(
            "SELECT COUNT(*) FROM users WHERE lower(email) = lower(?)", Integer.class, failEmail);
        assertThat(userCount).isZero();

        // 2. Normal customer completes Indian KYC with Form 60 + Voter ID (Driving Licence not required)
        TestSupport.TestCustomer cust = testSupport.createVerifiedCustomerWithoutKyc("indkyc", "StrongPassword123!");
        TestSupport.TestEmployee teller = testSupport.createTeller();
        TestSupport.TestEmployee admin = testSupport.getAdmin();

        mockMvc.perform(put("/api/v1/customers/me/profile-completion")
                .header("Authorization", "Bearer " + cust.token())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"address":"10 MG Road, Bengaluru, Karnataka - 560001","occupation":"Salaried","incomeBand":"10L_25L"}
                    """))
            .andExpect(status().isOk());

        // Missing required document when requireDocument=true -> 422 DOCUMENT_REQUIRED
        mockMvc.perform(multipart("/api/v1/kyc/submissions")
                .param("documentType", "VOTER_ID")
                .param("documentNumber", "ABC1234567")
                .param("hasPan", "false")
                .param("form60Declared", "true")
                .param("ovdType", "VOTER_ID")
                .param("ovdNumber", "ABC1234567")
                .param("requireDocument", "true")
                .header("Authorization", "Bearer " + cust.token()))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.code").value("DOCUMENT_REQUIRED"));

        // Invalid PAN format rejected -> 400 VALIDATION_FAILED
        byte[] validPng = new byte[]{(byte) 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 1, 2, 3, 4};
        MockMultipartFile pngFile = new MockMultipartFile("file", "voter.png", "image/png", validPng);
        mockMvc.perform(multipart("/api/v1/kyc/submissions")
                .file(pngFile)
                .param("documentType", "VOTER_ID")
                .param("documentNumber", "ABC1234567")
                .param("hasPan", "true")
                .param("panNumber", "INVALID")
                .param("ovdType", "VOTER_ID")
                .param("ovdNumber", "ABC1234567")
                .param("requireDocument", "true")
                .header("Authorization", "Bearer " + cust.token()))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.fieldErrors[?(@.field == 'panNumber')]").exists());

        // Valid Form 60 + Voter ID + PNG upload -> 201 + Admin notification + pending-count
        MvcResult subRes = mockMvc.perform(multipart("/api/v1/kyc/submissions")
                .file(pngFile)
                .param("documentType", "VOTER_ID")
                .param("documentNumber", "ABC1234567")
                .param("hasPan", "false")
                .param("form60Declared", "true")
                .param("ovdType", "VOTER_ID")
                .param("ovdNumber", "ABC1234567")
                .param("fatherOrSpouseName", "Rajesh Kumar")
                .param("nationality", "Indian")
                .param("addressLine", "10 MG Road")
                .param("city", "Bengaluru")
                .param("state", "Karnataka")
                .param("postalCode", "560001")
                .param("occupation", "Salaried")
                .param("incomeBand", "10L_25L")
                .param("requireDocument", "true")
                .header("Authorization", "Bearer " + cust.token()))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.form60Declared").value(true))
            .andExpect(jsonPath("$.ovdType").value("VOTER_ID"))
            .andExpect(jsonPath("$.customerEmail").value(cust.email()))
            .andReturn();
        Long subId = objectMapper.readTree(subRes.getResponse().getContentAsString()).get("id").asLong();

        // Admin received live notification and pending-count >= 1
        mockMvc.perform(get("/api/v1/notifications?unread=true")
                .header("Authorization", "Bearer " + admin.token()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.content[?(@.type == 'KYC_SUBMITTED')]").exists());

        mockMvc.perform(get("/api/v1/admin/kyc/pending-count")
                .header("Authorization", "Bearer " + teller.token()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.pendingCount").isNumber());

        // Inline document preview works for TELLER/ADMIN
        mockMvc.perform(get("/api/v1/admin/kyc/submissions/" + subId + "/document?download=false")
                .header("Authorization", "Bearer " + teller.token()))
            .andExpect(status().isOk())
            .andExpect(header().string("Content-Disposition", org.hamcrest.Matchers.containsString("inline")));

        // TELLER cannot decide
        mockMvc.perform(post("/api/v1/admin/kyc/" + subId + "/approve")
                .header("Authorization", "Bearer " + teller.token()))
            .andExpect(status().isForbidden());

        // ADMIN approves -> emailDelivered=true and TestMailSender received APPROVED decision email
        mockMvc.perform(post("/api/v1/admin/kyc/" + subId + "/approve")
                .header("Authorization", "Bearer " + admin.token()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("APPROVED"))
            .andExpect(jsonPath("$.emailDelivered").value(true));

        assertThat(testMailSender.getLastDecision(cust.email())).isNotNull();
        assertThat(testMailSender.getLastDecision(cust.email()).type()).isEqualTo("APPROVED");
    }
}
