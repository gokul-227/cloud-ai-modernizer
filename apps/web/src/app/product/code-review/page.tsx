import { HeadArt } from "@/components/public/HeadArt";
import Link from "next/link";
import { PublicCta, PublicPageFrame, StartFreeButton } from "@/components/public/PublicArticle";
import { publicMetadata } from "@/lib/publicPages";

export const metadata = publicMetadata("/product/code-review/");

const analyzers = [
  {
    name: "Security flow and config rules",
    detail:
      "Lightweight intra-file source-to-sink taint tracking across JS/TS, Python, Java/Kotlin, Go, PHP and Ruby detects SQL/NoSQL/command/code injection, SSRF, open redirects, path traversal, XSS and insecure deserialization. Config rules catch disabled CSRF or autoescape, CORS wildcard with credentials, unverified JWTs, weak hashing, disabled TLS checks and redacted hard-coded secrets. Findings include CWE and OWASP 2021 categories.",
  },
  {
    name: "Dependency vulnerability checks (OSV.dev)",
    detail:
      "Reads lockfiles and manifests across PyPI, npm, Maven, RubyGems, NuGet, Go, Packagist and crates.io. Only ecosystem, package name and resolved version leave the platform when OSV checking is enabled — never source code. Unresolved version ranges are explicitly listed in coverage rather than guessed.",
  },
  {
    name: "Architecture and IaC extraction",
    detail:
      "Parses Docker Compose, Kubernetes, Dockerfiles, Helm charts (templates neutralised, never rendered), Terraform, CloudFormation/SAM, Bicep/ARM, Pulumi, Procfiles and code-level cues for queues, schedules, outbound hosts, databases and gRPC. Reads environment variable names only — never values.",
  },
  {
    name: "Containers and runtime end-of-life",
    detail:
      "Inspects Dockerfiles, Kubernetes workloads, Kustomize files and Terraform provider constraints. Flags end-of-life runtime majors and risky container configurations, downgrading findings automatically where Kubernetes enforces non-root execution.",
  },
  {
    name: "Code quality and maintainability",
    detail:
      "Flags oversized source files (over 800 lines outside migrations), long or high-complexity Python functions, duplicated code blocks (skipping licence headers and tests) and TODO/FIXME/HACK markers.",
  },
  {
    name: "Requirements completeness",
    detail:
      "Evaluates pasted briefs or user stories for missing sections such as target users, problem statement, scope, acceptance criteria, success metrics and performance targets, plus ambiguous wording.",
  },
  {
    name: "Cost drivers (no invented prices)",
    detail:
      "Scans IaC, Kubernetes, Compose and serverless definitions for structural cost drivers such as missing autoscaling schedules, heavy Dockerfile base images or always-on non-production stacks. Reports relative levels (lower, similar, higher) with evidence — never fabricated dollar estimates.",
  },
];

export default function CodeReviewPage() {
  return (
    <PublicPageFrame
      breadcrumbs={[
        { name: "Home", path: "/" },
        { name: "Product", path: "/product/" },
        { name: "Code review", path: "/product/code-review/" },
      ]}
    >
      <header className="panel head-surface relative overflow-hidden p-6 sm:p-8 md:pr-72">
        <HeadArt scene="reviews" />
        <p className="text-xs font-semibold uppercase tracking-wide text-link">Code review engine</p>
        <h1 className="mt-2 text-2xl font-bold sm:text-3xl">
          Static and AI-assisted code review without running your app
        </h1>
        <p className="mt-3 max-w-3xl text-fg-muted">
          Every product review loads your sources into a read-only snapshot, runs deterministic analyzers
          first and optionally layers AI narrative and multi-cloud trade-offs using your own provider
          key. If AI is unavailable or your 3-review trial ends, all static findings still complete.
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <StartFreeButton />
          <Link
            href="/guides/assessing-a-legacy-codebase/"
            className="action bg-slate-100 hover:brightness-95 max-sm:w-full dark:bg-slate-800"
          >
            Read assessment guide
          </Link>
        </div>
      </header>

      <section className="space-y-3">
        <h2 className="text-xl font-bold">What the analyzers inspect</h2>
        <div className="grid gap-4 md:grid-cols-2">
          {analyzers.map((item) => (
            <article key={item.name} className="panel p-5">
              <h3 className="text-[17px] font-semibold">{item.name}</h3>
              <p className="mt-2 text-fg-muted">{item.detail}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="panel space-y-3 p-6">
        <h2 className="text-xl font-bold">Noise reduction and scoring</h2>
        <p className="text-fg-muted">
          Reviews skip vendored libraries, generated code, minified bundles, source maps and lockfile
          bodies so findings focus on hand-written code. Dependency advisories are grouped to one
          finding per package and weighted at half strength because static reachability is unknown.
          Repeated issues in the same area apply diminishing-returns decay (80% per additional distinct
          issue) to keep scores calibrated.
        </p>
        <h2 className="pt-2 text-xl font-bold">Honest limitations</h2>
        <ul className="list-disc space-y-1.5 pl-5 text-fg-muted">
          <li>Taint tracking is intra-file and heuristic; cross-file data flows are not followed.</li>
          <li>Very large repositories prune architecture graphs to the most connected nodes (40 nodes / 80 edges shown, marked as truncated).</li>
          <li>AI-generated advice can contain mistakes and should be reviewed by an engineer before changing production code.</li>
        </ul>
      </section>

      <section className="panel p-6">
        <h2 className="text-xl font-bold">Related pages</h2>
        <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm font-semibold">
          <li><Link href="/product/migration-plans/" className="text-link hover:underline">Migration plans</Link></li>
          <li><Link href="/product/bring-your-own-ai-key/" className="text-link hover:underline">BYO AI key</Link></li>
          <li><Link href="/guides/dependency-and-vulnerability-triage/" className="text-link hover:underline">Dependency triage guide</Link></li>
          <li><Link href="/security/" className="text-link hover:underline">Security controls</Link></li>
        </ul>
      </section>

      <PublicCta />
    </PublicPageFrame>
  );
}
