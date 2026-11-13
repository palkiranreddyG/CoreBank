package com.corebank.identity;

import java.time.LocalDate;

public record RegisterResponse(
    Long userId,
    Long customerId,
    String email,
    String fullName,
    String phone,
    LocalDate dateOfBirth,
    String address,
    String status
) {}

