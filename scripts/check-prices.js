#!/usr/bin/env node
/**
 * Keep the Japanese seller disclosure honest about what we charge.
 *
 * 特定商取引法 requires the 販売価格 shown on /tokushoho to be the price
 * actually charged. That page restates every plan amount, the agency discount
 * bands and the extras range as literal text, in a different repository from
 * the one that decides them — tora-backend/src/config/pricing.js, which is the
 * single source of truth for Stripe, the app and the backend alike.
 *
 * Until now the only thing holding those two in agreement was a comment. A
 * price change made by following pricing.js's own note ("frontend mirror:
 * tora-app/src/utils/money.js") updates Stripe, the app and the backend and
 * leaves the legally required disclosure stating last month's price. This is
 * the one mirror where drift is not cosmetic.
 *
 *   npm run check:prices
 *
 * It reads the sibling backend checkout when it is there and skips with a
 * notice when it is not, because Vercel builds this repo alone.
 */
const fs = require('fs');
const path = require('path');

const PRICING = path.resolve(__dirname, '../../tora-backend/src/config/pricing.js');
const PAGE = path.resolve(__dirname, '../src/app/tokushoho/page.tsx');

if (!fs.existsSync(PRICING)) {
  console.log(`check:prices — skipped, no sibling backend checkout at ${PRICING}`);
  process.exit(0);
}

const { MEMBER, AGENT, EXTRAS, AGENCY_COUPONS, CURRENCIES, ZERO_DECIMAL } = require(PRICING);
const page = fs.readFileSync(PAGE, 'utf8');

const SYMBOL = { EUR: '€', JPY: '¥', USD: '$' };
const toMinor = (cur, text) => {
  const n = Number(text.replace(/,/g, ''));
  return ZERO_DECIMAL.has(cur) ? Math.round(n) : Math.round(n * 100);
};

/** Every amount written on the page, per currency, in Stripe's minor units. */
const onPage = Object.fromEntries(CURRENCIES.map((c) => [c, new Set()]));
for (const cur of CURRENCIES) {
  const re = new RegExp(`${SYMBOL[cur] === '$' ? '\\$' : SYMBOL[cur]}([0-9][0-9,]*(?:\\.[0-9]+)?)`, 'g');
  for (const m of page.matchAll(re)) onPage[cur].add(toMinor(cur, m[1]));
}

const problems = [];
const expect = (cur, amount, what) => {
  if (!onPage[cur].has(amount)) problems.push(`${what}: pricing.js says ${SYMBOL[cur]}${amount} (minor units) but the page does not show it`);
};

for (const [name, plan] of [['member monthly', MEMBER.monthly], ['member yearly', MEMBER.yearly],
  ['agent monthly', AGENT.monthly], ['agent yearly', AGENT.yearly]]) {
  for (const cur of CURRENCIES) expect(cur, plan.amount[cur], name);
}

// The page gives extras as a range, so only its ends have to appear.
for (const cur of CURRENCIES) {
  const all = Object.values(EXTRAS).map((e) => e.amount[cur]);
  expect(cur, Math.min(...all), 'cheapest extra');
  expect(cur, Math.max(...all), 'dearest extra');
}

for (const c of Object.values(AGENCY_COUPONS)) {
  if (!page.includes(`${c.percentOff}%`)) problems.push(`agency band: pricing.js says ${c.percentOff}% from ${c.minAgents} agents, the page does not say ${c.percentOff}%`);
  if (!page.includes(String(c.minAgents))) problems.push(`agency band: the page does not mention ${c.minAgents} agents`);
}

// An amount on the page that pricing.js does not know is the other half of the
// same failure: a price left behind after a change.
const known = new Set();
for (const plan of [MEMBER.monthly, MEMBER.yearly, AGENT.monthly, AGENT.yearly, ...Object.values(EXTRAS)]) {
  for (const cur of CURRENCIES) known.add(`${cur}:${plan.amount[cur]}`);
}
for (const cur of CURRENCIES) {
  for (const a of onPage[cur]) {
    if (!known.has(`${cur}:${a}`)) problems.push(`the page shows ${SYMBOL[cur]}${ZERO_DECIMAL.has(cur) ? a : (a / 100).toFixed(2)} and pricing.js has no such amount`);
  }
}

if (problems.length) {
  console.error('check:prices — the seller disclosure does not match pricing.js:\n' + problems.map((p) => `  - ${p}`).join('\n'));
  console.error('\nFix src/app/tokushoho/page.tsx, or pricing.js if the page is right.');
  process.exit(1);
}
console.log(`check:prices — /tokushoho matches pricing.js (4 plans x ${CURRENCIES.length} currencies, extras range, agency bands)`);
