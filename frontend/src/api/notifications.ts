import { apiClient } from './client';
import type { ApiSuccessEnvelope } from './types';
import type { PaginatedResult } from './financialData';
import type { NotificationItem, NotificationPreference } from '../types/api';

export async function listNotifications(
  params: { page?: number; page_size?: number; is_read?: boolean; business_id?: string } = {},
  signal?: AbortSignal,
): Promise<PaginatedResult<NotificationItem>> {
  const cleaned = Object.fromEntries(
    Object.entries(params)
      .filter(([, v]) => v !== undefined && v !== '')
      .map(([k, v]) => [k, typeof v === 'boolean' ? String(v) : v]),
  );
  const response = await apiClient.get<ApiSuccessEnvelope<NotificationItem[]>>(
    '/notifications/',
    { params: cleaned, signal },
  );
  return {
    items: response.data.data,
    pagination: response.data.meta.pagination ?? {
      count: response.data.data.length,
      page: 1,
      page_size: 25,
      total_pages: 1,
      next: null,
      previous: null,
    },
  };
}

export async function markNotificationRead(notificationId: string): Promise<NotificationItem> {
  const response = await apiClient.patch<ApiSuccessEnvelope<NotificationItem>>(
    `/notifications/${notificationId}/read/`,
  );
  return response.data.data;
}

export async function getNotificationPreferences(
  signal?: AbortSignal,
): Promise<NotificationPreference> {
  const response = await apiClient.get<ApiSuccessEnvelope<NotificationPreference>>(
    '/notifications/preferences/',
    { signal },
  );
  return response.data.data;
}

export async function updateNotificationPreferences(
  payload: Partial<Omit<NotificationPreference, 'id' | 'updated_at'>>,
): Promise<NotificationPreference> {
  const response = await apiClient.patch<ApiSuccessEnvelope<NotificationPreference>>(
    '/notifications/preferences/',
    payload,
  );
  return response.data.data;
}
