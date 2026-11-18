// Customer domain models matching docs/openapi.json

export interface CustomerProfile {
  id: number;
  userId: number;
  fullName: string;
  phone: string;
  dateOfBirth?: string;
  address?: string;
  status: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface UpdateCustomerProfileRequest {
  fullName: string;
  phone: string;
  address?: string;
}
