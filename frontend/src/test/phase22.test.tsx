import { matchRoutes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { appRoutes } from '../app/router';
import { NAV_GROUPS, ROUTES } from '../app/routes';
import en from '../i18n/locales/en/translation.json';
import hi from '../i18n/locales/hi/translation.json';
import mr from '../i18n/locales/mr/translation.json';

const items = NAV_GROUPS.flatMap((group) => group.items);

describe('Phase 22: navigation', () => {
  it('opens a real page for every menu item', () => {
    for (const item of items) {
      const match = matchRoutes(appRoutes, item.to)?.at(-1);
      expect(match?.route.path, item.to).not.toBe('*');
      expect(item.comingSoon, item.to).toBeUndefined();
    }
  });

  it('has no page twice and shows the Growth Advisor', () => {
    const paths = items.map((item) => item.to);
    expect(new Set(paths).size).toBe(paths.length);
    expect(paths).toContain(ROUTES.INTELLIGENCE_GROWTH_ADVISOR);
  });

  it('has a menu name in every language', () => {
    for (const item of items) {
      const key = item.labelKey.replace('nav.', '');
      for (const texts of [en, hi, mr]) {
        expect((texts.nav as Record<string, unknown>)[key], key).toBeTruthy();
      }
    }
  });
});
