import Link from "next/link";
import { TopNav, BottomNav, PageBrand } from "@/components/ui/PageNav";
import { AnimatedTitle } from "@/components/ui/AnimatedTitle";

/**
 * 特定商取引法に基づく表記 — the seller disclosure Japanese law requires of any
 * business selling to consumers at a distance, and which Stripe expects on the
 * site before live charges.
 *
 * Japanese only, by design: it is a Japanese-law notice addressed to Japanese
 * consumers, so it is NOT wired into the 8-language catalog. The content block
 * carries lang="ja" so browsers treat it as Japanese (and offer to translate
 * it) instead of reading it as mislabelled English.
 *
 * Commercial terms come first; the business details sit at the end. Prices
 * mirror tora-backend/src/config/pricing.js — update both together; the build
 * and the pre-commit hook compare them (scripts/check-prices.js).
 *
 * Trimmed to the legal minimum for a 個人事業主: the Consumer Affairs Agency
 * lets an individual seller withhold the address from the page as long as it
 * undertakes to disclose it without delay on request, which is what the 所在地
 * row now says. The seller's NAME cannot be withheld and is shown plainly. The
 * phone is kept visible although it could also be withheld. The street address
 * must not reappear anywhere — not in markup, metadata or a comment.
 *
 * Deliberately not in the site chrome: reachable from the Terms page, the
 * footer legal row, and the subscription screen in the app (tora-app App.js),
 * where the purchase is actually made. noindex keeps it out of search results;
 * the law asks that consumers can read the disclosure, not that search engines
 * can.
 */

const sg = { fontFamily: "var(--font-space-grotesk), sans-serif" } as React.CSSProperties;

/**
 * Every amount this page states. scripts/check-prices.js reads this constant
 * as JSON and compares it with tora-backend's pricing.js, so it stays plain
 * JSON: double quotes, no trailing commas, no expressions. An amount written
 * anywhere else on the page fails that check.
 */
const PRICES = {
    "columns": ["日本円", "ユーロ", "米ドル"],
    "member": [["月額", "¥3,480", "€19.90", "$22.90"], ["年額", "¥34,800", "€199.90", "$229.90"]],
    "agent": [["月額", "¥7,980", "€49", "$56.90"], ["年額", "¥79,800", "€490", "$569"]],
    "extras": [["¥350", "¥2,080"], ["€2", "€12"], ["$2.49", "$13.90"]],
    "agency": [{ "minAgents": 5, "percentOff": 10 }, { "minAgents": 10, "percentOff": 20 }]
};
const [SMALL_AGENCY, LARGE_AGENCY] = PRICES.agency;

function PriceTable({ rows }: { rows: string[][] }) {
    return (
        <div className="overflow-x-auto">
            <table className="w-full max-w-md border-collapse text-left text-[13px] md:text-base">
                <thead>
                    <tr className="text-white/45">
                        {/* Empty corner above the 月額 / 年額 label column. */}
                        <th className="whitespace-nowrap py-1 pr-3 font-normal md:pr-4" />
                        {PRICES.columns.map((c) => (
                            <th key={c} className="py-1 pr-3 font-normal last:pr-0 md:pr-4">{c}</th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {rows.map((r) => (
                        <tr key={r[0]}>
                            <td className="whitespace-nowrap py-1 pr-3 text-white/60 md:pr-4">{r[0]}</td>
                            {r.slice(1).map((v, i) => (
                                <td key={i} className="py-1 pr-3 last:pr-0 md:pr-4">{v}</td>
                            ))}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

const ROWS: { term: string; body: React.ReactNode }[] = [
    {
        term: "販売URL",
        body: <a href="https://app.torahub.io" className="text-infrared hover:underline">https://app.torahub.io</a>,
    },
    {
        term: "販売価格",
        body: (
            <div className="space-y-5">
                <div>
                    <div className="mb-2 text-white">TORA Premium（アーティスト／プロモーター／ヴェニュー）</div>
                    <PriceTable rows={PRICES.member} />
                </div>

                <div>
                    <div className="mb-2 text-white">エージェントプラン</div>
                    <PriceTable rows={PRICES.agent} />
                    <p className="mt-2 text-sm text-white/45">
                        エージェント1名につき定額、担当アーティスト数は無制限。プランなしの場合、有効なアーティストは1名まで無料（その他のアーティストはプラン再開まで休止中となり、削除されません）。
                        エージェンシー割引（お申し込み制）：同一エージェンシーのエージェントが{SMALL_AGENCY.minAgents}〜{LARGE_AGENCY.minAgents - 1}名の場合は各エージェントのプラン料金（月額・年額とも）から{SMALL_AGENCY.percentOff}%、{LARGE_AGENCY.minAgents}名以上の場合は{LARGE_AGENCY.percentOff}%を割り引きます。
                    </p>
                </div>

                <p className="text-sm text-white/45">
                    表示価格は消費税等を含む総額です。お支払い時にこれ以外の税金が加算されることはありません。いずれのプランも、年額は月額12か月分より割安です。
                    ご請求通貨は、初回お申し込み時にご登録国に応じて日本円・ユーロ・米ドルのいずれかに決定され、以降変更されません。
                    このほか、一部の機能について単発でご購入いただける追加オプション（{PRICES.extras.map(([low, high]) => `${low}〜${high}`).join("／")}）がございます。
                    以上は当方がウェブで販売する価格です。TORA の iPhone アプリ内でのご購入は App Store のアプリ内課金によるお支払いとなり、お客様の Apple アカウントの国または地域の通貨で、Apple の手数料を含む価格が課金されます。各プランの価格は App Store の画面に表示されます。
                </p>
            </div>
        ),
    },
    {
        term: "商品代金以外の必要料金",
        body: "本サービスのご利用に必要なインターネット接続料金および通信料金はお客様のご負担となります。これ以外に当方が申し受ける費用はありません。",
    },
    { term: "支払方法", body: "ウェブでのご購入はクレジットカード決済（決済代行事業者：Stripe）。TORA の iPhone アプリ内でのご購入は App Store のアプリ内課金となり、Apple が決済を行います。" },
    { term: "支払時期", body: "初回のお支払いは、お申し込み画面に表示される日付に発生します（無料期間が適用される場合は、その終了日が初回のお支払い日となり、それまで課金は発生しません）。以降は各更新日に自動的に課金されます。App Store のアプリ内課金の場合は、App Store の購入確認画面に表示される日付に初回のお支払いが発生し、以降は各更新日に Apple を通じて課金されます。" },
    { term: "役務の提供時期", body: "決済の確認後、直ちにご利用いただけます。" },
    {
        term: "返品・キャンセルについて",
        body: "本サービスはデジタルコンテンツの提供であるため、提供開始後の返金は法令に定めがある場合を除き承っておりません。お客様はアプリ内の設定からいつでも解約でき、解約後もお支払い済みの期間が終了するまで引き続きご利用いただけます。App Store のアプリ内課金でご購入いただいた場合、解約および返金のお手続きは Apple が行います。解約は iPhone の「設定」>（お名前）>「サブスクリプション」から、返金のご請求は reportaproblem.apple.com からお手続きください。",
    },
    {
        term: "動作環境",
        body: "Google Chrome、Safari、Microsoft Edge、Mozilla Firefox の各最新版、および TORA の iPhone アプリ。Android をお使いの場合は上記ブラウザからご利用いただけます。",
    },
    { term: "事業者名", body: "TORA（屋号）／ Alessandro Castelbuono" },
    {
        term: "所在地",
        body: (
            <>
                ご請求があれば遅滞なく開示いたします。support@torahub.io までご連絡ください。
                <span className="mt-1 block text-sm text-white/45">
                    Disclosed without delay on request — write to support@torahub.io.
                </span>
            </>
        ),
    },
    { term: "電話番号", body: "+81 70-2030-2095" },
    {
        term: "メールアドレス",
        body: <a href="mailto:support@torahub.io" className="text-infrared hover:underline">support@torahub.io</a>,
    },
];

export default function Tokushoho() {
    return (
        <main className="min-h-screen bg-black">
            <TopNav />
            <div className="mx-auto max-w-4xl space-y-12 px-8 pb-20 pt-32">
                <div className="space-y-4 text-center">
                    <AnimatedTitle>特定商取引法に基づく表記</AnimatedTitle>
                    <p className="text-sm uppercase tracking-widest text-white/40" style={{ fontFamily: "var(--font-supreme), var(--font-space-grotesk), sans-serif" }}>
                        Specified Commercial Transactions Act
                    </p>
                </div>

                <div lang="ja" className="prose prose-invert max-w-none space-y-4 leading-relaxed text-white/70" style={sg}>
                    {ROWS.map((row) => (
                        <div key={row.term}>
                            <h3 className="mt-6 font-tech text-lg font-semibold text-white">{row.term}</h3>
                            <div className="mt-2">{row.body}</div>
                        </div>
                    ))}
                </div>

                <div className="text-center">
                    <Link href="/terms" className="text-xs uppercase tracking-[0.2em] text-white/30 transition-colors hover:text-white" style={sg}>
                        &lsaquo; Terms of Service
                    </Link>
                </div>
                <PageBrand />
            </div>
            <BottomNav />
        </main>
    );
}
