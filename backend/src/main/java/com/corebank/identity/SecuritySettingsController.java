package com.corebank.identity;

import com.corebank.common.security.CurrentUser;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/**
 * REST controller for customer MPIN management and user password rotation.
 */
@RestController
@RequestMapping("/api/v1/security")
public class SecuritySettingsController {

    private final MpinService mpinService;
    private final AuthService authService;

    public SecuritySettingsController(MpinService mpinService, AuthService authService) {
        this.mpinService = mpinService;
        this.authService = authService;
    }

    @GetMapping("/mpin/status")
    @PreAuthorize("hasRole('CUSTOMER')")
    public ResponseEntity<Map<String, Boolean>> getMpinStatus() {
        CurrentUser currentUser = CurrentUser.getCurrentUser();
        return ResponseEntity.ok(Map.of("mpinSet", mpinService.isMpinSet(currentUser.userId())));
    }

    @PostMapping("/mpin")
    @PreAuthorize("hasRole('CUSTOMER')")
    public ResponseEntity<Map<String, String>> setMpin(@Valid @RequestBody SetMpinRequest request) {
        CurrentUser currentUser = CurrentUser.getCurrentUser();
        mpinService.setMpin(currentUser, request.mpin());
        return ResponseEntity.status(HttpStatus.CREATED)
            .body(Map.of("status", "ok", "message", "MPIN configured successfully."));
    }

    @PutMapping("/mpin")
    @PreAuthorize("hasRole('CUSTOMER')")
    public ResponseEntity<Map<String, String>> changeMpin(@Valid @RequestBody ChangeMpinRequest request) {
        CurrentUser currentUser = CurrentUser.getCurrentUser();
        mpinService.changeMpin(currentUser, request.currentMpin(), request.password(), request.newMpin());
        return ResponseEntity.ok(Map.of("status", "ok", "message", "MPIN updated successfully."));
    }

    @PostMapping("/change-password")
    public ResponseEntity<Map<String, String>> changePassword(@Valid @RequestBody ChangePasswordRequest request) {
        CurrentUser currentUser = CurrentUser.getCurrentUser();
        authService.changePassword(currentUser, request);
        return ResponseEntity.ok(Map.of("status", "ok", "message", "Password changed successfully. Please log in again."));
    }
}
