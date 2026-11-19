// Account domain models matching docs/openapi.json

export type AccountType = 'SAVINGS' | 'CURRENT';
export type AccountStatus = 'ACTIVE' | 'FROZEN' | 'CLOSED';

export interface Account {
  id: number;
  accountNumber: string;
  type: AccountType | string;
  status: AccountStatus | string;
  currency: string;
  balance: number;
  createdAt: string;
  lastTransactionAt?: string | null;
}

export interface CreateAccountRequest {
  type: AccountType | string;
}

export interface TransactionItem {
  transactionId: number;
  reference: string;
  type: string;
  direction: 'CR' | 'DR' | string;
  amount: number;
  balanceAfter: number;
  description?: string;
  counterparty?: string;
  postedAt: string;
}

export interface MergedTransactionItem extends TransactionItem {
  accountId?: number;
  accountNumber?: string;
  accountType?: string;
}

export interface DepositRequest {
  amount: number;
  description?: string;
}

export interface WithdrawalRequest {
  amount: number;
  description?: string;
}

export interface TransferRequest {
  fromAccountId: number;
  toAccountNumber: string;
  amount: number;
  description?: string;
}

export interface TransactionResponse {
  transactionId: number;
  reference: string;
  type: string;
  amount: number;
  balanceAfter: number;
  createdAt: string;
}

export interface TransferResponse {
  transactionId: number;
  reference: string;
  type: string;
  amount: number;
  fromAccountId: number;
  toMaskedAccount: string;
  balanceAfter: number;
  createdAt: string;
}

export type PaymentResult = TransactionResponse | TransferResponse;

export interface TransactionQuery {
  page?: number;
  size?: number;
  sort?: string;
  from?: string;
  to?: string;
  type?: string;
}

export interface TransactionPage {
  content: TransactionItem[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  items?: TransactionItem[];
  transactions?: TransactionItem[];
}

export interface StatementAccountSummary {
  accountNumber: string;
  type: string;
  number?: string;
  maskedAccountNumber?: string;
}

export interface StatementEntry {
  lineNumber: number;
  postedAt: string;
  reference: string;
  description: string;
  debit: number;
  credit: number;
  runningBalance: number;
  rowNumber?: number;
  line?: number;
}

export interface StatementResponse {
  account: StatementAccountSummary;
  from: string;
  to: string;
  openingBalance: number;
  closingBalance: number;
  totalDebits: number;
  totalCredits: number;
  entries: StatementEntry[];
  page?: number;
  size?: number;
  totalElements?: number;
  totalPages?: number;
}

