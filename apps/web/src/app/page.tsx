import {
  ClipboardList,
  Cloud,
  Coins,
  FileSearch,
  Lightbulb,
  Link2,
  Network,
  ShieldCheck,
  Sparkles,
  Wand2,
} from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui";
import { LANDING_INTEGRATIONS, STATUS_HEADING, groupByStatus, statusLabel } from "@/lib/landing";

import { Brand, BRAND } from "@/components/Brand";

const STEPS = [
  { icon: Link2, title: "Connect", text: "Paste requirements, import a public repository, upload a .zip, or connect GitHub. Idea-stage products need only a description." },
  { icon: FileSearch, title: "Analyse", text: "The bot reads your code and documents statically to map the current architecture, dependencies, risks and gaps." },
  { icon: Cloud, title: "Redesign", text: "It proposes target architectures on AWS, Azure or Google Cloud with diagrams, trade-offs and a phased migration plan." },
  { icon: Wand2, title: "Act", text: "Triage findings, push them to Jira or Linear, and follow up from Slack or any MCP client." },
];

const REPORT = [
  { icon: ClipboardList, title: "Refined requirements", text: "Gaps, ambiguities and missing non-functional requirements, rewritten as clear, testable statements." },
  { icon: Network, title: "Current architecture map", text: "Components, data stores and integrations inferred from the code, drawn as a diagram." },
  { icon: Cloud, title: "Cloud redesign", text: "Comparable target designs per cloud, with diagrams and a step-by-step migration plan." },
  { icon: ShieldCheck, title: "Security and quality findings", text: "Each finding cites file and line evidence, with severity and a suggested fix." },
  { icon: Lightbulb, title: "Feature suggestions", text: "Ideas grounded in what the product already does and the stage it is at." },
  { icon: Coins, title: "Cost optimisations", text: "Right-sizing and managed-service options, explained in terms of trade-offs." },
];

const FAQ = [
  {
    q: "Do you run my code?",
    a: "No. Reviews are static: source files and documents are read and analysed, but nothing is built, installed or executed.",
  },
  {
    q: "My product is only an idea. Is this useful?",
    a: "Yes. Add a requirements document or a short description and choose the idea stage. The review focuses on requirements, architecture and a cloud plan instead of code findings.",
  },
  {
    q: "Do I need to connect a cloud account?",
    a: "No. Cloud accounts are optional and read-only. Without one, the redesign is based on your code and requirements alone.",
  },
  {
    q: "Which clouds are supported?",
    a: "AWS, Microsoft Azure and Google Cloud. If you have not decided, choose “undecided” and the review recommends one with its reasons.",
  },
  {
    q: "Will it change my repository?",
    a: "No. The review produces a report and findings. Creating tickets or sharing results is always an action you take.",
  },
];

const SECURITY = [
  "Static analysis only — your code is never executed.",
  "Repositories are imported as read-only snapshots; uploads skip node_modules, build output and .git.",
  "Each organization's data is isolated, and actions are recorded in an audit log you can view.",
  "Integrations are opt-in, and cloud account connections are read-only.",
  "You can remove a source from a project at any time.",
];

export default function Landing() {
  const groups = groupByStatus(LANDING_INTEGRATIONS);
  return (
    <div className="min-h-screen">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:rounded focus:bg-white focus:px-3 focus:py-2 focus:text-sm">
        Skip to content
      </a>
      <header className="flex h-14 items-center justify-between gap-2 bg-panel px-3 shadow-card sm:px-6">
        <Brand />
        <nav aria-label="Primary" className="flex items-center gap-4 text-sm">
          <a href="#how" className="hidden text-slate-600 hover:text-slate-900 sm:inline dark:text-slate-400 dark:hover:text-white">How it works</a>
          <a href="#integrations" className="hidden text-slate-600 hover:text-slate-900 sm:inline dark:text-slate-400 dark:hover:text-white">Integrations</a>
          <a href="#faq" className="hidden text-slate-600 hover:text-slate-900 sm:inline dark:text-slate-400 dark:hover:text-white">FAQ</a>
          <Link href="/login/" className="action bg-brand-600 text-white hover:bg-brand-700">
            Sign in
          </Link>
        </nav>
      </header>

      <main id="main" className="mx-auto max-w-6xl px-3 sm:px-6">
        <section className="panel mt-4 p-5" aria-labelledby="hero">
          <p className="flex items-center gap-1.5 text-sm font-medium text-link">
            <Sparkles className="size-4" aria-hidden /> Product and cloud architecture review
          </p>
          <h1 id="hero" className="mt-3 max-w-3xl text-2xl font-bold">
            Review your code and plan your move to the cloud
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-600 dark:text-slate-400">
            {BRAND} reads your requirements and code — without running it — to refine what you are building, map your current
            architecture, redesign it for AWS, Azure or Google Cloud with a migration plan, and surface security, quality, feature
            and cost improvements.
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Link href="/login/" className="action bg-brand-600 text-white hover:bg-brand-700">
              Start a review
            </Link>
            <a href="#report" className="action bg-slate-100 dark:bg-slate-800">
              See what you get
            </a>
          </div>
        </section>

        <section id="how" className="py-4" aria-labelledby="how-h">
          <h2 id="how-h" className="text-xl font-bold">How it works</h2>
          <ol className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map(({ icon: Icon, title, text }, i) => (
              <li key={title} className="panel p-5">
                <div className="flex items-center gap-2">
                  <span className="flex size-7 items-center justify-center rounded-full bg-brand-50 text-xs font-semibold text-brand-700 dark:bg-brand-700/20 dark:text-brand-100">
                    {i + 1}
                  </span>
                  <Icon className="size-5 text-link" aria-hidden />
                </div>
                <h3 className="mt-3 font-semibold">{title}</h3>
                <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">{text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="report" className="py-4" aria-labelledby="report-h">
          <h2 id="report-h" className="text-xl font-bold">What you get</h2>
          <p className="mt-2 max-w-2xl text-sm text-slate-600 dark:text-slate-400">
            Each review is a single report with these sections. What it covers depends on what you share and the stage of your product.
          </p>
          <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {REPORT.map(({ icon: Icon, title, text }) => (
              <li key={title} className="panel p-5">
                <Icon className="size-5 text-link" aria-hidden />
                <h3 className="mt-3 font-semibold">{title}</h3>
                <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">{text}</p>
              </li>
            ))}
          </ul>
        </section>

        <section id="integrations" className="py-4" aria-labelledby="int-h">
          <h2 id="int-h" className="text-xl font-bold">Integrations</h2>
          <p className="mt-2 max-w-2xl text-sm text-slate-600 dark:text-slate-400">
            Connections are optional. Check the integrations hub for availability in your organisation.
          </p>
          {groups.map(([status, items]) => (
            <div key={status} className="mt-4">
              <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-300">{STATUS_HEADING[status]}</h3>
              <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {items.map((it) => {
                  const s = statusLabel(it.status);
                  return (
                    <li key={it.key} className="panel p-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium">{it.name}</span>
                        <Badge tone={s.tone}>{s.label}</Badge>
                      </div>
                      <p className="mt-1 text-xs text-slate-500">{it.category}</p>
                      <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">{it.text}</p>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </section>

        <section id="security" className="py-4" aria-labelledby="sec-h">
          <h2 id="sec-h" className="text-xl font-bold">Security and privacy</h2>
          <ul className="mt-6 grid gap-4 md:grid-cols-2">
            {SECURITY.map((t) => (
              <li key={t} className="flex gap-3 text-sm text-slate-600 dark:text-slate-400">
                <ShieldCheck className="mt-0.5 size-5 shrink-0 text-link" aria-hidden /> {t}
              </li>
            ))}
          </ul>
        </section>

        <section id="faq" className="py-4" aria-labelledby="faq-h">
          <h2 id="faq-h" className="text-xl font-bold">Frequently asked questions</h2>
          <div className="mt-6 divide-y divide-slate-200 panel dark:divide-slate-800">
            {FAQ.map(({ q, a }) => (
              <details key={q} className="group px-5 py-4">
                <summary className="cursor-pointer font-medium marker:text-link">{q}</summary>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">{a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="my-5 rounded-lg bg-brand-50 px-4 py-5 text-center dark:bg-brand-700/20" aria-labelledby="cta-h">
          <h2 id="cta-h" className="text-xl font-bold">Ready to review your product?</h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">Sign in, describe your product or point to its code, and start your first review.</p>
          <Link href="/login/" className="mt-4 action bg-brand-600 text-white hover:bg-brand-700">
            Sign in to get started
          </Link>
        </section>
      </main>
      <footer className="border-t border-slate-200 py-6 text-center text-xs text-slate-500 dark:border-slate-800">
        © {new Date().getFullYear()} {BRAND}
      </footer>
    </div>
  );
}
