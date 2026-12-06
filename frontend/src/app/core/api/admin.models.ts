// Administrative domain models matching com.corebank.admin and docs/openapi.json

export interface AdminStats {
  totalCustomers: number;
  activeAccounts: number;
  frozenAccounts: number;
  closedAccounts: number;
  totalCustomerBalance: number;
  transactionsToday: number;
  transactionsThisMonth: number;
  depositsToday: number;
  withdrawalsToday: number;
}

export interface MonthlySummaryItem {
  month: number;
  depositCount: number;
  depositTotal: number;
  withdrawalCount: number;
  withdrawalTotal: number;
  transferCount: number;
  transferTotal: number;
  interestTotal?: number;
  interestCount?: number;
}

export interface TopAccountItem {
  rank: number;
  accountId: number;
  accountNumber: string;
  customerName: string;
  volume: number;
  entryCount: number;
}

export interface AdminCustomerItem {
  id: number;
  fullName: string;
  email: string;
  phone: string;
  status: string;
  createdAt: string;
  accountCount: number;
}

export interface AdminCustomerAccountItem {
  id: number;
  accountNumber: string;
  kind: string;
  type: string;
  status: string;
  currency: string;
  balance: number;
  createdAt: string;
  lastTransactionAt?: string | null;
}

export interface AdminCustomerDetail {
  id: number;
  fullName: string;
  email: string;
  phone: string;
  dateOfBirth?: string;
  address?: string;
  status: string;
  createdAt: string;
  updatedAt?: string;
  accounts: AdminCustomerAccountItem[];
}

export interface AdminAccountItem {
  id: number;
  accountNumber: string;
  customerName: string;
  kind: string;
  type: string;
  status: string;
  balance: number;
  createdAt: string;
  lastTransactionAt?: string | null;
}

export interface AdminPage<T> {
  content: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  items?: T[];
}

export interface AdminAccountStatusRequest {
  reason: string;
}

export interface AdminAccountResponse {
  id: number;
  accountNumber: string;
  type: string;
  status: string;
  currency: string;
  balance: number;
  createdAt: string;
  lastTransactionAt?: string | null;
}

export interface AdminTransactionItem {
  id: number;
  reference: string;
  type: string;
  amount: number;
  createdAt: string;
  sourceAccount?: string;
  destinationAccount?: string;
  sourceMaskedAccount?: string | null;
  destinationMaskedAccount?: string | null;
}

export interface InterestReportTotals {
  creditedCount: number;
  totalInterest: number;
  skippedCount: number;
  failedCount: number;
}

export interface InterestReportItem {
  id: number;
  accountId: number;
  account?: string;
  accountNumber?: string;
  averageDailyBalance: number;
  rate: number;
  interestAmount: number;
  status: string;
  failureReason?: string;
}

export interface InterestReportResponse {
  month: string;
  accruals?: InterestReportItem[];
  items?: InterestReportItem[];
  totals?: InterestReportTotals;
  creditedCount?: number;
  skippedCount?: number;
  failedCount?: number;
  totalInterest?: number;
}

export interface InterestConfigResponse {
  id: number;
  annualRate: number;
  effectiveFrom: string;
  createdAt?: string;
}

export interface SetInterestConfigRequest {
  annualRate: number;
  effectiveFrom: string;
}

export interface RunInterestRequest {
  month: string;
}

export interface InterestRunResult {
  processed: number;
  credited: number;
  skipped: number;
  failed: number;
  totalInterest: number;
}

export interface AdminAuditItem {
  id: number;
  actorUserId: number;
  action: string;
  entityType?: string;
  entityId?: string;
  details?: unknown;
  correlationId?: string;
  createdAt: string;
}

export interface ReconciliationResponse {
  status: string;
  accountsChecked: number;
  transactionsChecked: number;
  mismatches: string[];
}

export type BranchPaymentMethod = 'CASH' | 'CHEQUE' | 'DD';

export interface BranchOperationRequest {
  amount: number;
  paymentMethod: BranchPaymentMethod;
  receiptReference: string;
  remarks?: string;
}

export interface BranchTransactionResponse {
  transactionId: number;
  reference: string;
  type: string;
  amount: number;
  balanceAfter: number;
  paymentMethod: string;
  receiptReference: string;
  remarks?: string | null;
  performedBy: number;
  createdAt: string;
}
