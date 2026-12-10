/**
 * The app's language codes for TORA emails (en ja zh zh-Hant ko es fr it pt).
 * Kept apart from emailCopy so client code can use it without bundling the
 * catalogs. 'zh' is Simplified Chinese, 'zh-Hant' Traditional (Taiwan, Hong Kong).
 */
export type EmailLang = 'en' | 'ja' | 'zh' | 'zh-Hant' | 'ko' | 'es' | 'fr' | 'it' | 'pt';
const LANGS: EmailLang[] = ['en', 'ja', 'zh', 'zh-Hant', 'ko', 'es', 'fr', 'it', 'pt'];
// The site's picker codes (JP/CN/KR…) map onto the app's; TW is matched whole below.
const ALIAS: Record<string, EmailLang> = { jp: 'ja', cn: 'zh', kr: 'ko' };
// Traditional Chinese, before the two-letter cut turns it into 'zh': the
// site's TW, and zh-TW / zh-HK / zh-MO / zh-Hant(-*) from apps and browsers,
// underscore forms included (iOS zh_Hant_TW, Android zh_TW_#Hant): not \b,
// since '_' is a word character.
const TRADITIONAL = /^(tw$|zh[-_](tw|hk|mo|hant)(?![a-z0-9]))/;

export function normLang(lang?: string | null): EmailLang {
  const raw = String(lang || '').toLowerCase();
  if (TRADITIONAL.test(raw)) return 'zh-Hant';
  const l = raw.slice(0, 2);
  const code = ALIAS[l] || l;
  return (LANGS as string[]).includes(code) ? (code as EmailLang) : 'en';
}
