'use client';

import React, { createContext, useContext, useState, useEffect } from 'react';
import { usePathname } from 'next/navigation';
import EN_TRANSLATIONS from '@/translations/EN.json';
import { htmlLang } from '@/lib/langCode';

/** The site's languages, by picker code. CN is Simplified Chinese, TW Traditional. */
export const LANGUAGE_CODES = ['EN', 'ES', 'FR', 'IT', 'PT', 'JP', 'CN', 'TW', 'KR'] as const;
export type LanguageCode = (typeof LANGUAGE_CODES)[number];

interface LanguageContextType {
  language: LanguageCode;
  setLanguage: (lang: LanguageCode) => void;
  t: (key: string) => string;
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<LanguageCode>('EN');
  // English is imported statically, not fetched, so it is already here on the
  // very first render — on the server too. With an empty initial map `t()`
  // returned the key itself, so every page was prerendered as a wall of
  // `home_why_lead`-style identifiers: that is what crawlers and link previews
  // read, and what a visitor saw for a frame before the catalog arrived.
  // The other seven are still loaded on demand by the effect below.
  const [translations, setTranslations] = useState<Record<string, string>>(EN_TRANSLATIONS);

  // Load translations when language changes
  useEffect(() => {
    if (language === 'EN') {
      setTranslations(EN_TRANSLATIONS);
      return;
    }
    // English now applies synchronously, so a slow catalog must not land after
    // the visitor has already switched away from it: pick JP on a bad
    // connection, go back to EN before the chunk arrives, and without this
    // guard the late answer would leave Japanese text on a page that says EN.
    let cancelled = false;
    async function loadTranslations() {
      try {
        const trans = await import(`@/translations/${language}.json`);
        if (!cancelled) setTranslations(trans.default);
      } catch (error) {
        console.error(`Failed to load translations for ${language}:`, error);
        // Fall back to English, which is already in memory. Only the other
        // seven reach this branch: EN returned above.
        if (!cancelled) setTranslations(EN_TRANSLATIONS);
      }
    }

    loadTranslations();
    return () => { cancelled = true; };
  }, [language]);

  // Load saved language preference on mount. This effect must run BEFORE the
  // save effect below: effects fire in declaration order, and with the save
  // effect first the initial 'EN' overwrote the stored choice on every page
  // load, so the site forgot the visitor's language on refresh/navigation.
  // ACCEPTANCE CRITERIA (storage guard)
  //   L1. Both accesses are wrapped. This provider wraps EVERY page, so an
  //       unguarded throw here took the whole site down — not just the apply
  //       form — for anyone whose browser blocks storage (Safari private
  //       browsing, "block all cookies", some privacy extensions). Found while
  //       verifying that an application still submits with storage disabled.
  //   L2. Behaviour is unchanged when storage works: same read, same write,
  //       same ordering. The guard only turns a crash into a quiet fallback.
  //   L3. With storage unavailable the site simply defaults to EN and does not
  //       remember the choice between pages, which is the correct degradation.
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    try {
      const saved = localStorage.getItem('tora-language') as LanguageCode;
      if (saved && LANGUAGE_CODES.includes(saved)) {
        setLanguageState(saved);
      }
    } catch {
      /* L3: storage blocked — keep the default language */
    }
    setHydrated(true);
  }, []);

  // Save language preference to localStorage (only after the saved value has
  // been read, so the default never clobbers it).
  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem('tora-language', language);
    } catch {
      /* L3: storage blocked — the choice just will not persist */
    }
  }, [language, hydrated]);

  // <html lang> follows the site language, except on a page that sets its own
  // (usePageLang: /founding/<lang>, public profiles). Re-checked on every
  // navigation, so leaving such a page hands the attribute back.
  const pathname = usePathname();
  useEffect(() => {
    const el = document.documentElement;
    if (!el.dataset.pageLang) el.lang = htmlLang(language);
  }, [language, pathname]);

  const setLanguage = (lang: LanguageCode) => {
    setLanguageState(lang);
  };

  // Translation function
  const t = (key: string): string => {
    return translations[key] || key;
  };

  return (
    <LanguageContext.Provider value={{ language, setLanguage, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return context;
}

/** For a page whose language is its own, not the site picker's: sets <html lang> while mounted. */
export function usePageLang(code: string) {
  useEffect(() => {
    const el = document.documentElement;
    el.lang = htmlLang(code);
    el.dataset.pageLang = code;
    return () => { delete el.dataset.pageLang; };
  }, [code]);
}
