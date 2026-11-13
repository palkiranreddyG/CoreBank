package com.corebank.common.security;

import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.Set;

/**
 * Principal representation holding the authenticated user's ID, customer profile ID, and authorities.
 */
public record CurrentUser(
    Long userId,
    Long customerId,
    String email,
    Set<String> roles
) {
    public static CurrentUser getCurrentUser() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof CurrentUser cu) {
            return cu;
        }
        return null;
    }
}

