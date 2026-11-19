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
