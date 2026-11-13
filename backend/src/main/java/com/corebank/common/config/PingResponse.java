package com.corebank.common.config;

/**
 * Health ping response record.
 *
 * @param status  service health status string ("ok")
 * @param service service identifier ("corebank")
 */
public record PingResponse(String status, String service) {
}

