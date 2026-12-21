import type { ReactNode } from 'react';
import { I18nProvider } from '../i18n';
import { RolePreviewProvider } from './RoleContext';

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <I18nProvider>
      <RolePreviewProvider>{children}</RolePreviewProvider>
    </I18nProvider>
  );
}
