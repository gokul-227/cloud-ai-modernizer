import { HeadArt } from "@/components/public/HeadArt";
import Link from "next/link";
import { PublicCta, PublicPageFrame, StartFreeButton } from "@/components/public/PublicArticle";
import { publicMetadata } from "@/lib/publicPages";

export const metadata = publicMetadata("/product/migration-plans/");

export default function MigrationPlansPage() {
  return (
    <PublicPageFrame
      breadcrumbs={[
        { name: "Home", path: "/" },
        { name: "Product", path: "/product/" },
        { name: "Migration plans", path: "/product/migration-plans/" },
      ]}
    >
      <header className="panel head-surface relative overflow-hidden p-6 sm:p-8 md:pr-72">
        <HeadArt scene="plan" />
        <p className="text-xs font-semibold uppercase tracking-wide text-link">Migration planning</p>
        <h1 className="mt-2 text-2xl font-bold sm:text-3xl">
          Sequence migration waves and export Terraform starter baselines
        </h1>
        <p className="mt-3 max-w-3xl text-fg-muted">
          Turn architecture graphs and data-pipeline dependencies into a versioned migration plan for
          AWS, Azure or Google Cloud. Plans group circular dependencies, order prerequisites ahead of
          consumers, record explicit human approval reasons and export Markdown, CSV or starter HCL.
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <StartFreeButton />
          <Link
            href="/guides/writing-a-migration-plan/"
            className="action bg-slate-100 hover:brightness-95 max-sm:w-full dark:bg-slate-800"
          >
            How to write a migration plan
          </Link>
        </div>
      </header>

      <section className="grid gap-4 md:grid-cols-2">
        <article className="panel p-5">
          <h2 className="text-xl font-bold">Dependency waves and cycle detection</h2>
          <p className="mt-2 text-fg-muted">
            The planner computes strongly connected components across the review graph and data-pipeline
            lineage edges. Mutually dependent services are grouped together so teams break circular
            dependencies before attempting separate releases. Prerequisites are placed in earlier waves
            than their consumers, and manual moves that violate dependency order display a warning.
          </p>
        </article>
        <article className="panel p-5">
          <h2 className="text-xl font-bold">7R-style strategies and relative sizing</h2>
          <p className="mt-2 text-fg-muted">
            Each component carries an editable strategy (rehost, replatform, refactor, repurchase,
            retire or retain), a relative size (S, M or L derived from dependency count, statefulness
            and cycles), a concise risk note and a manual preflight check. The planner never makes an
            automatic retirement or purchase decision.
          </p>
        </article>
        <article className="panel p-5">
          <h2 className="text-xl font-bold">Revision-checked drafts and approvals</h2>
          <p className="mt-2 text-fg-muted">
            Teams can adjust waves, strategies and notes on draft plans using revision checks that
            prevent stale overwrites. Approving a plan requires a typed reason, locks that version and
            writes an entry to the organization&apos;s append-only audit trail. Generating a fresh plan
            preserves earlier versions for history.
          </p>
        </article>
        <article className="panel p-5">
          <h2 className="text-xl font-bold">Markdown, CSV and Terraform starter exports</h2>
          <p className="mt-2 text-fg-muted">
            Export plans as Markdown or CSV for stakeholders, or download a ZIP of baseline Terraform
            templates using pinned HashiCorp provider versions (AWS 5.100.0, AzureRM 4.30.0, Google
            6.40.0). Customer repository strings are never interpolated into HCL templates to avoid
            injection risks.
          </p>
        </article>
      </section>

      <section className="panel space-y-2 p-6">
        <h2 className="text-xl font-bold">Scope and limitations</h2>
        <ul className="list-disc space-y-1.5 pl-5 text-fg-muted">
          <li>Starter Terraform covers baseline compute, database, network, queue and storage patterns — it is not provider-validated or production-ready without engineering review.</li>
          <li>Preflight checks are instructions for your team; no infrastructure is provisioned or modified by AI Software Modernizer.</li>
          <li>API keys cannot mutate or approve migration plans; write actions require a human member with permission.</li>
        </ul>
        <div className="flex flex-wrap gap-x-6 gap-y-2 pt-3 text-sm font-semibold">
          <Link href="/guides/strangler-fig-migration/" className="text-link hover:underline">Strangler-fig migration guide</Link>
          <Link href="/product/data-pipelines/" className="text-link hover:underline">Data-pipeline lineage</Link>
          <Link href="/product/code-review/" className="text-link hover:underline">Code review engine</Link>
        </div>
      </section>

      <PublicCta />
    </PublicPageFrame>
  );
}
