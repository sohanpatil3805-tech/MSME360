import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { resolveSafeRedirect } from '../../utils/authRedirect';
import { LoadingSkeleton } from '../ui/LoadingSkeleton';

/**
 * Prevents authenticated users from seeing guest-only routes (/login, /register)
 * and waits for initial session hydration to avoid auth form flashes on reload.
 */
export function GuestOnlyRoute() {
  const { isAuthenticated, isInitializing } = useAuth();
  const location = useLocation();

  if (isInitializing) {
    return (
      <div className="mx-auto w-full max-w-md rounded-xl border border-border bg-surface p-6 shadow-sm">
        <p className="mb-3 text-sm font-semibold text-ink">Restoring MSME360 session…</p>
        <LoadingSkeleton lines={4} />
      </div>
    );
  }

  if (isAuthenticated) {
    return <Navigate to={resolveSafeRedirect(location.state)} replace />;
  }

  return <Outlet />;
}
