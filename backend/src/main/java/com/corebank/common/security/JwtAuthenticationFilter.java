package com.corebank.common.security;

import com.corebank.identity.UserRecord;
import com.corebank.identity.UserRepository;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtException;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.authentication.WebAuthenticationDetailsSource;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.time.OffsetDateTime;
import java.util.Collection;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;

/**
 * Stateless security filter validating Bearer JWTs and establishing SecurityContext.
 */
@Component
public class JwtAuthenticationFilter extends OncePerRequestFilter {

    private final JwtTokenProvider jwtTokenProvider;
    private final UserRepository userRepository;

    public JwtAuthenticationFilter(JwtTokenProvider jwtTokenProvider, UserRepository userRepository) {
        this.jwtTokenProvider = jwtTokenProvider;
        this.userRepository = userRepository;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
            throws ServletException, IOException {

        String authHeader = request.getHeader("Authorization");
        if (authHeader != null && authHeader.startsWith("Bearer ")) {
            String token = authHeader.substring(7).trim();
            if (!token.isEmpty()) {
                try {
                    Claims claims = jwtTokenProvider.parseAndValidateToken(token);
                    Long userId = Long.parseLong(claims.getSubject());

                    Optional<UserRecord> optUser = userRepository.findById(userId);
                    if (optUser.isPresent()) {
                        UserRecord user = optUser.get();
                        boolean isLocked = user.lockedUntil() != null && user.lockedUntil().isAfter(OffsetDateTime.now());
                        boolean isActive = "ACTIVE".equalsIgnoreCase(user.status());

                        if (isActive && !isLocked) {
                            Set<String> roles = user.roles();
                            List<SimpleGrantedAuthority> authorities = roles.stream()
                                .map(r -> r.startsWith("ROLE_") ? new SimpleGrantedAuthority(r) : new SimpleGrantedAuthority("ROLE_" + r))
                                .toList();

                            CurrentUser currentUser = new CurrentUser(
                                user.id(),
                                user.customerId(),
                                user.email(),
                                roles
                            );

                            UsernamePasswordAuthenticationToken authentication =
                                new UsernamePasswordAuthenticationToken(currentUser, null, authorities);
                            authentication.setDetails(new WebAuthenticationDetailsSource().buildDetails(request));

                            SecurityContextHolder.getContext().setAuthentication(authentication);
                        }
                    }
                } catch (JwtException | NumberFormatException e) {
                    SecurityContextHolder.clearContext();
                }
            }
        }

        filterChain.doFilter(request, response);
    }
}

