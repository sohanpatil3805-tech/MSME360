import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { configureApiClient } from '../api/client';
import en from './locales/en.json';
import hi from './locales/hi.json';
import mr from './locales/mr.json';

export type SupportedLanguage = 'en' | 'mr' | 'hi';

export const LANGUAGE_OPTIONS: { code: SupportedLanguage; nativeLabel: string; englishLabel: string }[] = [
  { code: 'en', nativeLabel: 'English', englishLabel: 'English' },
  { code: 'mr', nativeLabel: 'मराठी', englishLabel: 'Marathi' },
  { code: 'hi', nativeLabel: 'हिन्दी', englishLabel: 'Hindi' },
];

type TranslationDictionary = typeof en;

const BUNDLES: Record<SupportedLanguage, TranslationDictionary> = {
  en,
  mr,
  hi,
};

const STORAGE_KEY = 'msme360.language';

function resolveInitialLanguage(): SupportedLanguage {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'en' || saved === 'mr' || saved === 'hi') return saved;
  } catch {
    // Ignore storage access errors (e.g. private browsing restrictions).
  }
  const envDefault = import.meta.env.VITE_DEFAULT_LANGUAGE;
  if (envDefault === 'mr' || envDefault === 'hi') return envDefault;
  return 'en';
}

function getNestedValue(obj: unknown, path: string): string {
  const parts = path.split('.');
  let current: unknown = obj;
  for (const part of parts) {
    if (current && typeof current === 'object' && part in (current as Record<string, unknown>)) {
      current = (current as Record<string, unknown>)[part];
    } else {
      return path;
    }
  }
  return typeof current === 'string' ? current : path;
}

interface I18nContextValue {
  language: SupportedLanguage;
  setLanguage: (lang: SupportedLanguage) => void;
  t: (key: string) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<SupportedLanguage>(resolveInitialLanguage);

  const setLanguage = useCallback((lang: SupportedLanguage) => {
    setLanguageState(lang);
    try {
      window.localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      // Ignore storage write errors.
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = language;
    configureApiClient({ getLanguage: () => language });
  }, [language]);

  const t = useCallback(
    (key: string): string => {
      const value = getNestedValue(BUNDLES[language], key);
      if (value !== key) return value;
      return getNestedValue(BUNDLES.en, key);
    },
    [language],
  );

  const contextValue = useMemo(
    () => ({ language, setLanguage, t }),
    [language, setLanguage, t],
  );

  return <I18nContext.Provider value={contextValue}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error('useI18n must be used within an I18nProvider');
  }
  return ctx;
}
