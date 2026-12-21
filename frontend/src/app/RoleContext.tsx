import React, { createContext, useContext, useMemo, useState } from 'react';
import type { UserRole } from '../types/roles';

interface RolePreviewContextValue {
  role: UserRole;
  setRole: (role: UserRole) => void;
}

const RolePreviewContext = createContext<RolePreviewContextValue | null>(null);

/**
 * UI-only role lens preview for Phase 1 architecture navigation.
 * Real authentication & server-side RBAC enforcement land in Phase 2.
 */
export function RolePreviewProvider({ children }: { children: React.ReactNode }) {
  const [role, setRole] = useState<UserRole>('MSME_OWNER');
  const value = useMemo(() => ({ role, setRole }), [role]);
  return <RolePreviewContext.Provider value={value}>{children}</RolePreviewContext.Provider>;
}

export function useRolePreview(): RolePreviewContextValue {
  const ctx = useContext(RolePreviewContext);
  if (!ctx) {
    throw new Error('useRolePreview must be used within a RolePreviewProvider');
  }
  return ctx;
}
