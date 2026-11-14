package com.corebank.admin;

import java.util.List;

/**
 * Standard paginated response envelope for administrative queries.
 */
public record AdminPageResponse<T>(
    List<T> content,
    int page,
    int size,
    long totalElements,
    int totalPages
) {
    public List<T> getItems() {
        return content;
    }
}

