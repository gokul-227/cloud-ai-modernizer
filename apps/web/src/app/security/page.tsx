import { HeadArt } from "@/components/public/HeadArt";
import Link from "next/link";
import { Database, FileCode2, Gauge, Globe2, History, KeyRound, ShieldCheck, UserRoundCog } from "lucide-react";
import { PublicCta, PublicPageFrame, StartFreeButton } from "@/components/public/PublicArticle";
import { publicMetadata } from "@/lib/publicPages";

export const metadata = publicMetadata("/security/");

const controls = [
  {
    title: "Read-only static analysis",
    body: "Analyzers never execute, import or build customer code. Helm and Jinja templates are never rendered. Public repository snapshots download over HTTPS from github.com, codeload.github.com, gitlab.com or bitbucket.org with a 90-second wall-clock deadline, streaming size cap (50 MB upload default), zip-bomb checks (200x ratio limit, 20,000 members max, 1 MB per file, 300 MB uncompressed total) and stripping of symlinks, unsafe paths and build folders.",
  },
  {
    title: "Tenant isolation via PostgreSQL RLS",
    body: "Every tenant table includes organization_id and forced Row-Level Security (RLS) policies added in the same Alembic migration. Each database transaction binds app.org_id and app.user_id with SET LOCAL semantics, enforcing isolation at the database layer alongside application-level RBAC permission checks.",
  },
  {
    title: "Encrypted provider and integration keys",
    body: "Organization AI keys and OAuth tokens are encrypted at rest with Fernet. Plaintext secrets are never returned by API endpoints (only key status and last four characters) and never written to logs or audit events. Secret-shaped findings detected in customer code are redacted.",
  },
  {
    title: "SSRF protections on AI endpoints",
    body: "BYO AI base URLs require public HTTPS by default and reject embedded credentials, query strings, fragments, backslashes, @ signs and % in hosts. Each request resolves DNS once, rejects any non-global, private, loopback, link-local, multicast, reserved or Azure platform virtual IP (168.63.129.16), connects to the validated IP with original Host and TLS SNI preserved, and disables redirects and environment proxies.",
  },
  {
    title: "Rate limiting",
    body: "A Redis-backed fixed-window rate limiter applies per client IP (and per bearer token when present), plus a stricter per-IP limit on non-GET authentication endpoints (default 20 requests/minute vs. 600 requests/minute general). Exceeded limits return RFC 9457 application/problem+json 429 responses with Retry-After. If Redis is unavailable, the general limiter fails open and logs a warning so an outage does not take the API down.",
  },
  {
    title: "Append-only, hash-chained audit log",
    body: "The audit_events table grants INSERT and SELECT only to the application database role. Each event hashes its canonical JSON payload together with the previous event's SHA-256 hash, serialized per organization with a transaction-scoped advisory lock, so tampering or deletion breaks the chain.",
  },
  {
    title: "Role-based access and operator boundaries",
    body: "Organization actions enforce server-side RBAC permissions. Sensitive actions such as managing AI provider keys require org_owner or org_admin. Migration plan writes and approvals require a human session (API keys are rejected). Staff endpoints reject API keys, require allow-listed human operator identities and return 404 when ineligible.",
  },
  {
    title: "Terraform template safety",
    body: "Starter Terraform ZIP archives are generated solely from pinned local HCL templates (AWS 5.100.0, AzureRM 4.30.0, Google 6.40.0). Customer repository strings are never interpolated into Terraform files.",
  },
];
const controlIcons = [ShieldCheck, Database, KeyRound, Globe2, Gauge, History, UserRoundCog, FileCode2];

export default function SecurityPage() {
  return (
    <PublicPageFrame
      breadcrumbs={[
        { name: "Home", path: "/" },
        { name: "Security", path: "/security/" },
      ]}
    >
      <header className="panel head-surface relative overflow-hidden p-6 sm:p-8 md:pr-72">
        <HeadArt scene="security" />
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-link">
          <ShieldCheck size={16} aria-hidden />
          Security architecture
        </div>
        <h1 className="mt-2 text-2xl font-bold sm:text-3xl">
          Technical security controls implemented in the platform
        </h1>
        <p className="mt-3 max-w-3xl text-fg-muted">
          This page documents the concrete security controls present in the AI Software Modernizer
          codebase — no marketing buzzwords and no compliance claims. Third-party audit badges are
          not claimed here.
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <StartFreeButton />
          <a
            href="mailto:contact@ai-software-modernizer.com"
            className="action bg-slate-100 hover:brightness-95 max-sm:w-full dark:bg-slate-800"
          >
            Report a security issue
          </a>
        </div>
      </header>

      <section id="implemented-controls" aria-labelledby="controls" className="space-y-3">
        <h2 id="controls" className="text-xl font-bold">Implemented controls</h2>
        <div className="grid gap-4 md:grid-cols-2">
          {controls.map((control, index) => {
            const Icon = controlIcons[index];
            return <article key={control.title} className="panel p-5">
              <span className={`mb-3 grid size-11 place-items-center rounded-xl bg-tint text-link`}><Icon size={20} aria-hidden /></span>
              <h3 className="text-[17px] font-semibold">{control.title}</h3>
              <p className="mt-2 text-fg-muted">{control.body}</p>
            </article>;
          })}
        </div>
      </section>

      <section id="data-flows" className="panel space-y-3 p-6">
        <h2 className="text-xl font-bold">Third-party data flows and transparency</h2>
        <ul className="list-disc space-y-1.5 pl-5 text-fg-muted">
          <li>
            <strong>Sign-in:</strong> A dedicated sign-in provider handles user authentication; see the{" "}
            <Link href="/privacy/" className="text-link hover:underline">privacy notice</Link>.
          </li>
          <li>
            <strong>Dependency advisories:</strong> When OSV checking is enabled, only ecosystem,
            package name and resolved version are sent to <code className="rounded bg-slate-100 px-1 dark:bg-slate-800">api.osv.dev</code> — never source code.
          </li>
          <li>
            <strong>When code leaves the service.</strong> Quick scan runs in your browser and sends no
            files to AI providers. AI-assisted reviews, summaries, cloud recommendations and repository
            questions can send selected code, file paths, findings, requirements or questions to a model.
            The chat request contains text, never the ZIP attachment. Remove sensitive material before uploading.
          </li>
          <li>
            <strong>Who receives it.</strong> Check the endpoint and provider order in organization settings.
            Presets include OpenAI, Azure OpenAI, Gemini, Groq, OpenRouter, Together, Mistral and Ollama.
            You can also use a custom OpenAI-compatible endpoint. If a request fails, another configured
            provider may receive it. With an organization provider configured, the gateway never falls back
            to platform providers. Otherwise, eligible trial requests go to the AI model
            providers configured for the platform.
          </li>
          <li>
            <strong>Connector maturity:</strong> The GitHub App is read-only and sees only the
            repositories you choose. Slack, Jira, Linear, AWS, Azure and GCP
            connectors are marked honestly as needing platform setup and live verification.
          </li>
        </ul>
      </section>

      <section id="contact" className="panel p-6">
        <h2 className="text-xl font-bold">Contact</h2>
        <p className="mt-2 text-fg-muted">
          For security reports, data deletion requests or architecture questions, email{" "}
          <a href="mailto:contact@ai-software-modernizer.com" className="text-link hover:underline">
            contact@ai-software-modernizer.com
          </a>.
        </p>
      </section>

      <PublicCta />
    </PublicPageFrame>
  );
}
