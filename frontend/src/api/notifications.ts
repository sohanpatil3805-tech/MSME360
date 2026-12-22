import { requestData, requestPaginated } from './client';
import { API_ENDPOINTS } from './endpoints';
import type { PaginatedResult } from './types';
import type { NotificationItem, NotificationPreference } from '../types/api';

export function listNotifications(
  params: { page?: number; page_size?: number; is_read?: boolean; business_id?: string } = {},
  signal?: AbortSignal,
): Promise<PaginatedResult<NotificationItem>> {
  return requestPaginated<NotificationItem>({
    method: 'GET',
    url: API_ENDPOINTS.notifications.list,
    params,
    signal,
  });
}

export function markNotificationRead(notificationId: string): Promise<NotificationItem> {
  return requestData<NotificationItem>({
    method: 'PATCH',
    url: API_ENDPOINTS.notifications.markRead(notificationId),
  });
}

export function getNotificationPreferences(
  signal?: AbortSignal,
): Promise<NotificationPreference> {
  return requestData<NotificationPreference>({
    method: 'GET',
    url: API_ENDPOINTS.notifications.preferences,
    signal,
  });
}

export function updateNotificationPreferences(
  payload: Partial<Omit<NotificationPreference, 'id' | 'updated_at'>>,
): Promise<NotificationPreference> {
  return requestData<NotificationPreference>({
    method: 'PATCH',
    url: API_ENDPOINTS.notifications.preferences,
    data: payload,
  });
}
