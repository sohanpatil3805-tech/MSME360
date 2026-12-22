import { requestData } from './client';
import { API_ENDPOINTS } from './endpoints';

export type FindingCategory = 'QUALITY' | 'DUPLICATE' | 'RECONCILIATION';
export type FindingSeverity = 'ERROR' | 'WARNING' | 'INFO';
export type FindingReviewStatus =
  | 'OPEN'
  | 'CONFIRMED_DUPLICATE'
  | 'NOT_A_DUPLICATE'
  | 'NEEDS_REVIEW'
  | 'REVIEWED'
  | 'RESOLVED';

export interface QualityDimensions {
  completeness: number | null;
  consistency: number | null;
  uniqueness: number | null;
  relationship_accuracy: number | null;
  reconciliation_status: number | null;
}

export interface QualitySummary {
  overall_score: number | null;
  dimensions: QualityDimensions;
  weights: Record<string, number>;
  total_records_analysed: number;
  transactions_analysed: number;
  invoices_analysed: number;
  valid_records: number;
  records_requiring_review: number;
  records_with_errors: number;
  potential_duplicates: number;
  exact_duplicates: number;
  probable_duplicates: number;
  unreconciled_transactions: number;
  unreconciled_invoices: number;
  missing_or_incomplete: number;
  findings_by_severity: { ERROR: number; WARNING: number; INFO: number };
  last_analysed_at: string;
}

export interface ReconciliationSummary {
  invoices_checked: number;
  mismatched_invoices: number;
  mismatched_payments: number;
  total_invoice_payments_recorded: string;
  reconciliation_findings_count: number;
  unreconciled_transactions: number;
  last_run_at: string;
}

export interface QualityFinding {
  id: string;
  business_id: string;
  category: FindingCategory;
  finding_type: string;
  severity: FindingSeverity;
  status: FindingReviewStatus;
  entity_type: string;
  entity_id: string;
  entity_label: string;
  field: string;
  explanation: string;
  recommended_action: string;
  resolution_note: string;
  reviewed_by: string | null;
  reviewed_at: string | null;
  details: Record<string, unknown>;
}

export interface FindingFilters {
  category?: FindingCategory | '';
  severity?: FindingSeverity | '';
  status?: FindingReviewStatus | '';
  finding_type?: string;
  search?: string;
}

export function getQualitySummary(
  businessId: string,
  signal?: AbortSignal,
): Promise<QualitySummary> {
  return requestData<QualitySummary>({
    method: 'GET',
    url: API_ENDPOINTS.businesses.qualitySummary(businessId),
    signal,
  });
}

export function runQualityAnalysis(businessId: string): Promise<QualitySummary> {
  return requestData<QualitySummary>({
    method: 'POST',
    url: API_ENDPOINTS.businesses.qualityAnalyse(businessId),
  });
}

export function listQualityFindings(
  businessId: string,
  filters: FindingFilters = {},
  signal?: AbortSignal,
): Promise<QualityFinding[]> {
  return requestData<QualityFinding[]>({
    method: 'GET',
    url: API_ENDPOINTS.businesses.qualityFindings(businessId),
    params: filters,
    signal,
  });
}

export function updateQualityFinding(
  businessId: string,
  findingId: string,
  payload: { status?: FindingReviewStatus; resolution_note?: string },
): Promise<QualityFinding> {
  return requestData<QualityFinding>({
    method: 'PATCH',
    url: API_ENDPOINTS.businesses.qualityFindingDetail(businessId, findingId),
    data: payload,
  });
}

export function getReconciliationSummary(
  businessId: string,
  signal?: AbortSignal,
): Promise<ReconciliationSummary> {
  return requestData<ReconciliationSummary>({
    method: 'GET',
    url: API_ENDPOINTS.businesses.reconciliationSummary(businessId),
    signal,
  });
}

export function runReconciliation(businessId: string): Promise<ReconciliationSummary> {
  return requestData<ReconciliationSummary>({
    method: 'POST',
    url: API_ENDPOINTS.businesses.reconciliationRun(businessId),
  });
}
