package com.corebank.statement;

import java.util.List;

/**
 * Paginated envelope for transaction history queries.
 */
public record TransactionPageResponse(
    List<TransactionItemResponse> content,
    int page,
    int size,
    long totalElements,
    int totalPages
) {
    public List<TransactionItemResponse> getItems() {
        return content;
    }

    public List<TransactionItemResponse> getTransactions() {
        return content;
    }
}

