import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  fetchCurrentUser,
  loginAccount,
  logoutAccount,
  refreshAuthToken,
  registerAccount,
  updateCurrentUser,
} from '../api/auth';
import { configureApiClient } from '../api/client';
import { isNormalizedApiError } from '../api/types';
import { DEMO_USER, isDemoModeConfigEnabled } from '../fixtures/demoData';
import type {
  AuthTokens,
  LoginPayload,
  RegisterPayload,
  UpdateProfilePayload,
  UserProfile,
} from '../types/api';

const REFRESH_STORAGE_KEY = 'msme360.refresh_token';
const SESSION_EXPIRED_MESSAGE = 'Your session has expired. Please sign in again.';

function isExpiredAuthError(err: unknown): boolean {
  return isNormalizedApiError(err) && (err.status === 401 || err.status === 400);
}
const DEMO_SESSION_KEY = 'msme360.demo_active';

interface AuthContextValue {
  user: UserProfile | null;
  isAuthenticated: boolean;
  isInitializing: boolean;
  isDemoMode: boolean;
  demoModeAvailable: boolean;
  sessionExpiredMessage: string | null;
  login: (payload: LoginPayload) => Promise<UserProfile>;
  register: (payload: RegisterPayload) => Promise<UserProfile>;
  logout: () => Promise<void>;
  updateProfile: (payload: UpdateProfilePayload) => Promise<UserProfile>;
  enterDemoMode: () => void;
  clearSessionMessage: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function readStoredRefresh(): string | null {
  try {
    return window.sessionStorage.getItem(REFRESH_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeStoredRefresh(token: string | null): void {
  try {
    if (token) {
      window.sessionStorage.setItem(REFRESH_STORAGE_KEY, token);
    } else {
      window.sessionStorage.removeItem(REFRESH_STORAGE_KEY);
    }
  } catch {
    // Ignore storage access restrictions.
  }
}

function readDemoActive(): boolean {
  if (!isDemoModeConfigEnabled()) return false;
  try {
    return window.sessionStorage.getItem(DEMO_SESSION_KEY) === 'true';
  } catch {
    return false;
  }
}

function writeDemoActive(active: boolean): void {
  try {
    if (active) {
      window.sessionStorage.setItem(DEMO_SESSION_KEY, 'true');
    } else {
      window.sessionStorage.removeItem(DEMO_SESSION_KEY);
    }
  } catch {
    // Ignore storage access restrictions.
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const demoModeAvailable = isDemoModeConfigEnabled();
  const accessTokenRef = useRef<string | null>(null);
  const refreshTokenRef = useRef<string | null>(readStoredRefresh());
  const inflightRefreshRef = useRef<Promise<string | null> | null>(null);

  const [isDemoMode, setIsDemoMode] = useState<boolean>(readDemoActive);
  const [user, setUser] = useState<UserProfile | null>(() => (readDemoActive() ? DEMO_USER : null));
  const [isInitializing, setIsInitializing] = useState<boolean>(() => {
    if (readDemoActive()) return false;
    return Boolean(readStoredRefresh());
  });
  const [sessionExpiredMessage, setSessionExpiredMessage] = useState<string | null>(null);

  const clearAuthState = useCallback(
    (expiredMsg: string | null = null) => {
      accessTokenRef.current = null;
      refreshTokenRef.current = null;
      writeStoredRefresh(null);
      writeDemoActive(false);
      setIsDemoMode(false);
      setUser(null);
      setSessionExpiredMessage(expiredMsg);
      queryClient.clear();
    },
    [queryClient],
  );

  const applyTokens = useCallback((tokens: AuthTokens) => {
    accessTokenRef.current = tokens.access;
    if (tokens.refresh) {
      refreshTokenRef.current = tokens.refresh;
      writeStoredRefresh(tokens.refresh);
    }
  }, []);

  const handleRefreshToken = useCallback(async (): Promise<string | null> => {
    if (inflightRefreshRef.current) {
      return inflightRefreshRef.current;
    }
    const currentRefresh = refreshTokenRef.current;
    if (!currentRefresh) return null;

    const refreshPromise = refreshAuthToken(currentRefresh)
      .then((nextTokens) => {
        applyTokens(nextTokens);
        return nextTokens.access;
      })
      .finally(() => {
        inflightRefreshRef.current = null;
      });

    inflightRefreshRef.current = refreshPromise;
    return refreshPromise;
  }, [applyTokens]);

  useEffect(() => {
    configureApiClient({
      getAccessToken: () => accessTokenRef.current,
      onRefreshToken: handleRefreshToken,
      onSessionExpired: () => clearAuthState(SESSION_EXPIRED_MESSAGE),
    });
    return () => {
      configureApiClient({
        getAccessToken: () => null,
        onRefreshToken: null,
        onSessionExpired: null,
      });
    };
  }, [clearAuthState, handleRefreshToken]);

  // Restore valid session on initial mount if a refresh token exists in sessionStorage.
  useEffect(() => {
    if (isDemoMode || !refreshTokenRef.current) {
      setIsInitializing(false);
      return;
    }

    const controller = new AbortController();
    (async () => {
      try {
        const nextAccess = await handleRefreshToken();
        if (controller.signal.aborted) return;
        if (!nextAccess) {
          clearAuthState();
          return;
        }
        const profile = await fetchCurrentUser(controller.signal);
        if (controller.signal.aborted) return;
        setUser(profile);
      } catch (err) {
        if (!controller.signal.aborted) {
          clearAuthState(isExpiredAuthError(err) ? SESSION_EXPIRED_MESSAGE : null);
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsInitializing(false);
        }
      }
    })();

    return () => controller.abort();
  }, [clearAuthState, handleRefreshToken, isDemoMode]);

  const login = useCallback(
    async (payload: LoginPayload): Promise<UserProfile> => {
      writeDemoActive(false);
      setIsDemoMode(false);
      setSessionExpiredMessage(null);
      const session = await loginAccount(payload);
      applyTokens(session.tokens);
      setUser(session.user);
      queryClient.clear();
      return session.user;
    },
    [applyTokens, queryClient],
  );

  const register = useCallback(
    async (payload: RegisterPayload): Promise<UserProfile> => {
      writeDemoActive(false);
      setIsDemoMode(false);
      setSessionExpiredMessage(null);
      const session = await registerAccount(payload);
      applyTokens(session.tokens);
      setUser(session.user);
      queryClient.clear();
      return session.user;
    },
    [applyTokens, queryClient],
  );

  const logout = useCallback(async (): Promise<void> => {
    const refresh = refreshTokenRef.current;
    if (!isDemoMode && refresh) {
      try {
        await logoutAccount(refresh);
      } catch {
        // Always clear local session even if token was already expired/blacklisted.
      }
    }
    clearAuthState(null);
  }, [clearAuthState, isDemoMode]);

  const updateProfile = useCallback(
    async (payload: UpdateProfilePayload): Promise<UserProfile> => {
      if (isDemoMode) {
        const updated: UserProfile = {
          ...DEMO_USER,
          ...(user ?? {}),
          ...payload,
          full_name: `${payload.first_name ?? user?.first_name ?? DEMO_USER.first_name} ${payload.last_name ?? user?.last_name ?? DEMO_USER.last_name}`.trim(),
          updated_at: new Date().toISOString(),
        };
        setUser(updated);
        return updated;
      }
      const updated = await updateCurrentUser(payload);
      setUser(updated);
      return updated;
    },
    [isDemoMode, user],
  );

  const enterDemoMode = useCallback(() => {
    if (!demoModeAvailable) return;
    accessTokenRef.current = null;
    refreshTokenRef.current = null;
    writeStoredRefresh(null);
    writeDemoActive(true);
    setSessionExpiredMessage(null);
    setIsDemoMode(true);
    setUser(DEMO_USER);
    queryClient.clear();
  }, [demoModeAvailable, queryClient]);

  const clearSessionMessage = useCallback(() => setSessionExpiredMessage(null), []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isAuthenticated: Boolean(user),
      isInitializing,
      isDemoMode,
      demoModeAvailable,
      sessionExpiredMessage,
      login,
      register,
      logout,
      updateProfile,
      enterDemoMode,
      clearSessionMessage,
    }),
    [
      clearSessionMessage,
      demoModeAvailable,
      enterDemoMode,
      isDemoMode,
      isInitializing,
      login,
      logout,
      register,
      sessionExpiredMessage,
      updateProfile,
      user,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
