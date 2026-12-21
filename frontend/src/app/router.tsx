import { createBrowserRouter } from 'react-router-dom';
import { AppShell } from '../components/layout/AppShell';
import { ModuleBlueprintPage } from '../features/modules/ModuleBlueprintPage';
import { FoundationOverviewPage } from '../features/overview/FoundationOverviewPage';
import { SystemSettingsPage } from '../features/settings/SystemSettingsPage';

export const router = createBrowserRouter([
  {
    path: '/',
    element: <AppShell />,
    children: [
      { index: true, element: <FoundationOverviewPage /> },
      { path: 'modules/:slug', element: <ModuleBlueprintPage /> },
      { path: 'settings', element: <SystemSettingsPage /> },
      { path: '*', element: <FoundationOverviewPage /> },
    ],
  },
]);
