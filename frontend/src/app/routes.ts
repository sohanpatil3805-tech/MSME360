import {
  ArrowLeftRight,
  Bell,
  Boxes,
  Building2,
  Cpu,
  Database,
  FileText,
  HeartPulse,
  Landmark,
  LayoutDashboard,
  LifeBuoy,
  Radar,
  SearchCheck,
  Settings,
  ShieldCheck,
  TrendingUp,
  Truck,
  UserCheck,
  Users,
} from 'lucide-react';
import type { ComponentType } from 'react';

/**
 * Centralized MSME360 route paths.
 * Keep all route definitions here so navigation, breadcrumbs, and router config
 * stay synchronized across development phases.
 */
export const ROUTES = {
  // Public routes
  HOME: '/',
  LOGIN: '/login',
  REGISTER: '/register',

  // Business onboarding & profile
  ONBOARDING: '/onboarding',
  BUSINESS_PROFILE: '/business-profile',

  // Core application routes
  DASHBOARD: '/dashboard',
  TRANSACTIONS: '/transactions',
  INVOICES: '/invoices',
  CUSTOMERS: '/customers',
  SUPPLIERS: '/suppliers',
  COUNTERPARTIES: '/counterparties',
  INVENTORY: '/inventory',
  LOANS: '/loans',
  DATA_SOURCES: '/data-sources',
  DATA_QUALITY: '/data-quality',

  // Financial intelligence routes
  CASHFLOW: '/cashflow',
  ANALYTICS: '/analytics',
  CREDIT_PASSPORT: '/credit-passport',
  INTELLIGENCE_FINANCIAL_HEALTH: '/intelligence/financial-health',
  INTELLIGENCE_CASH_FLOW: '/intelligence/cash-flow',
  INTELLIGENCE_CREDIT_PASSPORT: '/intelligence/credit-passport',
  INTELLIGENCE_CASHFLOW_RESCUE: '/intelligence/cashflow-rescue',
  INTELLIGENCE_STRESS_RADAR: '/intelligence/stress-radar',
  INTELLIGENCE_DIGITAL_TWIN: '/intelligence/digital-twin',
  INTELLIGENCE_LENDER_INVESTIGATION: '/intelligence/lender-investigation',

  // Account routes
  NOTIFICATIONS: '/notifications',
  SETTINGS: '/settings',
} as const;

export type RoutePath = (typeof ROUTES)[keyof typeof ROUTES];

export type RouteAccess = 'public' | 'protected';

export interface RouteMetadata {
  path: RoutePath;
  labelKey: string;
  fallbackLabel: string;
  access: RouteAccess;
  parentPath?: RoutePath;
}

export const ROUTE_META: RouteMetadata[] = [
  { path: ROUTES.HOME, labelKey: 'nav.dashboard', fallbackLabel: 'Dashboard', access: 'protected' },
  { path: ROUTES.LOGIN, labelKey: 'auth.signIn', fallbackLabel: 'Sign in', access: 'public' },
  { path: ROUTES.REGISTER, labelKey: 'auth.createAccount', fallbackLabel: 'Create account', access: 'public' },

  { path: ROUTES.DASHBOARD, labelKey: 'nav.dashboard', fallbackLabel: 'Dashboard', access: 'protected' },
  { path: ROUTES.ONBOARDING, labelKey: 'nav.onboarding', fallbackLabel: 'Business Onboarding', access: 'protected', parentPath: ROUTES.DASHBOARD },
  { path: ROUTES.BUSINESS_PROFILE, labelKey: 'nav.businessProfile', fallbackLabel: 'Business Profile', access: 'protected', parentPath: ROUTES.DASHBOARD },

  { path: ROUTES.TRANSACTIONS, labelKey: 'nav.transactions', fallbackLabel: 'Transactions', access: 'protected', parentPath: ROUTES.DASHBOARD },
  { path: ROUTES.INVOICES, labelKey: 'nav.invoices', fallbackLabel: 'Invoices', access: 'protected', parentPath: ROUTES.DASHBOARD },
  { path: ROUTES.CUSTOMERS, labelKey: 'nav.customers', fallbackLabel: 'Customers', access: 'protected', parentPath: ROUTES.DASHBOARD },
  { path: ROUTES.SUPPLIERS, labelKey: 'nav.suppliers', fallbackLabel: 'Suppliers', access: 'protected', parentPath: ROUTES.DASHBOARD },
  { path: ROUTES.COUNTERPARTIES, labelKey: 'nav.counterparties', fallbackLabel: 'Customers & Suppliers', access: 'protected', parentPath: ROUTES.DASHBOARD },
  { path: ROUTES.INVENTORY, labelKey: 'nav.inventory', fallbackLabel: 'Inventory', access: 'protected', parentPath: ROUTES.DASHBOARD },
  { path: ROUTES.LOANS, labelKey: 'nav.loans', fallbackLabel: 'Loans & Liabilities', access: 'protected', parentPath: ROUTES.DASHBOARD },
  { path: ROUTES.DATA_SOURCES, labelKey: 'nav.dataSources', fallbackLabel: 'Data Sources', access: 'protected', parentPath: ROUTES.DASHBOARD },
  { path: ROUTES.DATA_QUALITY, labelKey: 'nav.dataQuality', fallbackLabel: 'Data Quality', access: 'protected', parentPath: ROUTES.DASHBOARD },

  { path: ROUTES.CASHFLOW, labelKey: 'nav.cashFlow', fallbackLabel: 'Cash Flow', access: 'protected', parentPath: ROUTES.DASHBOARD },
  { path: ROUTES.ANALYTICS, labelKey: 'nav.analytics', fallbackLabel: 'Analytics & Forecast', access: 'protected', parentPath: ROUTES.DASHBOARD },
  { path: ROUTES.CREDIT_PASSPORT, labelKey: 'nav.creditPassport', fallbackLabel: 'Credit Passport', access: 'protected', parentPath: ROUTES.DASHBOARD },
  { path: ROUTES.INTELLIGENCE_FINANCIAL_HEALTH, labelKey: 'nav.financialHealth', fallbackLabel: 'Financial Health', access: 'protected', parentPath: ROUTES.DASHBOARD },
  { path: ROUTES.INTELLIGENCE_CASH_FLOW, labelKey: 'nav.cashFlow', fallbackLabel: 'Cash Flow', access: 'protected', parentPath: ROUTES.DASHBOARD },
  { path: ROUTES.INTELLIGENCE_CREDIT_PASSPORT, labelKey: 'nav.creditPassport', fallbackLabel: 'Credit Passport', access: 'protected', parentPath: ROUTES.DASHBOARD },
  { path: ROUTES.INTELLIGENCE_CASHFLOW_RESCUE, labelKey: 'nav.cashflowRescue', fallbackLabel: 'Cashflow Rescue', access: 'protected', parentPath: ROUTES.DASHBOARD },
  { path: ROUTES.INTELLIGENCE_STRESS_RADAR, labelKey: 'nav.stressRadar', fallbackLabel: 'Business Stress Radar', access: 'protected', parentPath: ROUTES.DASHBOARD },
  { path: ROUTES.INTELLIGENCE_DIGITAL_TWIN, labelKey: 'nav.digitalTwin', fallbackLabel: 'Digital Twin', access: 'protected', parentPath: ROUTES.DASHBOARD },
  { path: ROUTES.INTELLIGENCE_LENDER_INVESTIGATION, labelKey: 'nav.lenderInvestigation', fallbackLabel: 'Lender Investigation', access: 'protected', parentPath: ROUTES.DASHBOARD },

  { path: ROUTES.NOTIFICATIONS, labelKey: 'nav.notifications', fallbackLabel: 'Notifications', access: 'protected', parentPath: ROUTES.DASHBOARD },
  { path: ROUTES.SETTINGS, labelKey: 'nav.settings', fallbackLabel: 'Settings', access: 'protected', parentPath: ROUTES.DASHBOARD },
];

const ROUTE_META_MAP = new Map<string, RouteMetadata>(
  ROUTE_META.map((meta) => [meta.path, meta]),
);

export function getRouteMeta(pathname: string): RouteMetadata | undefined {
  return ROUTE_META_MAP.get(pathname);
}

export interface BreadcrumbItem {
  labelKey: string;
  fallbackLabel: string;
  to: string;
  isCurrent: boolean;
}

/**
 * Resolves hierarchical breadcrumbs for the current pathname using ROUTE_META.
 */
export function getBreadcrumbs(pathname: string): BreadcrumbItem[] {
  const current = getRouteMeta(pathname);
  if (!current) {
    return [];
  }

  const trail: RouteMetadata[] = [];
  const visited = new Set<string>();
  let cursor: RouteMetadata | undefined = current;

  while (cursor && !visited.has(cursor.path)) {
    visited.add(cursor.path);
    trail.unshift(cursor);
    cursor = cursor.parentPath ? ROUTE_META_MAP.get(cursor.parentPath) : undefined;
  }

  return trail.map((item, idx) => ({
    labelKey: item.labelKey,
    fallbackLabel: item.fallbackLabel,
    to: item.path,
    isCurrent: idx === trail.length - 1,
  }));
}

export interface NavItem {
  to: RoutePath;
  labelKey: string;
  icon: ComponentType<{ className?: string }>;
  comingSoon?: boolean;
  end?: boolean;
  matchPaths?: RoutePath[];
}

export interface NavGroup {
  id: string;
  titleKey: string;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    id: 'overview',
    titleKey: 'nav.groups.overview',
    items: [
      {
        to: ROUTES.DASHBOARD,
        labelKey: 'nav.dashboard',
        icon: LayoutDashboard,
        matchPaths: [ROUTES.HOME, ROUTES.DASHBOARD],
      },
      { to: ROUTES.ONBOARDING, labelKey: 'nav.onboarding', icon: Building2 },
    ],
  },
  {
    id: 'business-management',
    titleKey: 'nav.groups.business',
    items: [
      { to: ROUTES.TRANSACTIONS, labelKey: 'nav.transactions', icon: ArrowLeftRight },
      { to: ROUTES.INVOICES, labelKey: 'nav.invoices', icon: FileText },
      { to: ROUTES.CUSTOMERS, labelKey: 'nav.customers', icon: UserCheck },
      { to: ROUTES.SUPPLIERS, labelKey: 'nav.suppliers', icon: Truck },
      { to: ROUTES.COUNTERPARTIES, labelKey: 'nav.counterparties', icon: Users },
      { to: ROUTES.INVENTORY, labelKey: 'nav.inventory', icon: Boxes },
      { to: ROUTES.LOANS, labelKey: 'nav.loans', icon: Landmark },
      { to: ROUTES.DATA_SOURCES, labelKey: 'nav.dataSources', icon: Database },
      { to: ROUTES.DATA_QUALITY, labelKey: 'nav.dataQuality', icon: ShieldCheck },
      { to: ROUTES.BUSINESS_PROFILE, labelKey: 'nav.businessProfile', icon: Building2 },
    ],
  },
  {
    id: 'financial-intelligence',
    titleKey: 'nav.groups.intelligence',
    items: [
      {
        to: ROUTES.CASHFLOW,
        labelKey: 'nav.cashFlow',
        icon: TrendingUp,
        matchPaths: [ROUTES.CASHFLOW, ROUTES.INTELLIGENCE_CASH_FLOW],
      },
      {
        to: ROUTES.ANALYTICS,
        labelKey: 'nav.analytics',
        icon: TrendingUp,
      },
      {
        to: ROUTES.CREDIT_PASSPORT,
        labelKey: 'nav.creditPassport',
        icon: ShieldCheck,
        comingSoon: true,
        matchPaths: [ROUTES.CREDIT_PASSPORT, ROUTES.INTELLIGENCE_CREDIT_PASSPORT],
      },
      { to: ROUTES.INTELLIGENCE_FINANCIAL_HEALTH, labelKey: 'nav.financialHealth', icon: HeartPulse, comingSoon: true },
      { to: ROUTES.INTELLIGENCE_CASHFLOW_RESCUE, labelKey: 'nav.cashflowRescue', icon: LifeBuoy, comingSoon: true },
      { to: ROUTES.INTELLIGENCE_STRESS_RADAR, labelKey: 'nav.stressRadar', icon: Radar, comingSoon: true },
      { to: ROUTES.INTELLIGENCE_DIGITAL_TWIN, labelKey: 'nav.digitalTwin', icon: Cpu, comingSoon: true },
      { to: ROUTES.INTELLIGENCE_LENDER_INVESTIGATION, labelKey: 'nav.lenderInvestigation', icon: SearchCheck, comingSoon: true },
    ],
  },
  {
    id: 'account',
    titleKey: 'nav.groups.account',
    items: [
      { to: ROUTES.NOTIFICATIONS, labelKey: 'nav.notifications', icon: Bell },
      { to: ROUTES.SETTINGS, labelKey: 'nav.settings', icon: Settings },
    ],
  },
];
