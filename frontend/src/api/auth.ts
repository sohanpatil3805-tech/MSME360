import { requestData } from './client';
import { API_ENDPOINTS } from './endpoints';
import type {
  AuthSessionData,
  AuthTokens,
  LoginPayload,
  RegisterPayload,
  UpdateProfilePayload,
  UserProfile,
} from '../types/api';

export function registerAccount(payload: RegisterPayload): Promise<AuthSessionData> {
  return requestData<AuthSessionData>({
    method: 'POST',
    url: API_ENDPOINTS.auth.register,
    data: payload,
  });
}

export function loginAccount(payload: LoginPayload): Promise<AuthSessionData> {
  return requestData<AuthSessionData>({
    method: 'POST',
    url: API_ENDPOINTS.auth.login,
    data: payload,
  });
}

export function refreshAuthToken(refresh: string): Promise<AuthTokens> {
  return requestData<AuthTokens>({
    method: 'POST',
    url: API_ENDPOINTS.auth.tokenRefresh,
    data: { refresh },
  });
}

export async function logoutAccount(refresh: string): Promise<void> {
  await requestData<unknown>({
    method: 'POST',
    url: API_ENDPOINTS.auth.logout,
    data: { refresh },
  });
}

export function fetchCurrentUser(signal?: AbortSignal): Promise<UserProfile> {
  return requestData<UserProfile>({
    method: 'GET',
    url: API_ENDPOINTS.auth.me,
    signal,
  });
}

export function updateCurrentUser(payload: UpdateProfilePayload): Promise<UserProfile> {
  return requestData<UserProfile>({
    method: 'PATCH',
    url: API_ENDPOINTS.auth.me,
    data: payload,
  });
}
