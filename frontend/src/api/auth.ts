import { apiClient } from './client';
import type { ApiSuccessEnvelope } from './types';
import type {
  AuthSessionData,
  AuthTokens,
  LoginPayload,
  RegisterPayload,
  UpdateProfilePayload,
  UserProfile,
} from '../types/api';

export async function registerAccount(payload: RegisterPayload): Promise<AuthSessionData> {
  const response = await apiClient.post<ApiSuccessEnvelope<AuthSessionData>>(
    '/auth/register/',
    payload,
  );
  return response.data.data;
}

export async function loginAccount(payload: LoginPayload): Promise<AuthSessionData> {
  const response = await apiClient.post<ApiSuccessEnvelope<AuthSessionData>>(
    '/auth/login/',
    payload,
  );
  return response.data.data;
}

export async function refreshAuthToken(refresh: string): Promise<AuthTokens> {
  const response = await apiClient.post<ApiSuccessEnvelope<AuthTokens>>(
    '/auth/token/refresh/',
    { refresh },
  );
  return response.data.data;
}

export async function logoutAccount(refresh: string): Promise<void> {
  await apiClient.post('/auth/logout/', { refresh });
}

export async function fetchCurrentUser(signal?: AbortSignal): Promise<UserProfile> {
  const response = await apiClient.get<ApiSuccessEnvelope<UserProfile>>('/auth/me/', { signal });
  return response.data.data;
}

export async function updateCurrentUser(payload: UpdateProfilePayload): Promise<UserProfile> {
  const response = await apiClient.patch<ApiSuccessEnvelope<UserProfile>>('/auth/me/', payload);
  return response.data.data;
}
