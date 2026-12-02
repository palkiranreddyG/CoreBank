package com.corebank.statement;

import com.corebank.common.error.NotFoundException;
import com.corebank.common.security.CurrentUser;
import com.corebank.customer.CustomerRepository;
import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.List;

/**
 * Service providing transaction receipts strictly to involved parties or bank employees.
 */
@Service
public class TransactionReceiptService {

    private final JdbcTemplate jdbc;
    private final CustomerRepository customerRepository;

    public TransactionReceiptService(JdbcTemplate jdbc, CustomerRepository customerRepository) {
        this.jdbc = jdbc;
        this.customerRepository = customerRepository;
    }

    private record TxHeader(
        Long id,
        String reference,
        String type,
        String status,
        BigDecimal amount,
        String description,
        OffsetDateTime createdAt,
        String paymentMethod,
        String receiptReference
    ) {}

    private record LedgerPartyRow(
        String direction,
        Long customerId,
        String accountNumber,
        String kind,
        String accountType,
        String customerName
    ) {}

    @Transactional(readOnly = true)
    public TransactionReceiptResponse getReceipt(CurrentUser currentUser, String reference) {
        if (currentUser == null || reference == null || reference.isBlank()) {
            throw new NotFoundException("TRANSACTION_NOT_FOUND", "Transaction not found.");
        }

        TxHeader tx;
        try {
            tx = jdbc.queryForObject(
                "SELECT t.id, t.reference, t.type, t.status, t.amount, t.description, t.created_at, " +
                "bo.payment_method, bo.receipt_reference " +
                "FROM transactions t " +
                "LEFT JOIN branch_operations bo ON bo.transaction_id = t.id " +
                "WHERE t.reference = ?",
                (rs, rowNum) -> new TxHeader(
                    rs.getLong("id"),
                    rs.getString("reference"),
                    rs.getString("type"),
                    rs.getString("status"),
                    rs.getBigDecimal("amount"),
                    rs.getString("description"),
                    rs.getObject("created_at", OffsetDateTime.class),
                    rs.getString("payment_method"),
                    rs.getString("receipt_reference")
                ),
                reference.trim()
            );
        } catch (EmptyResultDataAccessException e) {
            throw new NotFoundException("TRANSACTION_NOT_FOUND", "Transaction not found.");
        }

        if (tx == null) {
            throw new NotFoundException("TRANSACTION_NOT_FOUND", "Transaction not found.");
        }

        List<LedgerPartyRow> legs = jdbc.query(
            "SELECT le.direction, a.customer_id, a.account_number, a.kind, a.type AS account_type, c.full_name " +
            "FROM ledger_entries le " +
            "JOIN accounts a ON a.id = le.account_id " +
            "LEFT JOIN customers c ON c.id = a.customer_id " +
            "WHERE le.transaction_id = ? ORDER BY le.entry_id ASC",
            (rs, rowNum) -> new LedgerPartyRow(
                rs.getString("direction"),
                rs.getObject("customer_id", Long.class),
                rs.getString("account_number"),
                rs.getString("kind"),
                rs.getString("account_type"),
                rs.getString("full_name")
            ),
            tx.id()
        );

        boolean isEmployee = currentUser.roles().contains("ADMIN") || currentUser.roles().contains("TELLER");
        if (!isEmployee) {
            Long callerCustomerId = customerRepository.findByUserId(currentUser.userId())
                .map(c -> c.id())
                .orElse(null);
            boolean involved = callerCustomerId != null && legs.stream()
                .anyMatch(l -> callerCustomerId.equals(l.customerId()));
            if (!involved) {
                throw new NotFoundException("TRANSACTION_NOT_FOUND", "Transaction not found.");
            }
        }

        TransactionReceiptResponse.PartyInfo fromParty = legs.stream()
            .filter(l -> "DEBIT".equalsIgnoreCase(l.direction()))
            .findFirst()
            .map(this::toPartyInfo)
            .orElse(null);

        TransactionReceiptResponse.PartyInfo toParty = legs.stream()
            .filter(l -> "CREDIT".equalsIgnoreCase(l.direction()))
            .findFirst()
            .map(this::toPartyInfo)
            .orElse(null);

        return new TransactionReceiptResponse(
            tx.id(),
            tx.reference(),
            tx.type(),
            tx.status(),
            tx.amount(),
            tx.description(),
            fromParty,
            toParty,
            tx.paymentMethod(),
            tx.receiptReference(),
            tx.createdAt()
        );
    }

    private TransactionReceiptResponse.PartyInfo toPartyInfo(LedgerPartyRow row) {
        String acctNum = row.accountNumber();
        String masked = acctNum != null && acctNum.length() >= 4
            ? "****" + acctNum.substring(acctNum.length() - 4)
            : "****";
        String name = "SYSTEM".equalsIgnoreCase(row.kind())
            ? row.accountType()
            : row.customerName();
        return new TransactionReceiptResponse.PartyInfo(masked, name);
    }
}
