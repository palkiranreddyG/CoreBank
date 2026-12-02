package com.corebank.identity;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.time.LocalDate;

@JsonInclude(JsonInclude.Include.NON_NULL)
public record RegisterResponse(
    Long userId,
    Long customerId,
    String email,
    String fullName,
    String phone,
    LocalDate dateOfBirth,
    String address,
    String status,
    String devOtp
) {
    public RegisterResponse(
            Long userId,
            Long customerId,
            String email,
            String fullName,
            String phone,
            LocalDate dateOfBirth,
            String address,
            String status) {
        this(userId, customerId, email, fullName, phone, dateOfBirth, address, status, null);
    }
}
