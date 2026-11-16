// Auth domain models — aligned to docs/openapi.json

export interface UserSummary {
  id: number;
  email: string;
  roles: string[];
}

export interface AuthResponse {
  accessToken: string;
  expiresIn: number;
  user: UserSummary;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface RegisterRequest {
  email: string;
  password: string;
  fullName: string;
  phone: string;
  dateOfBirth: string; // ISO date string YYYY-MM-DD
  address?: string;
}

export interface RegisterResponse {
  userId: number;
  customerId: number;
  email: string;
  fullName: string;
  phone: string;
  dateOfBirth: string;
  address?: string;
  status: string;
}

export interface ApiError {
  code: string;
  status: number;
  message: string;
  correlationId: string;
  fieldErrors?: FieldError[];
}

export interface FieldError {
  field: string;
  message: string;
}
