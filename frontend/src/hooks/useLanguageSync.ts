import { useCallback, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { changeAppLanguage } from '../i18n';
import type { SupportedLanguage } from '../types/api';
import { useAuth } from './useAuth';

export function useLanguageControl() {
  const { i18n } = useTranslation();
  const { user, isAuthenticated, updateProfile } = useAuth();
  const currentLanguage = ((i18n.language as SupportedLanguage) || 'en') as SupportedLanguage;

  // Sync UI language to user's DB-stored preferred_language upon login/restore.
  useEffect(() => {
    if (user?.preferred_language && user.preferred_language !== i18n.language) {
      changeAppLanguage(user.preferred_language);
    }
  }, [i18n.language, user?.preferred_language]);

  const setLanguage = useCallback(
    async (nextLang: SupportedLanguage) => {
      changeAppLanguage(nextLang);
      if (isAuthenticated && user && user.preferred_language !== nextLang) {
        try {
          await updateProfile({ preferred_language: nextLang });
        } catch {
          // Keep UI language responsive even if profile sync fails transiently.
        }
      }
    },
    [isAuthenticated, updateProfile, user],
  );

  return { currentLanguage, setLanguage };
}
