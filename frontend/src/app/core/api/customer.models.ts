// Customer domain models matching docs/openapi.json (v2)

export type CustomerStatus =
  | 'PENDING_EMAIL'
  | 'EMAIL_VERIFIED'
  | 'PROFILE_COMPLETE'
  | 'KYC_PENDING'
  | 'KYC_APPROVED'
  | 'KYC_REJECTED'
  | 'ACTIVE'
  | string;

export interface CustomerProfile {
  id: number;
  userId: number;
  fullName: string;
  phone: string;
  dateOfBirth?: string;
  address?: string;
  occupation?: string;
  incomeBand?: string;
  status: CustomerStatus;
  onboardingAcknowledged?: boolean;
  onboardingAckAt?: string | null;
  fatherOrSpouseName?: string;
  nationality?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface UpdateCustomerProfileRequest {
  fullName: string;
  phone: string;
  address?: string;
}

export interface ProfileCompletionRequest {
  address: string;
  occupation: string;
  incomeBand: string;
}
