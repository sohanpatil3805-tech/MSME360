import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as authApi from '../api/auth';
import * as businessApi from '../api/businesses';
import * as financialDataApi from '../api/financialData';
import * as invoicesApi from '../api/invoices';
import * as notificationsApi from '../api/notifications';
import { appRoutes } from '../app/router';
import { ROUTES, getBreadcrumbs } from '../app/routes';
import { DEMO_BUSINESSES, DEMO_USER } from '../fixtures/demoData';
import { AuthProvider } from '../hooks/useAuth';
import { BusinessProvider } from '../hooks/useBusiness';
import { changeAppLanguage } from '../i18n';

function renderAppAt(initialPath: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const memoryRouter = createMemoryRouter(appRoutes, {
    initialEntries: [initialPath],
  });

  const view = render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BusinessProvider>
          <RouterProvider router={memoryRouter} />
        </BusinessProvider>
      </AuthProvider>
    </QueryClientProvider>,
  );

  return { ...view, memoryRouter, queryClient };
}

function mockAuthenticatedSession() {
  window.sessionStorage.setItem('msme360.refresh_token', 'valid-refresh');
  vi.spyOn(authApi, 'refreshAuthToken').mockResolvedValue({
    access: 'access-1',
    refresh: 'refresh-2',
  });
  vi.spyOn(authApi, 'fetchCurrentUser').mockResolvedValue(DEMO_USER);
  vi.spyOn(businessApi, 'listBusinesses').mockResolvedValue(DEMO_BUSINESSES);
  vi.spyOn(notificationsApi, 'listNotifications').mockResolvedValue({
    items: [],
    pagination: { count: 0, page: 1, page_size: 25, total_pages: 1, next: null, previous: null },
  });
  vi.spyOn(financialDataApi, 'listTransactions').mockResolvedValue({
    items: [],
    pagination: { count: 0, page: 1, page_size: 25, total_pages: 1, next: null, previous: null },
  });
  vi.spyOn(financialDataApi, 'listInventoryItems').mockResolvedValue({
    items: [],
    pagination: { count: 0, page: 1, page_size: 25, total_pages: 1, next: null, previous: null },
  });
  vi.spyOn(financialDataApi, 'listLoans').mockResolvedValue({
    items: [],
    pagination: { count: 0, page: 1, page_size: 25, total_pages: 1, next: null, previous: null },
  });
  vi.spyOn(invoicesApi, 'listCustomers').mockResolvedValue([]);
  vi.spyOn(invoicesApi, 'listSuppliers').mockResolvedValue([]);
  vi.spyOn(invoicesApi, 'listInvoices').mockResolvedValue({
    items: [],
    pagination: { count: 0, page: 1, page_size: 25, total_pages: 1, next: null, previous: null },
  });
}

beforeEach(() => {
  vi.restoreAllMocks();
  window.sessionStorage.clear();
  window.localStorage.clear();
  changeAppLanguage('en');
});

describe('Phase 4: Public layout and authentication routes', () => {
  it('renders PublicLayout on /login without duplicating headers', async () => {
    renderAppAt(ROUTES.LOGIN);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /sign in to msme360/i })).toBeInTheDocument();
    });
    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getAllByLabelText(/interface language/i)).toHaveLength(1);
    expect(screen.queryByRole('navigation', { name: /main navigation/i })).not.toBeInTheDocument();
  });

  it('renders PublicLayout on /register', async () => {
    renderAppAt(ROUTES.REGISTER);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /create your msme360 account/i })).toBeInTheDocument();
    });
    expect(screen.getByRole('banner')).toBeInTheDocument();
  });
});

describe('Phase 4: Application shell, navigation, breadcrumbs, and 404 handling', () => {
  it('renders AppShell with Sidebar groups, Header, Breadcrumbs, and Dashboard at /dashboard', async () => {
    mockAuthenticatedSession();
    renderAppAt(ROUTES.DASHBOARD);

    await waitFor(() => {
      expect(screen.getByRole('navigation', { name: /main navigation/i })).toBeInTheDocument();
    });

    const nav = screen.getByRole('navigation', { name: /main navigation/i });
    expect(within(nav).getByText('Overview')).toBeInTheDocument();
    expect(within(nav).getByText('Business Management')).toBeInTheDocument();
    expect(within(nav).getByText('Financial Intelligence')).toBeInTheDocument();
    expect(within(nav).getByText('Account')).toBeInTheDocument();

    const dashboardLink = within(nav).getByRole('link', { name: /dashboard/i });
    expect(dashboardLink.className).toContain('bg-brand');

    expect(screen.getByRole('button', { name: /user account menu/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /notifications/i })).toBeInTheDocument();
  });

  it('navigates between sidebar routes without full reload and updates active state and breadcrumbs', async () => {
    mockAuthenticatedSession();
    const { memoryRouter } = renderAppAt(ROUTES.DASHBOARD);

    await waitFor(() => {
      expect(screen.getByRole('navigation', { name: /main navigation/i })).toBeInTheDocument();
    });

    const nav = screen.getByRole('navigation', { name: /main navigation/i });
    await userEvent.click(within(nav).getByRole('link', { name: /^transactions$/i }));

    await waitFor(() => {
      expect(memoryRouter.state.location.pathname).toBe(ROUTES.TRANSACTIONS);
    });

    const txLink = within(nav).getByRole('link', { name: /^transactions$/i });
    expect(txLink.className).toContain('bg-brand');

    const breadcrumb = screen.getByRole('navigation', { name: /breadcrumb/i });
    expect(within(breadcrumb).getByText('Dashboard')).toBeInTheDocument();
    expect(within(breadcrumb).getByText('Transactions')).toBeInTheDocument();

    await userEvent.click(within(nav).getByRole('link', { name: /credit passport/i }));
    await waitFor(() => {
      expect(memoryRouter.state.location.pathname).toBe(ROUTES.CREDIT_PASSPORT);
      expect(
        screen.getByRole('heading', { name: /^explainable credit passport$/i }),
      ).toBeInTheDocument();
    });

    await userEvent.click(within(nav).getByRole('link', { name: /business onboarding/i }));
    await waitFor(() => {
      expect(memoryRouter.state.location.pathname).toBe(ROUTES.ONBOARDING);
      expect(
        screen.getByRole('heading', { name: /register your msme business profile/i }),
      ).toBeInTheDocument();
    });
  });

  it('renders NotFoundPage for unknown authenticated routes', async () => {
    mockAuthenticatedSession();
    renderAppAt('/some-nonexistent-phase4-route');

    await waitFor(() => {
      expect(screen.getByText(/404/i)).toBeInTheDocument();
      expect(screen.getByText(/we could not find that msme360 route/i)).toBeInTheDocument();
    });
    expect(screen.getByRole('link', { name: /go to dashboard/i })).toBeInTheDocument();
  });

  it('supports mobile drawer open/close and desktop sidebar collapse', async () => {
    mockAuthenticatedSession();
    renderAppAt(ROUTES.DASHBOARD);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /open navigation menu/i })).toBeInTheDocument();
    });

    // Open mobile drawer
    await userEvent.click(screen.getByRole('button', { name: /open navigation menu/i }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toBeInTheDocument();

    // Navigate from mobile drawer closes it
    await userEvent.click(within(dialog).getByRole('link', { name: /^invoices$/i }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    // Collapse desktop sidebar
    const collapseBtn = screen.getByRole('button', { name: /collapse sidebar/i });
    await userEvent.click(collapseBtn);
    expect(screen.getByRole('button', { name: /expand sidebar/i })).toBeInTheDocument();
  });

  it('computes hierarchical breadcrumbs from centralized route metadata', () => {
    expect(getBreadcrumbs(ROUTES.DASHBOARD)).toHaveLength(1);
    const txCrumbs = getBreadcrumbs(ROUTES.TRANSACTIONS);
    expect(txCrumbs).toHaveLength(2);
    expect(txCrumbs[0].to).toBe(ROUTES.DASHBOARD);
    expect(txCrumbs[1].to).toBe(ROUTES.TRANSACTIONS);
    expect(txCrumbs[1].isCurrent).toBe(true);
  });
});
