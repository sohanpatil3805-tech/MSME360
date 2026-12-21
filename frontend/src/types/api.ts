export type SupportedLanguage = 'en' | 'mr' | 'hi';
export type UserRole = 'MSME_OWNER' | 'LENDER' | 'ADMIN';
export type AccountStatus = 'ACTIVE' | 'PENDING_VERIFICATION' | 'SUSPENDED' | 'DEACTIVATED';

export interface UserProfile {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  full_name: string;
  phone_number: string | null;
  preferred_language: SupportedLanguage;
  role: UserRole;
  account_status: AccountStatus;
  created_at: string;
  updated_at: string;
}

export interface AuthTokens {
  access: string;
  refresh: string;
}

export interface AuthSessionData {
  user: UserProfile;
  tokens: AuthTokens;
}

export interface RegisterPayload {
  email: string;
  password: string;
  first_name: string;
  last_name?: string;
  phone_number?: string | null;
  preferred_language?: SupportedLanguage;
  role?: 'MSME_OWNER' | 'LENDER';
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface UpdateProfilePayload {
  first_name?: string;
  last_name?: string;
  phone_number?: string | null;
  preferred_language?: SupportedLanguage;
}

export const BUSINESS_TYPES = [
  'SOLE_PROPRIETORSHIP',
  'PARTNERSHIP',
  'LLP',
  'PRIVATE_LIMITED',
  'PUBLIC_LIMITED',
  'OPC',
  'HUF',
  'COOPERATIVE',
  'UNREGISTERED',
  'OTHER',
] as const;
export type BusinessType = (typeof BUSINESS_TYPES)[number];

export const INDUSTRY_SECTORS = [
  'MANUFACTURING',
  'RETAIL_TRADE',
  'WHOLESALE_TRADE',
  'SERVICES',
  'LOGISTICS',
  'AGRI_FOOD',
  'TEXTILES',
  'TECH_IT',
  'CONSTRUCTION',
  'HEALTHCARE',
  'OTHER',
] as const;
export type IndustrySector = (typeof INDUSTRY_SECTORS)[number];

export const REGISTRATION_TYPES = [
  'UDYAM',
  'GST_REGISTERED',
  'SHOPS_AND_ESTABLISHMENT',
  'MCA_REGISTERED',
  'UNREGISTERED',
  'OTHER',
] as const;
export type RegistrationType = (typeof REGISTRATION_TYPES)[number];

export const TURNOVER_RANGES = [
  'BELOW_25L',
  '25L_TO_1CR',
  '1CR_TO_5CR',
  '5CR_TO_25CR',
  '25CR_TO_100CR',
  'ABOVE_100CR',
  'UNDISCLOSED',
] as const;
export type TurnoverRange = (typeof TURNOVER_RANGES)[number];

export const EMPLOYEE_COUNT_RANGES = [
  '1_TO_5',
  '6_TO_20',
  '21_TO_50',
  '51_TO_250',
  'ABOVE_250',
  'UNDISCLOSED',
] as const;
export type EmployeeCountRange = (typeof EMPLOYEE_COUNT_RANGES)[number];

export interface Business {
  id: string;
  business_name: string;
  business_code: string;
  business_type: BusinessType;
  industry: IndustrySector;
  registration_type: RegistrationType;
  gstin: string | null;
  pan_masked: string;
  has_pan: boolean;
  address: string;
  city: string;
  state: string;
  pincode: string;
  country: string;
  establishment_date: string | null;
  annual_turnover_range: TurnoverRange;
  employee_count_range: EmployeeCountRange;
  preferred_currency: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface BusinessWritePayload {
  business_name: string;
  business_type?: BusinessType;
  industry?: IndustrySector;
  registration_type?: RegistrationType;
  gstin?: string | null;
  pan?: string | null;
  address?: string;
  city?: string;
  state?: string;
  pincode?: string;
  country?: string;
  establishment_date?: string | null;
  annual_turnover_range?: TurnoverRange;
  employee_count_range?: EmployeeCountRange;
  preferred_currency?: string;
}

export type MembershipRole = 'OWNER' | 'MANAGER' | 'STAFF';
export type MembershipStatus = 'ACTIVE' | 'INVITED' | 'SUSPENDED' | 'REVOKED';

export interface BusinessMembership {
  id: string;
  business: string;
  user: string;
  user_email: string;
  user_first_name: string;
  user_last_name: string;
  role: MembershipRole;
  status: MembershipStatus;
  created_at: string;
  updated_at: string;
}

export const DATA_SOURCE_TYPES = [
  'BANK_STATEMENT',
  'SALES_RECORD',
  'CUSTOMER_INVOICE',
  'SUPPLIER_INVOICE',
  'INVENTORY_RECORD',
  'EXPENSE_RECORD',
  'LOAN_RECORD',
  'OTHER',
] as const;
export type DataSourceType = (typeof DATA_SOURCE_TYPES)[number];

export type ProcessingStatus = 'PENDING' | 'VALIDATING' | 'PROCESSED' | 'PARTIAL' | 'FAILED';

export interface FinancialDataSource {
  id: string;
  business: string;
  source_type: DataSourceType;
  original_filename: string;
  file_storage_ref: string;
  file_checksum_sha256: string;
  uploaded_at: string;
  processing_status: ProcessingStatus;
  processing_error: string;
  reporting_period_start: string | null;
  reporting_period_end: string | null;
  reporting_period_label: string;
  uploaded_by: string;
  created_at: string;
  updated_at: string;
}

export const TRANSACTION_TYPES = [
  'SALES',
  'PURCHASE',
  'EXPENSE',
  'PAYROLL',
  'TAX',
  'LOAN_REPAYMENT',
  'LOAN_DISBURSEMENT',
  'OWNER_CONTRIBUTION',
  'OWNER_DRAW',
  'BANK_TRANSFER',
  'REFUND',
  'OTHER',
] as const;
export type TransactionType = (typeof TRANSACTION_TYPES)[number];
export type TransactionDirection = 'DEBIT' | 'CREDIT';
export type ReconciliationStatus =
  | 'UNRECONCILED'
  | 'PARTIALLY_RECONCILED'
  | 'RECONCILED'
  | 'EXCLUDED';

export interface FinancialTransaction {
  id: string;
  business: string;
  external_reference: string;
  idempotency_key: string | null;
  transaction_date: string;
  description: string;
  transaction_type: TransactionType;
  category: string;
  amount: string;
  currency: string;
  direction: TransactionDirection;
  counterparty: string;
  customer: string | null;
  supplier: string | null;
  data_source: string | null;
  reconciliation_status: ReconciliationStatus;
  created_at: string;
  updated_at: string;
}

export interface Customer {
  id: string;
  business: string;
  name: string;
  customer_identifier: string;
  contact_email?: string;
  contact_phone?: string;
  industry_or_category: string;
  notes?: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Supplier {
  id: string;
  business: string;
  name: string;
  supplier_identifier: string;
  contact_email?: string;
  contact_phone?: string;
  category: string;
  notes?: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export type InvoiceType = 'CUSTOMER_INVOICE' | 'SUPPLIER_INVOICE';
export type InvoicePaymentStatus =
  | 'UNPAID'
  | 'PARTIALLY_PAID'
  | 'PAID'
  | 'OVERDUE'
  | 'CANCELLED'
  | 'DISPUTED';

export interface InvoicePayment {
  id: string;
  business: string;
  invoice: string;
  payment_date: string;
  amount: string;
  payment_reference: string;
  linked_transaction: string | null;
  recorded_by: string | null;
  notes: string;
  created_at: string;
}

export interface Invoice {
  id: string;
  business: string;
  invoice_number: string;
  invoice_type: InvoiceType;
  customer: string | null;
  supplier: string | null;
  issue_date: string;
  due_date: string;
  total_amount: string;
  amount_paid: string;
  outstanding_amount: string;
  tax_amount: string | null;
  currency: string;
  payment_status: InvoicePaymentStatus;
  data_source: string | null;
  notes: string;
  payments: InvoicePayment[];
  created_at: string;
  updated_at: string;
}

export type InventoryMovementType = 'PURCHASE' | 'SALE' | 'ADJUSTMENT' | 'RETURN';

export interface InventoryItem {
  id: string;
  business: string;
  name: string;
  sku: string;
  unit_of_measurement: string;
  current_stock_quantity: string;
  unit_cost: string | null;
  selling_price: string | null;
  currency: string;
  reorder_threshold: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface InventoryMovement {
  id: string;
  business: string;
  item: string;
  movement_type: InventoryMovementType;
  quantity_delta: string;
  quantity_after: string;
  unit_cost_at_movement: string | null;
  reference_note: string;
  data_source: string | null;
  occurred_at: string;
  recorded_by: string | null;
  created_at: string;
}

export const LOAN_TYPES = [
  'TERM_LOAN',
  'WORKING_CAPITAL',
  'OVERDRAFT_CC',
  'EQUIPMENT_FINANCE',
  'INVOICE_FINANCING',
  'UNSECURED_BUSINESS',
  'INFORMAL_CREDIT',
  'CREDIT_CARD',
  'OTHER',
] as const;
export type LoanType = (typeof LOAN_TYPES)[number];

export const REPAYMENT_FREQUENCIES = [
  'MONTHLY',
  'WEEKLY',
  'QUARTERLY',
  'BULLET',
  'ON_DEMAND',
  'OTHER',
  'UNKNOWN',
] as const;
export type RepaymentFrequency = (typeof REPAYMENT_FREQUENCIES)[number];

export const LOAN_STATUSES = [
  'ACTIVE',
  'CLOSED',
  'RESTRUCTURED',
  'OVERDUE',
  'DEFAULTED',
  'UNKNOWN',
] as const;
export type LoanStatus = (typeof LOAN_STATUSES)[number];

export interface LoanLiability {
  id: string;
  business: string;
  lender_name: string;
  loan_type: LoanType;
  principal_amount: string | null;
  outstanding_amount: string | null;
  interest_rate: string | null;
  emi_amount: string | null;
  repayment_frequency: RepaymentFrequency;
  currency: string;
  start_date: string | null;
  maturity_date: string | null;
  next_payment_date: string | null;
  loan_status: LoanStatus;
  data_source: string | null;
  notes: string;
  created_at: string;
  updated_at: string;
}

export type NotificationType =
  | 'FINANCIAL_ALERT'
  | 'OVERDUE_INVOICE'
  | 'CASHFLOW_RISK'
  | 'CREDIT_READINESS'
  | 'MEMBERSHIP'
  | 'ACCESS_GRANT'
  | 'SYSTEM';

export type NotificationSeverity = 'INFO' | 'WARNING' | 'CRITICAL';

export interface NotificationItem {
  id: string;
  user: string;
  business: string | null;
  notification_type: NotificationType;
  title: string;
  message: string;
  severity: NotificationSeverity;
  is_read: boolean;
  read_at: string | null;
  related_object_type: string;
  related_object_id: string;
  delivery_channels: string[];
  created_at: string;
}

export interface NotificationPreference {
  id: string;
  in_app_enabled: boolean;
  email_enabled: boolean;
  push_enabled: boolean;
  financial_alerts_enabled: boolean;
  overdue_invoice_alerts_enabled: boolean;
  credit_readiness_alerts_enabled: boolean;
  cashflow_risk_alerts_enabled: boolean;
  preferred_language: SupportedLanguage;
  updated_at: string;
}
