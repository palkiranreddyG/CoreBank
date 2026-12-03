// Account & Transfer domain models matching docs/openapi.json (v2)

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
  direction: 'CREDIT' | 'DEBIT' | 'CR' | 'DR' | string;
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

export interface VerifyRecipientRequest {
  accountNumber: string;
}

export interface VerifyRecipientResponse {
  registeredName: string;
  maskedAccountNumber: string;
  verificationToken: string;
}

export interface TransferRequest {
  fromAccountId: number;
  toAccountNumber: string;
  amount: number;
  description?: string;
  verificationToken: string;
  mpin: string;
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

export interface PartyInfo {
  maskedAccountNumber: string;
  name: string;
}

export interface TransactionReceiptResponse {
  transactionId: number;
  reference: string;
  type: string;
  status: string;
  amount: number;
  description?: string;
  fromParty?: PartyInfo;
  toParty?: PartyInfo;
  paymentMethod?: string;
  receiptReference?: string;
  timestamp: string;
}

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
