package com.corebank.identity;

public record AuthResponse(
    String accessToken,
    long expiresIn,
    UserSummary user
) {}

