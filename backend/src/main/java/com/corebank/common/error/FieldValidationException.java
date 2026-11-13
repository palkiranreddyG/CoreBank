package com.corebank.common.error;

import java.util.List;

/**
 * Exception thrown when programmatic validation fails on specific fields (HTTP 400).
 */
public class FieldValidationException extends RuntimeException {

    private final List<FieldErrorItem> fieldErrors;

    public FieldValidationException(List<FieldErrorItem> fieldErrors) {
        super("Validation failed for one or more fields");
        this.fieldErrors = fieldErrors;
    }

    public FieldValidationException(String field, String message) {
        super(message);
        this.fieldErrors = List.of(new FieldErrorItem(field, message));
    }

    public List<FieldErrorItem> getFieldErrors() {
        return fieldErrors;
    }
}

