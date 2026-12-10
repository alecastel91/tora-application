/**
 * The app's language codes for TORA emails (en ja zh zh-Hant ko es fr it pt).
 * Kept apart from emailCopy so client code can use it without bundling the
 * catalogs. 'zh' is Simplified Chinese, 'zh-Hant' Traditional (Taiwan, Hong Kong).
 */
export type EmailLang = 'en' | 'ja' | 'zh' | 'zh-Hant' | 'ko' | 'es' | 'fr' | 'it' | 'pt';
const LANGS: EmailLang[] = ['en', 'ja', 'zh', 'zh-Hant', 'ko', 'es', 'fr', 'it', 'pt'];
// The site's picker codes (JP/CN/KR…) map onto the app's; TW is matched whole below.
const ALIAS: Record<string, EmailLang> = { jp: 'ja', cn: 'zh', kr: 'ko' };
// Traditional Chinese from apps and browsers: zh-TW / zh-HK / zh-MO /
// zh-Hant(-*), underscore forms included (iOS zh_Hant_TW, Android
// zh_TW_#Hant): not \b, since '_' is a word character. A bare 'tw' is Twi.
const TRADITIONAL_TAG = /^zh[-_](tw|hk|mo|hant)(?![a-z0-9])/i;
export const isTraditionalTag = (tag: string) => TRADITIONAL_TAG.test(tag);

export function normLang(lang?: string | null): EmailLang {
  const raw = String(lang || '').toLowerCase();
  // The site's own TW code, or a Traditional tag, before the two-letter cut turns it into 'zh'.
  if (raw === 'tw' || isTraditionalTag(raw)) return 'zh-Hant';
  const l = raw.slice(0, 2);
  const code = ALIAS[l] || l;
  return (LANGS as string[]).includes(code) ? (code as EmailLang) : 'en';
}

// The site's picker codes as <html lang> values, so the browser picks the
// right CJK glyphs and screen readers the right voice.
const HTML_LANG: Record<string, string> = {
  EN: 'en', ES: 'es', FR: 'fr', IT: 'it', PT: 'pt-BR', JP: 'ja', CN: 'zh-Hans', TW: 'zh-Hant', KR: 'ko',
};
export const htmlLang = (code: string) => HTML_LANG[code.toUpperCase()] ?? 'en';
