import Link from "next/link";
import { PublicCta, PublicPageFrame, StartFreeButton } from "@/components/public/PublicArticle";
import { LANDING_INTEGRATIONS, STATUS_HEADING, groupByStatus } from "@/lib/landing";
import { publicMetadata } from "@/lib/publicPages";

export const metadata = publicMetadata("/product/integrations/");

const extraDetail: Record<string, string> = {
  upload: "Upload a .zip snapshot up to the platform size limit (default 50 MB). Unsafe paths, symlinks and build folders are stripped before storage.",
  public_git: "Downloads a public archive snapshot over HTTPS from GitHub, GitLab or Bitbucket with a 90-second deadline and no repository execution.",
  mcp: "Connect Claude, Cursor, VS Code or other MCP clients using an API key. Runs with the same RBAC and Postgres RLS as the REST API (list_projects, list_reviews, get_review, list_findings, start_review, update_finding_status).",
  github: "App-install connector for private repository snapshots, HMAC-verified webhooks and opt-in pull-request diff comments using per-request installation tokens. Needs platform registration and live verification.",
  slack: "OAuth install with signed events and commands (help, link, projects, review, status). Requires account linking so actions execute with the linked user's own permissions. Needs platform setup.",
  jira: "OAuth 2.0 (Atlassian Cloud) multi-site connector to create Jira issues from review findings (one issue per finding per tracker). Status sync is planned. Needs platform setup.",
  linear: "OAuth 2 connector to create Linear issues from review findings. Status sync is planned. Needs platform setup.",
  aws: "Read-only IAM role via CloudFormation (SecurityAudit + ViewOnlyAccess + Cost Explorer read) trusted with a per-connection external ID. No long-lived customer keys stored. Needs platform setup and broad live verification.",
  azure: "Read-only Reader role using federated OIDC credentials and Azure Resource Graph. Unverified against a real Azure tenant.",
  gcp: "Read-only viewer role using workload identity federation and Cloud Asset Inventory. Unverified against a real Google Cloud project.",
};

export default function IntegrationsPage() {
  return (
    <PublicPageFrame
      breadcrumbs={[
        { name: "Home", path: "/" },
        { name: "Product", path: "/product/" },
        { name: "Integrations", path: "/product/integrations/" },
      ]}
    >
      <header className="panel p-6 sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-wide text-link">Integrations & MCP</p>
        <h1 className="mt-2 text-2xl font-bold sm:text-3xl">
          Honest status for every input and connector
        </h1>
        <p className="mt-3 max-w-3xl text-slate-600 dark:text-slate-400">
          Every connector follows the same contract: least-privilege setup, encrypted credential
          references, declared capabilities and read-only access by default. Below is the exact status
          mirrored from the API connector registry — unverified connectors are labelled clearly.
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <StartFreeButton />
          <Link
            href="/security/"
            className="action bg-slate-100 hover:brightness-95 max-sm:w-full dark:bg-slate-800"
          >
            Security controls
          </Link>
        </div>
      </header>

      <div className="space-y-4">
        {groupByStatus(LANDING_INTEGRATIONS).map(([status, items]) => (
          <section key={status} className="panel p-6">
            <h2 className="text-xl font-bold">{STATUS_HEADING[status]}</h2>
            {status === "needs_platform_setup" && (
              <p className="mt-1 text-slate-600 dark:text-slate-400">
                Implemented in the codebase, but require OAuth app or IAM registration by the platform
                operator and remain unverified against live customer tenants.
              </p>
            )}
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              {items.map((item) => (
                <article key={item.key} className="rounded-lg bg-slate-50 p-4 dark:bg-slate-950">
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="text-[17px] font-semibold">{item.name}</h3>
                    <span className="text-xs font-medium text-link">{item.category}</span>
                  </div>
                  <p className="mt-2 text-slate-600 dark:text-slate-400">
                    {extraDetail[item.key] ?? item.text}
                  </p>
                </article>
              ))}
            </div>
          </section>
        ))}
      </div>

      <PublicCta />
    </PublicPageFrame>
  );
}
