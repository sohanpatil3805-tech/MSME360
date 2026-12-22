const GUEST_ONLY_PATHS = new Set(['/login', '/register']);

/**
 * Resolves a safe internal post-authentication redirect path.
 * Prevents open redirects to external origins and redirect loops back to auth pages.
 */
export function resolveSafeRedirect(state: unknown, fallback = '/'): string {
  const raw =
    state && typeof state === 'object' && 'from' in state
      ? (state as { from?: unknown }).from
      : null;

  if (typeof raw !== 'string') return fallback;
  const candidate = raw.trim();
  if (!candidate.startsWith('/') || candidate.startsWith('//')) return fallback;

  const pathname = candidate.split('?')[0]?.split('#')[0] ?? '';
  if (GUEST_ONLY_PATHS.has(pathname)) return fallback;

  return candidate;
}
