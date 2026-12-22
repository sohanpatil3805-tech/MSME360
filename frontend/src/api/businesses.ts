import { requestData } from './client';
import { API_ENDPOINTS } from './endpoints';
import type {
  Business,
  BusinessMembership,
  BusinessWritePayload,
  MembershipRole,
} from '../types/api';

export function listBusinesses(signal?: AbortSignal): Promise<Business[]> {
  return requestData<Business[]>({
    method: 'GET',
    url: API_ENDPOINTS.businesses.list,
    params: { page_size: 100 },
    signal,
  });
}

export function getBusiness(businessId: string, signal?: AbortSignal): Promise<Business> {
  return requestData<Business>({
    method: 'GET',
    url: API_ENDPOINTS.businesses.detail(businessId),
    signal,
  });
}

export function createBusiness(payload: BusinessWritePayload): Promise<Business> {
  return requestData<Business>({
    method: 'POST',
    url: API_ENDPOINTS.businesses.list,
    data: payload,
  });
}

export function updateBusiness(
  businessId: string,
  payload: Partial<BusinessWritePayload>,
): Promise<Business> {
  return requestData<Business>({
    method: 'PATCH',
    url: API_ENDPOINTS.businesses.detail(businessId),
    data: payload,
  });
}

export function listBusinessMembers(
  businessId: string,
  signal?: AbortSignal,
): Promise<BusinessMembership[]> {
  return requestData<BusinessMembership[]>({
    method: 'GET',
    url: API_ENDPOINTS.businesses.members(businessId),
    params: { page_size: 100 },
    signal,
  });
}

export function addBusinessMember(
  businessId: string,
  payload: { email: string; role: MembershipRole },
): Promise<BusinessMembership> {
  return requestData<BusinessMembership>({
    method: 'POST',
    url: API_ENDPOINTS.businesses.members(businessId),
    data: payload,
  });
}
