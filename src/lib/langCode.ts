/**
 * The app's language codes for TORA emails (en ja zh zh-Hant ko es fr it pt).
 * Kept apart from emailCopy so client code can use it without bundling the
 * catalogs. 'zh' is Simplified Chinese, 'zh-Hant' Traditional (Taiwan, Hong Kong).
 */
import type { LanguageCode } from '@/contexts/LanguageContext';

const LANGS = ['en', 'ja', 'zh', 'zh-Hant', 'ko', 'es', 'fr', 'it', 'pt'] as const;
export type EmailLang = (typeof LANGS)[number];
const isEmailLang = (s: string): s is EmailLang => (LANGS as readonly string[]).includes(s);

// Each site picker code (JP/CN/TW/KR… are not ISO) with its app language and
// its <html lang>, which picks the CJK glyphs and the screen-reader voice.
// The one table every direction is read from: a site language added without
// a row fails the build.
const SITE: Record<LanguageCode, { app: EmailLang; html: string }> = {
  EN: { app: 'en', html: 'en' }, ES: { app: 'es', html: 'es' }, FR: { app: 'fr', html: 'fr' },
  IT: { app: 'it', html: 'it' }, PT: { app: 'pt', html: 'pt-BR' }, JP: { app: 'ja', html: 'ja' },
  CN: { app: 'zh', html: 'zh-Hans' }, TW: { app: 'zh-Hant', html: 'zh-Hant' }, KR: { app: 'ko', html: 'ko' },
};
const siteRow = (code: string) => SITE[code.trim().toUpperCase() as LanguageCode];

// Traditional Chinese locales from apps and browsers: zh-TW / zh-HK / zh-MO /
// zh-Hant(-*), underscore forms included (iOS zh_Hant_TW, Android
// zh_TW_#Hant): not \b, since '_' is a word character.
const TRADITIONAL_TAG = /^zh[-_](tw|hk|mo|hant)(?![a-z0-9])/i;

/** A site code (JP, TW…), an app code (ja, zh-Hant) or a locale (ja-JP, zh_Hant_TW) → app code; unknown → 'en'. */
export function normLang(lang?: string | null): EmailLang {
  const raw = String(lang || '');
  const site = siteRow(raw);
  if (site) return site.app;
  if (TRADITIONAL_TAG.test(raw)) return 'zh-Hant';
  const l = raw.slice(0, 2).toLowerCase();
  return isEmailLang(l) ? l : 'en';
}

/**
 * A browser's language tag → the site language that serves it, or undefined.
 * Tags only, never site codes: a bare 'tw' here is Twi, not Traditional Chinese.
 */
export function siteCodeFromTag(tag: string): LanguageCode | undefined {
  if (TRADITIONAL_TAG.test(tag)) return 'TW';
  const l = tag.slice(0, 2).toLowerCase();
  return (Object.keys(SITE) as LanguageCode[]).find((code) => SITE[code].app === l);
}

export const htmlLang = (code: string) => siteRow(code)?.html ?? 'en';
