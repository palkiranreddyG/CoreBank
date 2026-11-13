package com.corebank.identity;

import java.util.Set;

public record UserSummary(
    Long id,
    String email,
    Set<String> roles
) {}

