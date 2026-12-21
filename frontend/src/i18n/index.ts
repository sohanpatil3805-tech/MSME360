import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { configureApiClient } from '../api/client';
import type { SupportedLanguage } from '../types/api';
import en from './locales/en/translation.json';
import hi from './locales/hi/translation.json';
import mr from './locales/mr/translation.json';

export const LANGUAGE_OPTIONS: { code: SupportedLanguage; nativeLabel: string; englishLabel: string }[] = [
  { code: 'en', nativeLabel: 'English', englishLabel: 'English' },
  { code: 'mr', nativeLabel: 'मराठी', englishLabel: 'Marathi' },
  { code: 'hi', nativeLabel: 'हिन्दी', englishLabel: 'Hindi' },
];

const STORAGE_KEY = 'msme360.language';

export function resolveInitialLanguage(): SupportedLanguage {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'en' || saved === 'mr' || saved === 'hi') return saved;
  } catch {
    // Ignore storage read errors.
  }
  const envDefault = import.meta.env.VITE_DEFAULT_LANGUAGE;
  if (envDefault === 'mr' || envDefault === 'hi') return envDefault;
  return 'en';
}

if (!i18n.isInitialized) {
  const initialLng = resolveInitialLanguage();
  void i18n.use(initReactI18next).init({
    resources: {
      en: { translation: en },
      mr: { translation: mr },
      hi: { translation: hi },
    },
    lng: initialLng,
    fallbackLng: 'en',
    interpolation: {
      escapeValue: false,
    },
  });

  if (typeof document !== 'undefined') {
    document.documentElement.lang = initialLng;
  }
  configureApiClient({ getLanguage: () => i18n.language || 'en' });
}

export function changeAppLanguage(lang: SupportedLanguage): void {
  void i18n.changeLanguage(lang);
  if (typeof document !== 'undefined') {
    document.documentElement.lang = lang;
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    // Ignore storage write errors.
  }
  configureApiClient({ getLanguage: () => lang });
}

export default i18n;
