#!/usr/bin/env node
/**
 * Keep the Japanese seller disclosure honest about what we charge.
 *
 * 特定商取引法 requires the 販売価格 shown on /tokushoho to be the price
 * actually charged. That page restates every plan amount, the agency discount
 * bands and the extras range, in a different repository from the one that
 * decides them — tora-backend/src/config/pricing.js, which is the single
 * source of truth for Stripe, the app and the backend alike.
 *
 * The page keeps all of it in one constant, `PRICES`, written as plain JSON.
 * This script reads that constant and checks each amount WHERE IT STANDS: this
 * plan, this row, this column. Collecting the amounts into a bag and asking
 * whether each price is in the bag passes a page with the monthly and yearly
 * rows swapped, or the agent price in the member table — every number present,
 * every one of them wrong.
 *
 * Three things keep the constant from being a decoy. Where each part of it is
 * shown is part of the check (the member rows under the member heading, each
 * percentage on its own band). Every amount in the constant must be one this
 * script compared. And nothing outside the constant may be a price or a
 * percentage: an amount left behind after a change, or one that was never
 * meant to be published, is the same failure.
 *
 *   npm run check:prices
 *
 * It reads the sibling backend checkout when it is there and skips with a
 * notice when it is not, because Vercel builds this repo alone. The backend
 * runs it too (__tests__/tokushoho-prices-twin.test.js), so a price changed
 * there fails there, before anyone thinks of this page. It names itself in
 * TORA_BACKEND, because the checkout being tested is not always the sibling
 * (a worktree); a backend named that way and missing is a failure, not a skip.
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const BACKEND = path.resolve(process.env.TORA_BACKEND || path.join(__dirname, '../../tora-backend'));
const PRICING = path.join(BACKEND, 'src/config/pricing.js');
const PAGE = path.resolve(__dirname, '../src/app/tokushoho/page.tsx');

if (!fs.existsSync(PRICING)) {
  if (process.env.TORA_BACKEND) {
    console.error(`check:prices — TORA_BACKEND names ${BACKEND}, which has no src/config/pricing.js`);
    process.exit(1);
  }
  console.log(`check:prices — skipped, no sibling backend checkout at ${PRICING}`);
  process.exit(0);
}

const { MEMBER, AGENT, EXTRAS, AGENCY_COUPONS, CURRENCIES, toMinor, formatMoney } = require(PRICING);

const problems = [];
function fail() {
  console.error('check:prices — the seller disclosure does not match pricing.js:\n' + problems.map((p) => `  - ${p}`).join('\n'));
  console.error('\nFix src/app/tokushoho/page.tsx, or pricing.js if the page is right.');
  process.exit(1);
}

// Comments are not what a consumer reads, and they mention prices too. Only
// comments that open a line or a JSX `{/* */}` are removed: `/*` anywhere else
// may sit inside a string ("image/*") and would hide everything up to the next
// `*/` from this check.
const source = fs.readFileSync(PAGE, 'utf8')
  .replace(/^\s*\/\*[\s\S]*?\*\//gm, '')
  .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
  .replace(/^\s*\/\/.*$/gm, '');
const literal = /^const PRICES = (\{[\s\S]*?^\});$/m.exec(source);
let prices;
try { prices = JSON.parse(literal[1]); } catch {
  problems.push('no `const PRICES = { … };` written as plain JSON (double quotes, no trailing commas, no expressions) — this check reads the amounts from it');
  fail();
}
const markup = source.replace(literal[0], '');

const CURRENCY_OF = { '¥': 'JPY', '€': 'EUR', '$': 'USD', 日本円: 'JPY', ユーロ: 'EUR', 米ドル: 'USD' };
const PLANS = { member: { prices: MEMBER, heading: 'TORA Premium' }, agent: { prices: AGENT, heading: 'エージェント' } };
const INTERVALS = { 月額: 'monthly', 年額: 'yearly' };
// Thousands are grouped by three or not at all: `¥34,80` is not 3,480 yen.
const AMOUNT = /([¥€$])((?:[0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)(?:\.[0-9]+)?)/g;
const AMOUNT_ONLY = new RegExp(`^${AMOUNT.source}$`);

let compared = 0;
/** Is `text` exactly `minor` of `cur`, written as an amount? Counts what it is asked about. */
const says = (text, cur, minor) => {
  compared++;
  const m = AMOUNT_ONLY.exec(String(text).trim());
  return !!m && CURRENCY_OF[m[1]] === cur && toMinor(Number(m[2].replace(/,/g, '')), cur) === minor;
};

// ── Columns: everything below is positional, so without them nothing can be said
const columns = (Array.isArray(prices.columns) ? prices.columns : []).map((c) => CURRENCY_OF[c]);
if (columns.length !== CURRENCIES.length || CURRENCIES.some((c) => !columns.includes(c))) {
  problems.push(`PRICES.columns is not exactly one column per currency (${CURRENCIES.join(', ')})`);
  fail();
}

// ── The two plan tables: every cell against its own plan, interval and column
const shown = [...markup.matchAll(/<div className="mb-2 text-white">([^<]+)<\/div>\s*<PriceTable rows=\{PRICES\.(\w+)\} \/>/g)];
for (const [plan, { prices: want, heading }] of Object.entries(PLANS)) {
  const rows = Array.isArray(prices[plan]) ? prices[plan] : [];
  if (!rows.every(Array.isArray) || rows.map((r) => r[0]).join() !== Object.keys(INTERVALS).join()) {
    problems.push(`PRICES.${plan} is not exactly a 月額 row and a 年額 row`);
    continue;
  }
  for (const [label, ...cells] of rows) {
    if (cells.length !== columns.length) {
      problems.push(`${plan} ${INTERVALS[label]}: ${cells.length} amounts for ${columns.length} columns`);
      continue;
    }
    cells.forEach((cell, i) => {
      const amount = want[INTERVALS[label]].amount[columns[i]];
      if (!says(cell, columns[i], amount)) {
        problems.push(`${plan} ${INTERVALS[label]}, ${columns[i]} column: the page says "${cell}", pricing.js says ${formatMoney(amount, columns[i])}`);
      }
    });
  }
  const under = shown.filter(([, , key]) => key === plan).map(([, h]) => h);
  if (under.length !== 1 || !under[0].includes(heading)) {
    problems.push(`PRICES.${plan} must be shown once, under the "${heading}" heading — it is shown ${under.length ? `under ${under.map((h) => `"${h}"`).join(' and ')}` : 'nowhere this check can see'}`);
  }
}

// ── Extras: the page gives a range per column, so its two ends are the claim
const extras = Array.isArray(prices.extras) ? prices.extras : [];
if (extras.length !== columns.length || extras.some((range) => !Array.isArray(range) || range.length !== 2)) {
  problems.push(`PRICES.extras is not one [low, high] pair per column`);
} else {
  extras.forEach(([low, high], i) => {
    const all = Object.values(EXTRAS).map((e) => e.amount[columns[i]]);
    const [min, max] = [Math.min(...all), Math.max(...all)];
    // Both ends are asked, so both count as compared.
    if (![says(low, columns[i], min), says(high, columns[i], max)].every(Boolean)) {
      problems.push(`extras, ${columns[i]}: the page says ${low}〜${high}, pricing.js says ${formatMoney(min, columns[i])}〜${formatMoney(max, columns[i])}`);
    }
  });
}

// ── Agency bands: who gets which percentage, not merely that "10" and "20" appear
// A band is those two numbers and nothing else: a third field would be a
// figure this check never compared, one `{SMALL_AGENCY.x}` away from the page.
const bands = (list) => (Array.isArray(list) ? list : []).map((band) => band ?? {}).map(({ minAgents, percentOff, ...rest }) =>
  `${minAgents}+ agents ${percentOff}%${Object.keys(rest).length ? ` (and ${Object.keys(rest).join(', ')})` : ''}`).join(', ');
const wantBands = bands(Object.values(AGENCY_COUPONS).map(({ minAgents, percentOff }) => ({ minAgents, percentOff })).sort((a, b) => a.minAgents - b.minAgents));
if (bands(prices.agency) !== wantBands) problems.push(`agency bands: the page says ${bands(prices.agency) || 'nothing'}; pricing.js says ${wantBands}`);

// ── Where the rest of the constant is shown. Exact text on purpose: when the
// page is reworded this fails and asks to be updated, rather than agreeing
// with a sentence it no longer understands.
const WIRING = {
  columns: '{PRICES.columns.map((c) => (',
  extras: '追加オプション（{PRICES.extras.map(([low, high]) => `${low}〜${high}`).join("／")}）',
  agency: 'エージェントが{SMALL_AGENCY.minAgents}〜{LARGE_AGENCY.minAgents - 1}名の場合は各エージェントのプラン料金（月額・年額とも）から{SMALL_AGENCY.percentOff}%、{LARGE_AGENCY.minAgents}名以上の場合は{LARGE_AGENCY.percentOff}%を割り引きます。',
  'agency (the two bands by name)': 'const [SMALL_AGENCY, LARGE_AGENCY] = PRICES.agency;',
};
let rest = markup;
for (const [what, text] of Object.entries(WIRING)) {
  if (!markup.includes(text)) problems.push(`PRICES.${what} is no longer shown the way this check knows — update scripts/check-prices.js with the page`);
  rest = rest.replace(text, '');
}
for (const key of Object.keys(prices)) {
  if (!(key in PLANS) && !(key in WIRING)) problems.push(`PRICES.${key} is not something this check knows how to compare`);
}

// ── Nothing may be a price without having been compared: not in the constant
// (a field or a cell this script does not look at), not outside it. Outside,
// a bare currency symbol counts too — `€{anything}` is a price being built —
// and so do the full-width forms a Japanese page is likely to use (￥, ３,４８０円)
// and a currency code written before the number.
const inConstant = literal[1].match(AMOUNT)?.length ?? 0;
if (inConstant !== compared) problems.push(`PRICES holds ${inConstant} amounts and ${compared} were compared — one of them sits where this check does not look`);
const STRAY = /[¥€$￥＄][0-9０-９.,，]*|[0-9０-９][0-9０-９.,，]*\s*(?:[%％円]|ユーロ|ドル|EUR|USD|JPY)|(?:EUR|USD|JPY)\s*[0-9０-９]/g;
for (const [stray] of rest.matchAll(STRAY)) problems.push(`the page shows ${stray} outside PRICES`);

if (problems.length) fail();

// The comparison is with the file on disk, which is not necessarily what the
// backend has deployed.
let uncommitted = '';
try { uncommitted = execFileSync('git', ['-C', BACKEND, 'status', '--porcelain', 'src/config/pricing.js'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { /* not a git checkout: nothing to add */ }
console.log(`check:prices — /tokushoho matches pricing.js (${Object.keys(PLANS).length} plans x ${Object.keys(INTERVALS).length} intervals x ${columns.length} currencies in place, extras range, agency bands)`
  + (uncommitted ? '\n  note: tora-backend/src/config/pricing.js has uncommitted changes — this compared the working copy, not what is deployed' : ''));
