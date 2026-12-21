import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { listBusinesses } from '../api/businesses';
import { DEMO_BUSINESSES } from '../fixtures/demoData';
import type { Business } from '../types/api';
import { useAuth } from './useAuth';

const SELECTED_BIZ_KEY = 'msme360.selected_business_id';

interface BusinessContextValue {
  businesses: Business[];
  selectedBusiness: Business | null;
  selectedBusinessId: string | null;
  isLoading: boolean;
  error: Error | null;
  selectBusiness: (businessId: string) => void;
  refreshBusinesses: () => Promise<void>;
}

const BusinessContext = createContext<BusinessContextValue | null>(null);

function readStoredBusinessId(): string | null {
  try {
    return window.localStorage.getItem(SELECTED_BIZ_KEY);
  } catch {
    return null;
  }
}

function writeStoredBusinessId(id: string | null): void {
  try {
    if (id) {
      window.localStorage.setItem(SELECTED_BIZ_KEY, id);
    } else {
      window.localStorage.removeItem(SELECTED_BIZ_KEY);
    }
  } catch {
    // Ignore storage access errors.
  }
}

export function BusinessProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const { isAuthenticated, isDemoMode, user } = useAuth();
  const [selectedId, setSelectedId] = useState<string | null>(readStoredBusinessId);

  const businessesQuery = useQuery({
    queryKey: ['businesses', user?.id ?? 'anon', isDemoMode ? 'demo' : 'live'],
    queryFn: ({ signal }) => {
      if (isDemoMode) return Promise.resolve(DEMO_BUSINESSES);
      return listBusinesses(signal);
    },
    enabled: isAuthenticated,
    staleTime: 60_000,
  });

  const businesses = useMemo(
    () => (isAuthenticated ? businessesQuery.data ?? [] : []),
    [businessesQuery.data, isAuthenticated],
  );

  const selectedBusiness = useMemo(() => {
    if (!isAuthenticated || businesses.length === 0) return null;
    return businesses.find((b) => b.id === selectedId) ?? businesses[0];
  }, [businesses, isAuthenticated, selectedId]);

  useEffect(() => {
    if (!isAuthenticated) {
      writeStoredBusinessId(null);
      return;
    }
    if (businessesQuery.isSuccess) {
      writeStoredBusinessId(selectedBusiness?.id ?? null);
    }
  }, [businessesQuery.isSuccess, isAuthenticated, selectedBusiness?.id]);

  const selectBusiness = useCallback(
    (businessId: string) => {
      const currentActiveId = selectedBusiness?.id ?? null;
      if (businessId === currentActiveId) return;
      // Clear cached business-scoped queries from previous business so stale views never render.
      if (currentActiveId) {
        queryClient.removeQueries({ queryKey: ['business', currentActiveId] });
      }
      setSelectedId(businessId);
      writeStoredBusinessId(businessId);
    },
    [queryClient, selectedBusiness?.id],
  );

  const refreshBusinesses = useCallback(async () => {
    await businessesQuery.refetch();
  }, [businessesQuery]);

  const value = useMemo<BusinessContextValue>(
    () => ({
      businesses,
      selectedBusiness,
      selectedBusinessId: selectedBusiness?.id ?? null,
      isLoading: businessesQuery.isLoading,
      error: (businessesQuery.error as Error | null) ?? null,
      selectBusiness,
      refreshBusinesses,
    }),
    [
      businesses,
      businessesQuery.error,
      businessesQuery.isLoading,
      refreshBusinesses,
      selectBusiness,
      selectedBusiness,
    ],
  );

  return <BusinessContext.Provider value={value}>{children}</BusinessContext.Provider>;
}

export function useBusiness(): BusinessContextValue {
  const ctx = useContext(BusinessContext);
  if (!ctx) {
    throw new Error('useBusiness must be used within a BusinessProvider');
  }
  return ctx;
}
