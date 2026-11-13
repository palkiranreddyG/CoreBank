package com.corebank;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.postgresql.util.PSQLException;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Foundation integration tests for Module M0 running against real PostgreSQL (corebank_test).
 * Validates baseline Flyway migration, health, ping, security boundaries, correlation tracing,
 * and least-privilege database permissions for corebank_app.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("test")
class CoreBankApplicationTests {

    @LocalServerPort
    private int port;

    @Autowired
    private TestRestTemplate restTemplate;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    private String getBaseUrl() {
        return "http://localhost:" + port;
    }

    @Test
    @DisplayName("1. Context loads and Flyway applies V0 baseline migration in corebank_test")
    void contextLoadsAndFlywayAppliesV0() {
        Integer count = jdbcTemplate.queryForObject("SELECT count(*) FROM app_info", Integer.class);
        assertThat(count).isNotNull();
        assertThat(count).isGreaterThanOrEqualTo(1);

        String appName = jdbcTemplate.queryForObject(
            "SELECT app_name FROM app_info WHERE id = 'corebank-root'",
            String.class
        );
        assertThat(appName).isEqualTo("CoreBank Modular Monolith");
    }

    @Test
    @DisplayName("2. Actuator health endpoint returns UP with no sensitive details")
    void healthEndpointReturnsUp() {
        ResponseEntity<Map> response = restTemplate.getForEntity(
            getBaseUrl() + "/actuator/health",
            Map.class
        );

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody()).isNotNull();
        assertThat(response.getBody().get("status")).isEqualTo("UP");
        // Ensure no detailed internal subsystem components are leaked
        assertThat(response.getBody()).doesNotContainKey("components");
        assertThat(response.getBody()).doesNotContainKey("details");
    }

    @Test
    @DisplayName("3. GET /api/v1/ping returns 200 with service ok payload")
    void pingEndpointReturns200() {
        ResponseEntity<Map> response = restTemplate.getForEntity(
            getBaseUrl() + "/api/v1/ping",
            Map.class
        );

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody()).isNotNull();
        assertThat(response.getBody().get("status")).isEqualTo("ok");
        assertThat(response.getBody().get("service")).isEqualTo("corebank");
    }

    @Test
    @DisplayName("4. Unmapped or unauthorized path returns clean 401/403 with no stack trace")
    void unauthenticatedSecuredPathReturnsCleanErrorWithoutStackTrace() {
        ResponseEntity<String> response = restTemplate.getForEntity(
            getBaseUrl() + "/api/v1/unauthorized-resource",
            String.class
        );

        assertThat(response.getStatusCode()).isIn(HttpStatus.UNAUTHORIZED, HttpStatus.FORBIDDEN);
        String body = response.getBody();
        assertThat(body).isNotNull();
        assertThat(body).contains("\"status\":" + response.getStatusCode().value());
        assertThat(body).doesNotContain("Exception");
        assertThat(body).doesNotContain("at org.springframework");
        assertThat(body).doesNotContain("stackTrace");
    }

    @Test
    @DisplayName("5. Correlation-id filter generates header and echoes provided correlation id")
    void correlationHeaderIsPresent() {
        // Case A: No correlation ID provided in request -> filter must generate one
        ResponseEntity<Map> responseWithoutHeader = restTemplate.getForEntity(
            getBaseUrl() + "/api/v1/ping",
            Map.class
        );
        assertThat(responseWithoutHeader.getStatusCode()).isEqualTo(HttpStatus.OK);
        String generatedCorrelationId = responseWithoutHeader.getHeaders().getFirst("X-Correlation-Id");
        assertThat(generatedCorrelationId).isNotBlank();

        // Case B: Provided correlation ID in request -> filter must preserve it
        HttpHeaders headers = new HttpHeaders();
        String customCorrelationId = "test-corr-uuid-987654";
        headers.set("X-Correlation-Id", customCorrelationId);
        HttpEntity<Void> requestEntity = new HttpEntity<>(headers);

        ResponseEntity<Map> responseWithHeader = restTemplate.exchange(
            getBaseUrl() + "/api/v1/ping",
            HttpMethod.GET,
            requestEntity,
            Map.class
        );

        assertThat(responseWithHeader.getStatusCode()).isEqualTo(HttpStatus.OK);
        String echoedCorrelationId = responseWithHeader.getHeaders().getFirst("X-Correlation-Id");
        assertThat(echoedCorrelationId).isEqualTo(customCorrelationId);
    }

    @Test
    @DisplayName("6. Least privilege verification: runtime role corebank_app cannot DELETE from app_info")
    void appRoleCannotDeleteFromAppInfo() {
        // The datasource is connected as corebank_app. Attempting DELETE must fail with SQL privilege violation.
        assertThatThrownBy(() -> jdbcTemplate.update("DELETE FROM app_info WHERE id = 'corebank-root'"))
            .isInstanceOf(DataAccessException.class)
            .hasRootCauseInstanceOf(PSQLException.class)
            .rootCause()
            .hasMessageFindingMatch("(?i)permission denied for table app_info");

        // Verify the record still exists unharmed
        Integer count = jdbcTemplate.queryForObject(
            "SELECT count(*) FROM app_info WHERE id = 'corebank-root'",
            Integer.class
        );
        assertThat(count).isEqualTo(1);
    }
}
