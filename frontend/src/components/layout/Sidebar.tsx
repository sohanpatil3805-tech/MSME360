import {
  Activity,
  ArrowLeftRight,
  Bell,
  Boxes,
  Building2,
  ChevronLeft,
  ChevronRight,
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
  Users,
  X,
} from 'lucide-react';
import type { ComponentType } from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink } from 'react-router-dom';
import { cn } from '../../lib/cn';

interface NavItem {
  to: string;
  labelKey: string;
  icon: ComponentType<{ className?: string }>;
  comingSoon?: boolean;
  end?: boolean;
}

interface NavGroup {
  titleKey: string;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    titleKey: 'nav.groups.workspace',
    items: [
      { to: '/', labelKey: 'nav.overview', icon: LayoutDashboard, end: true },
      { to: '/business-profile', labelKey: 'nav.businessProfile', icon: Building2 },
    ],
  },
  {
    titleKey: 'nav.groups.intelligence',
    items: [
      { to: '/intelligence/financial-health', labelKey: 'nav.financialHealth', icon: HeartPulse, comingSoon: true },
      { to: '/intelligence/cash-flow', labelKey: 'nav.cashFlow', icon: TrendingUp, comingSoon: true },
      { to: '/intelligence/credit-passport', labelKey: 'nav.creditPassport', icon: ShieldCheck, comingSoon: true },
      { to: '/intelligence/cashflow-rescue', labelKey: 'nav.cashflowRescue', icon: LifeBuoy, comingSoon: true },
      { to: '/intelligence/stress-radar', labelKey: 'nav.stressRadar', icon: Radar, comingSoon: true },
      { to: '/intelligence/digital-twin', labelKey: 'nav.digitalTwin', icon: Cpu, comingSoon: true },
      { to: '/intelligence/lender-investigation', labelKey: 'nav.lenderInvestigation', icon: SearchCheck, comingSoon: true },
    ],
  },
  {
    titleKey: 'nav.groups.records',
    items: [
      { to: '/transactions', labelKey: 'nav.transactions', icon: ArrowLeftRight },
      { to: '/invoices', labelKey: 'nav.invoices', icon: FileText },
      { to: '/counterparties', labelKey: 'nav.counterparties', icon: Users },
      { to: '/inventory', labelKey: 'nav.inventory', icon: Boxes },
      { to: '/loans', labelKey: 'nav.loans', icon: Landmark },
      { to: '/data-sources', labelKey: 'nav.dataSources', icon: Database },
    ],
  },
  {
    titleKey: 'nav.groups.account',
    items: [
      { to: '/notifications', labelKey: 'nav.notifications', icon: Bell },
      { to: '/settings', labelKey: 'nav.settings', icon: Settings },
    ],
  },
];

interface SidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  onNavigate?: () => void;
  isMobileDrawer?: boolean;
  onCloseMobile?: () => void;
}

export function Sidebar({
  collapsed,
  onToggleCollapse,
  onNavigate,
  isMobileDrawer = false,
  onCloseMobile,
}: SidebarProps) {
  const { t } = useTranslation();

  return (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-ink">
      {/* Brand Header */}
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-sidebar-border px-4">
        <NavLink
          to="/"
          onClick={onNavigate}
          className="flex min-w-0 items-center gap-2.5"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand text-white shadow-xs">
            <Activity className="h-5 w-5" />
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <div className="truncate text-sm font-bold tracking-tight text-white">
                {t('app.name')}
              </div>
              <div className="truncate text-[10px] text-sidebar-muted">FinTech Intelligence</div>
            </div>
          )}
        </NavLink>

        {isMobileDrawer ? (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label={t('nav.closeMenu')}
            className="rounded-lg p-1.5 text-sidebar-muted hover:bg-sidebar-surface hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? t('nav.expandSidebar') : t('nav.collapseSidebar')}
            title={collapsed ? t('nav.expandSidebar') : t('nav.collapseSidebar')}
            className="hidden rounded-lg p-1.5 text-sidebar-muted hover:bg-sidebar-surface hover:text-white lg:inline-flex"
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        )}
      </div>

      {/* Navigation Groups */}
      <nav className="flex-1 space-y-5 overflow-y-auto px-2.5 py-4" aria-label="Main navigation">
        {NAV_GROUPS.map((group) => (
          <div key={group.titleKey}>
            {!collapsed && (
              <div className="mb-1.5 px-2.5 text-[10px] font-semibold tracking-wider text-sidebar-muted uppercase">
                {t(group.titleKey)}
              </div>
            )}
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    onClick={onNavigate}
                    title={collapsed ? t(item.labelKey) : undefined}
                    className={({ isActive }) =>
                      cn(
                        'flex min-h-9 items-center gap-2.5 rounded-lg px-2.5 text-xs font-medium transition-colors',
                        collapsed && 'justify-center px-0',
                        isActive
                          ? 'bg-brand text-white'
                          : 'text-sidebar-ink/85 hover:bg-sidebar-surface hover:text-white',
                      )
                    }
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    {!collapsed && (
                      <>
                        <span className="min-w-0 flex-1 truncate">{t(item.labelKey)}</span>
                        {item.comingSoon && (
                          <span className="rounded bg-sidebar-surface px-1.5 py-0.5 text-[9px] font-semibold tracking-wide text-sidebar-muted uppercase">
                            {t('nav.comingSoon')}
                          </span>
                        )}
                      </>
                    )}
                  </NavLink>
                );
              })}
            </div>
          </div>
        ))}
      </nav>
    </div>
  );
}
