import { ArrowRight, Check, FileSearch, KeyRound, Minus, Network, ShieldCheck, Sparkles, Workflow } from "lucide-react";
import Link from "next/link";
import { PublicShell } from "@/components/public/PublicShell";
import { FAQ_GROUPS } from "@/lib/faq";
import { breadcrumbJsonLd, productJsonLd, publicMetadata } from "@/lib/publicPages";
import { JsonLd } from "@/components/public/JsonLd";
import { TONE_SOLID, type Tone } from "@/lib/palette";

export const metadata = publicMetadata("/pricing/");

const planPoints: { icon: typeof Check; label: string; tile: Tone }[] = [
  { icon: KeyRound, label: "Bring your own AI key", tile: "teal" },
  { icon: Sparkles, label: "3-review trial available", tile: "plum" },
  { icon: ShieldCheck, label: "Static checks keep working after the trial", tile: "gold" },
];

const ways: { icon: typeof Check; title: string; text: string; tile: Tone }[] = [
  { icon: FileSearch, title: "Without an AI key", text: "Static code checks, dependency checks, architecture maps and migration planning.", tile: "gold" },
  { icon: Sparkles, title: "3-review trial", text: "The free trial includes 3 AI-assisted reviews per person. After that, add your own AI provider key; static analysis stays free.", tile: "plum" },
  { icon: KeyRound, title: "With your own AI key", text: "Keep using AI-assisted sections. Your provider bills you directly for its usage.", tile: "teal" },
];

const rows: [string, boolean, boolean, boolean][] = [
  ["Static code and security checks", true, true, true],
  ["Dependency vulnerability checks", true, true, true],
  ["Architecture map", true, true, true],
  ["Migration plans and Terraform starters", true, true, true],
  ["AI-assisted review sections", false, true, true],
  ["AI use after the 3 trial reviews", false, false, true],
];

function Included({ yes }: { yes: boolean }) {
  return yes
    ? <span className="inline-grid size-7 place-items-center rounded-full bg-emerald-100 text-emerald-700"><Check size={16} aria-hidden /><span className="sr-only">Included</span></span>
    : <span className="inline-grid size-7 place-items-center rounded-full bg-slate-100 text-slate-500 dark:bg-slate-800"><Minus size={16} aria-hidden /><span className="sr-only">Not included</span></span>;
}

export default function Page() {
  return (
    <PublicShell currentPath="/pricing/">
      <JsonLd data={productJsonLd()} />
      <JsonLd data={breadcrumbJsonLd([{ name: "Home", path: "/" }, { name: "Pricing", path: "/pricing/" }])} />
      <div className="mx-auto max-w-7xl space-y-4 px-3 py-5 sm:px-6 lg:px-8">
        <section className="panel head-surface grid items-center gap-6 p-6 sm:grid-cols-[1.2fr_.8fr] sm:p-10">
          <div>
            <p className="font-semibold text-link">Simple launch pricing</p>
            <h1 className="mt-2 text-3xl font-bold sm:text-5xl">Start modernising for free.</h1>
            <h2 className="mt-3 text-xl font-bold">Free during launch — bring your own AI key</h2>
            <p className="mt-3 max-w-xl text-slate-700 dark:text-slate-300">There are no paid tiers during launch. Use your own AI key, or try the limited 3-review trial first.</p>
            <Link href="/login/" className="action brand-gradient mt-5 shadow-raise hover:brightness-110">Start free <ArrowRight size={18} aria-hidden /></Link>
            <p className="mt-4 text-sm text-fg-muted">EUR 0 during launch. No payment card needed. Your AI provider may charge for use.</p>
          </div>
          <div className="rounded-xl bg-surface p-5 shadow-raise">
            <div className="flex items-center justify-between"><span className="text-sm font-semibold">Launch plan</span><span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">Free</span></div>
            <p className="mt-4 text-4xl font-bold">€0</p>
            <p className="text-sm text-slate-500">No payment card needed</p>
            <hr className="my-4 border-divider" />
            <ul className="space-y-3">
              {planPoints.map(({ icon: Icon, label, tile }) => (
                <li key={label} className="flex items-center gap-3"><span className={`grid size-9 shrink-0 place-items-center rounded-lg text-white ${TONE_SOLID[tile]}`}><Icon size={18} aria-hidden /></span>{label}</li>
              ))}
            </ul>
          </div>
        </section>

        <section aria-labelledby="ways">
          <h2 id="ways" className="mb-3 text-xl font-bold">Three ways to use it</h2>
          <div className="grid gap-3 md:grid-cols-3">
            {ways.map(({ icon: Icon, title, text, tile }) => (
              <div key={title} className="panel flex gap-3 p-4">
                <span className={`grid size-11 shrink-0 place-items-center rounded-xl text-white ${TONE_SOLID[tile]}`}><Icon size={21} aria-hidden /></span>
                <div><h3 className="text-[17px] font-semibold">{title}</h3><p className="mt-1 text-fg-muted">{text}</p></div>
              </div>
            ))}
          </div>
        </section>

        <section aria-labelledby="paid-plans" className="panel flex flex-wrap items-center justify-between gap-3 p-5">
          <div className="max-w-3xl">
            <h2 id="paid-plans" className="flex flex-wrap items-center gap-2 text-xl font-bold">Team and enterprise plans <span className="rounded bg-pressed px-1.5 py-0.5 text-xs font-semibold text-fg-muted">Not on sale yet</span></h2>
            <p className="mt-1 text-sm text-fg-muted">Paid plans are planned for later. Billing is switched off: no plan can be bought today and no payment details are collected. Everything above is free during launch.</p>
          </div>
          <a href="mailto:contact@ai-software-modernizer.com" className="action bg-pressed hover:brightness-95">Ask about team needs</a>
        </section>

        <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <section className="panel min-w-0 p-5" aria-labelledby="compare">
            <h2 id="compare" className="text-xl font-bold">What works in each setup</h2>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left">
                <thead><tr className="border-b border-slate-200 text-sm dark:border-slate-700"><th className="py-2 pr-2">Feature</th>{["No key", "Trial", "Own key"].map((head) => <th key={head} className="px-1 py-2 text-center sm:px-2">{head}</th>)}</tr></thead>
                <tbody>{rows.map(([label, ...cells]) => <tr key={label} className="border-b border-slate-100 last:border-0 dark:border-slate-800"><th scope="row" className="py-2.5 pr-2 font-medium">{label}</th>{cells.map((yes, i) => <td key={i} className="px-1 py-2 text-center sm:px-2"><Included yes={yes} /></td>)}</tr>)}</tbody>
              </table>
            </div>
          </section>
          <section className="panel p-5" aria-labelledby="pricing-faq">
            <h2 id="pricing-faq" className="text-xl font-bold">Pricing questions</h2>
            <div className="mt-2 divide-y divide-divider">
              {FAQ_GROUPS[0].items.map(({ question, answer }, i) => (
                <details key={question} open={i === 0}><summary className="py-3 font-semibold marker:text-link">{question}</summary><p className="pb-4 text-fg-muted">{answer}</p></details>
              ))}
            </div>
          </section>
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          {[
            { href: "/product/bring-your-own-ai-key/", icon: KeyRound, title: "How your AI key is protected", tile: "from-pink-500 to-fuchsia-500" },
            { href: "/product/code-review/", icon: Workflow, title: "How code review works", tile: "from-amber-500 to-orange-400" },
            { href: "/product/migration-plans/", icon: Network, title: "What a migration plan includes", tile: "from-sky-500 to-blue-500" },
          ].map(({ href, icon: Icon, title}) => (
            <Link key={href} href={href} className="panel flex items-center gap-3 p-4 font-semibold hover:bg-hover"><span className={`grid size-10 shrink-0 place-items-center rounded-full bg-tint text-link`}><Icon size={19} aria-hidden /></span><span className="flex-1">{title}</span><ArrowRight size={18} className="text-link" aria-hidden /></Link>
          ))}
        </div>
      </div>
    </PublicShell>
  );
}
