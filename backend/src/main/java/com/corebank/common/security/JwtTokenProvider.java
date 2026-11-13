package com.corebank.common.security;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import jakarta.annotation.PostConstruct;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.util.Date;
import java.util.Set;
import java.util.UUID;

/**
 * Manages HS256 access JWT generation, verification, and claims extraction.
 */
@Component
public class JwtTokenProvider {

    private final String secretString;
    private final long accessTokenExpirationSeconds;
    private SecretKey signingKey;

    public JwtTokenProvider(
            @Value("${security.jwt.secret:${JWT_SECRET:}}") String secretString,
            @Value("${security.jwt.access-token-expiration-seconds:900}") long accessTokenExpirationSeconds) {
        this.secretString = secretString;
        this.accessTokenExpirationSeconds = accessTokenExpirationSeconds;
    }

    @PostConstruct
    public void validateKeyOnStartup() {
        if (secretString == null || secretString.isBlank()) {
            throw new IllegalStateException("Startup failed: JWT_SECRET environment variable is missing or blank.");
        }
        byte[] keyBytes = secretString.getBytes(StandardCharsets.UTF_8);
        if (keyBytes.length < 32) {
            throw new IllegalStateException("Startup failed: JWT_SECRET must be at least 32 bytes (256 bits) for HS256.");
        }
        this.signingKey = Keys.hmacShaKeyFor(keyBytes);
    }

    public String generateAccessToken(Long userId, String email, Set<String> roles) {
        long nowMillis = System.currentTimeMillis();
        Date issuedAt = new Date(nowMillis);
        Date expiration = new Date(nowMillis + (accessTokenExpirationSeconds * 1000L));

        return Jwts.builder()
            .subject(String.valueOf(userId))
            .claim("email", email)
            .claim("roles", roles)
            .id(UUID.randomUUID().toString())
            .issuedAt(issuedAt)
            .expiration(expiration)
            .signWith(signingKey)
            .compact();
    }

    public Claims parseAndValidateToken(String token) throws JwtException {
        return Jwts.parser()
            .verifyWith(signingKey)
            .build()
            .parseSignedClaims(token)
            .getPayload();
    }

    public long getAccessTokenExpirationSeconds() {
        return accessTokenExpirationSeconds;
    }
}

