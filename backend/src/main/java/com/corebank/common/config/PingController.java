package com.corebank.common.config;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Controller exposing lightweight ping and health verification endpoints.
 */
@RestController
@RequestMapping("/api/v1")
@Tag(name = "Health & Verification", description = "Endpoints for service health and connectivity checks")
public class PingController {

    @GetMapping("/ping")
    @Operation(summary = "Ping service", description = "Returns service availability status and service name")
    public ResponseEntity<PingResponse> ping() {
        return ResponseEntity.ok(new PingResponse("ok", "corebank"));
    }
}

