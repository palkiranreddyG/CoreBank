package com.corebank.common.security;

import com.corebank.common.error.ErrorResponse;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.MDC;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.Iterator;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentLinkedDeque;

/**
 * In-memory sliding-window IP rate limiter.
 * Limits login, register, and refresh endpoints to 10 requests per minute per IP.
 * X-Forwarded-For is trusted only if corebank.security.trust-proxy is true.
 *
 * NOTE FOR PRODUCTION: This in-memory limiter operates per-JVM instance.
 * Multi-instance production deployments require an external WAF (e.g., AWS WAF) or distributed Redis token bucket.
 */
@Component
public class RateLimitFilter extends OncePerRequestFilter {

    private static final int MAX_REQUESTS_PER_MINUTE = 10;
    private static final long WINDOW_MILLIS = 60_000L;

    private final boolean trustProxy;
    private final ConcurrentHashMap<String, ConcurrentLinkedDeque<Long>> requestLog = new ConcurrentHashMap<>();
    private final ObjectMapper objectMapper = new ObjectMapper();

    public RateLimitFilter(@Value("${corebank.security.trust-proxy:false}") boolean trustProxy) {
        this.trustProxy = trustProxy;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
            throws ServletException, IOException {

        String path = request.getRequestURI();
        if (isRateLimitedPath(path)) {
            String clientIp = getClientIp(request);
            if (isRateLimited(clientIp)) {
                writeRateLimitError(response);
                return;
            }
        }

        filterChain.doFilter(request, response);
    }

    private boolean isRateLimitedPath(String path) {
        return "/api/v1/auth/login".equals(path)
            || "/api/v1/auth/register".equals(path)
            || "/api/v1/auth/refresh".equals(path);
    }

    private String getClientIp(HttpServletRequest request) {
        if (trustProxy) {
            String xForwardedFor = request.getHeader("X-Forwarded-For");
            if (xForwardedFor != null && !xForwardedFor.isBlank()) {
                return xForwardedFor.split(",")[0].trim();
            }
        }
        return request.getRemoteAddr() != null ? request.getRemoteAddr() : "127.0.0.1";
    }

    private boolean isRateLimited(String clientIp) {
        long now = System.currentTimeMillis();
        ConcurrentLinkedDeque<Long> timestamps = requestLog.computeIfAbsent(clientIp, k -> new ConcurrentLinkedDeque<>());

        // Prune entries older than sliding window
        synchronized (timestamps) {
            long windowStart = now - WINDOW_MILLIS;
            Iterator<Long> it = timestamps.iterator();
            while (it.hasNext()) {
                if (it.next() < windowStart) {
                    it.remove();
                } else {
                    break;
                }
            }

            if (timestamps.size() >= MAX_REQUESTS_PER_MINUTE) {
                return true;
            }

            timestamps.addLast(now);
            return false;
        }
    }

    private void writeRateLimitError(HttpServletResponse response) throws IOException {
        String correlationId = MDC.get("correlationId");
        if (correlationId == null || correlationId.isBlank()) {
            correlationId = MDC.get("X-Correlation-Id");
        }

        ErrorResponse envelope = new ErrorResponse(
            "RATE_LIMIT_EXCEEDED",
            HttpStatus.TOO_MANY_REQUESTS.value(),
            "Rate limit exceeded. Maximum 10 requests per minute allowed.",
            correlationId != null ? correlationId : ""
        );

        response.setStatus(HttpStatus.TOO_MANY_REQUESTS.value());
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        response.getWriter().write(objectMapper.writeValueAsString(envelope));
    }

    public void clear() {
        requestLog.clear();
    }
}
