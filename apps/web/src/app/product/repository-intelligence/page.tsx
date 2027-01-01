import { HeadArt } from "@/components/public/HeadArt";
import Link from "next/link";
import { PublicCta, PublicPageFrame, StartFreeButton } from "@/components/public/PublicArticle";
import { publicMetadata } from "@/lib/publicPages";

export const metadata = publicMetadata("/product/repository-intelligence/");

export default function RepositoryIntelligencePage() {
  return (
    <PublicPageFrame
      breadcrumbs={[
        { name: "Home", path: "/" },
        { name: "Product", path: "/product/" },
        { name: "Repository intelligence", path: "/product/repository-intelligence/" },
      ]}
    >
      <header className="panel head-surface relative overflow-hidden p-6 sm:p-8 md:pr-72">
        <HeadArt scene="code" />
        <p className="text-xs font-semibold uppercase tracking-wide text-link">Repository intelligence</p>
        <h1 className="mt-2 text-2xl font-bold sm:text-3xl">
          Browse files, search symbols and ask line-cited questions
        </h1>
        <p className="mt-3 max-w-3xl text-fg-muted">
          When you upload an archive or import a public repository snapshot, AI Software Modernizer builds
          a per-source static index so engineers can explore unfamiliar legacy codebases through four
          views: Files, Code map, Wiki and Ask — every link pinned back to a file path and line number.
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <StartFreeButton />
          <Link
            href="/guides/assessing-a-legacy-codebase/"
            className="action bg-slate-100 hover:brightness-95 max-sm:w-full dark:bg-slate-800"
          >
            Legacy assessment guide
          </Link>
        </div>
      </header>

      <section className="grid gap-4 md:grid-cols-2">
        <article className="panel p-5">
          <h2 className="text-xl font-bold">Six-language static indexing</h2>
          <p className="mt-2 text-fg-muted">
            Python files are parsed with the standard-library AST extractor to capture classes,
            functions, methods, imports, constants, <code className="rounded bg-slate-100 px-1 dark:bg-slate-800">__main__</code> entries
            and web route decorators. JavaScript, TypeScript, Java, Go and C# are indexed with bounded
            static regex patterns. Nothing from the repository is imported or executed.
          </p>
        </article>
        <article className="panel p-5">
          <h2 className="text-xl font-bold">Files and line-highlighted preview</h2>
          <p className="mt-2 text-fg-muted">
            Navigate folders and inspect file sizes inside the latest stored snapshot with source-pinned
            URLs, line numbers and highlighted ranges. Binary previews are guarded and unsafe paths are
            rejected.
          </p>
        </article>
        <article className="panel p-5">
          <h2 className="text-xl font-bold">Module wiki with origin labels</h2>
          <p className="mt-2 text-fg-muted">
            Browse automatically grouped module pages citing real indexed declarations. When an AI
            provider is configured, only indexed metadata — not full function bodies — is sent to write
            explanations. Without a provider, wiki pages clearly label their deterministic origin.
          </p>
        </article>
        <article className="panel p-5">
          <h2 className="text-xl font-bold">Ask your codebase with grounded links</h2>
          <p className="mt-2 text-fg-muted">
            Query classes, routes, dependencies and modules using paged search. Invalid AI citations
            are filtered out against actual index IDs, and deterministic matches appear even when no AI
            key is configured.
          </p>
        </article>
      </section>

      <section className="panel space-y-2 p-6">
        <h2 className="text-xl font-bold">Known limits</h2>
        <ul className="list-disc space-y-1.5 pl-5 text-fg-muted">
          <li>Indexes are capped at 50,000 extracted facts per snapshot to keep response times predictable.</li>
          <li>Non-Python lines longer than 2,000 characters are skipped, and static regex extraction can miss unusual or multiline declarations.</li>
          <li>Each new snapshot is scanned in full; incremental cross-snapshot reuse is planned on the roadmap.</li>
          <li>Only project members with review-run permissions can trigger a forced index rebuild.</li>
        </ul>
        <div className="flex flex-wrap gap-x-6 gap-y-2 pt-3 text-sm font-semibold">
          <Link href="/product/code-review/" className="text-link hover:underline">Code review engine</Link>
          <Link href="/product/data-pipelines/" className="text-link hover:underline">Data-pipeline analysis</Link>
          <Link href="/product/bring-your-own-ai-key/" className="text-link hover:underline">BYO AI key</Link>
        </div>
      </section>

      <PublicCta />
    </PublicPageFrame>
  );
}
