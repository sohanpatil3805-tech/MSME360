import { apiClient } from './client';
import type { ApiSuccessEnvelope } from './types';
import type {
  Business,
  BusinessMembership,
  BusinessWritePayload,
  MembershipRole,
} from '../types/api';

export async function listBusinesses(signal?: AbortSignal): Promise<Business[]> {
  const response = await apiClient.get<ApiSuccessEnvelope<Business[]>>('/businesses/', {
    params: { page_size: 100 },
    signal,
  });
  return response.data.data;
}

export async function getBusiness(businessId: string, signal?: AbortSignal): Promise<Business> {
  const response = await apiClient.get<ApiSuccessEnvelope<Business>>(
    `/businesses/${businessId}/`,
    { signal },
  );
  return response.data.data;
}

export async function createBusiness(payload: BusinessWritePayload): Promise<Business> {
  const response = await apiClient.post<ApiSuccessEnvelope<Business>>('/businesses/', payload);
  return response.data.data;
}

export async function updateBusiness(
  businessId: string,
  payload: Partial<BusinessWritePayload>,
): Promise<Business> {
  const response = await apiClient.patch<ApiSuccessEnvelope<Business>>(
    `/businesses/${businessId}/`,
    payload,
  );
  return response.data.data;
}

export async function listBusinessMembers(
  businessId: string,
  signal?: AbortSignal,
): Promise<BusinessMembership[]> {
  const response = await apiClient.get<ApiSuccessEnvelope<BusinessMembership[]>>(
    `/businesses/${businessId}/members/`,
    { params: { page_size: 100 }, signal },
  );
  return response.data.data;
}

export async function addBusinessMember(
  businessId: string,
  payload: { email: string; role: MembershipRole },
): Promise<BusinessMembership> {
  const response = await apiClient.post<ApiSuccessEnvelope<BusinessMembership>>(
    `/businesses/${businessId}/members/`,
    payload,
  );
  return response.data.data;
}
