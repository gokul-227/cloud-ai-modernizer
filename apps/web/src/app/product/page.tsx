import Link from "next/link";
import { ArrowRight, Code2, GitBranch, Layers3, Network, ShieldCheck, Sparkles, Workflow } from "lucide-react";
import { PublicCta, PublicPageFrame, StartFreeButton } from "@/components/public/PublicArticle";
import { PRODUCT_CAPABILITIES } from "@/lib/productPages";
import { publicMetadata } from "@/lib/publicPages";

export const metadata = publicMetadata("/product/");
const capabilityIcons = [Code2, Network, GitBranch, Workflow, Layers3, Sparkles];
const capabilityColours = ["from-blue-500 to-cyan-400", "from-violet-500 to-indigo-500", "from-emerald-500 to-teal-400", "from-orange-500 to-amber-400", "from-rose-500 to-pink-400", "from-sky-500 to-blue-400"];

export default function ProductPage() {
  return (
    <PublicPageFrame
      breadcrumbs={[
        { name: "Home", path: "/" },
        { name: "Product", path: "/product/" },
      ]}
    >
      <header className="panel p-6 sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-wide text-link">Product overview</p>
        <h1 className="mt-2 text-2xl font-bold sm:text-3xl">
          Evidence-first tools for legacy and cloud modernisation
        </h1>
        <p className="mt-3 max-w-3xl text-slate-600 dark:text-slate-400">
          AI Software Modernizer inspects your codebase, requirements and infrastructure definitions without
          executing untrusted code. It produces static findings, repository maps, data-pipeline lineage
          and sequenced migration plans so architects and engineering leaders can decide what to fix first
          and how to move to AWS, Azure or Google Cloud.
        </p>
        <p className="mt-3 font-medium">
          Free during launch — bring your own AI key (3-review trial available).
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <StartFreeButton />
          <Link
            href="/guides/"
            className="action bg-slate-100 hover:brightness-95 max-sm:w-full dark:bg-slate-800"
          >
            Read engineering guides
          </Link>
        </div>
      </header>

      <section aria-labelledby="capabilities" className="space-y-3">
        <h2 id="capabilities" className="text-xl font-bold">Core capabilities</h2>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {PRODUCT_CAPABILITIES.map((cap, index) => {
            const Icon = capabilityIcons[index % capabilityIcons.length];
            return <article key={cap.path} className="panel flex flex-col overflow-hidden p-5 transition hover:-translate-y-0.5">
              <span className={`color-tile mb-3 grid size-12 place-items-center rounded-2xl bg-gradient-to-br ${capabilityColours[index % capabilityColours.length]} text-white`}><Icon size={23} aria-hidden /></span>
              <p className="text-xs font-semibold text-link">{cap.label}</p>
              <h3 className="mt-1 text-[17px] font-semibold">{cap.shortTitle}</h3>
              <p className="mt-2 text-slate-600 dark:text-slate-400">{cap.summary}</p>
              <ul className="mt-3 space-y-1.5 text-xs text-slate-600 dark:text-slate-400">
                {cap.highlights.map((item) => (
                  <li key={item} className="flex gap-2">
                    <span aria-hidden className="text-link">•</span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-auto pt-4">
                <Link
                  href={cap.path}
                  className="inline-flex items-center gap-1 font-semibold text-link hover:underline"
                >
                  Explore {cap.label === "BYO AI key" ? "BYO AI key" : cap.label.toLowerCase()} <ArrowRight size={16} aria-hidden />
                </Link>
              </div>
            </article>;
          })}
        </div>
      </section>

      <section className="panel p-6">
        <div className="flex items-start gap-3">
          <span className="soft grid size-10 shrink-0 place-items-center rounded-full">
            <ShieldCheck size={20} aria-hidden />
          </span>
          <div>
            <h2 className="text-xl font-bold">How the platform handles untrusted code</h2>
            <p className="mt-2 text-slate-600 dark:text-slate-400">
              Every analyzer runs pure static inspection over a bounded snapshot. Uploads and public
              repository imports strip symbolic links, unsafe paths and build folders, enforce size and
              compression limits, and never install dependencies or execute repository scripts. Tenant
              data is isolated with PostgreSQL Row-Level Security and provider keys are encrypted at rest.
            </p>
            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold">
              <Link href="/security/" className="text-link hover:underline">
                View technical security controls
              </Link>
              <Link href="/faq/" className="text-link hover:underline">
                Read the FAQ
              </Link>
            </div>
          </div>
        </div>
      </section>

      <PublicCta />
    </PublicPageFrame>
  );
}
