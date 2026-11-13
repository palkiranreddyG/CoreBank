package com.corebank.common.error;

/**
 * Represents a validation error on a specific request field.
 */
public record FieldErrorItem(String field, String message) {}

