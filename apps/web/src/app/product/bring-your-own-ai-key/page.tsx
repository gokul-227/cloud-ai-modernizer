import { HeadArt } from "@/components/public/HeadArt";
import Link from "next/link";
import { PublicCta, PublicPageFrame, StartFreeButton } from "@/components/public/PublicArticle";
import { publicMetadata } from "@/lib/publicPages";

export const metadata = publicMetadata("/product/bring-your-own-ai-key/");

const providers = [
  "OpenAI",
  "Groq",
  "OpenRouter",
  "Together",
  "Mistral",
  "Azure OpenAI",
  "Google Gemini (OpenAI-compatible endpoint)",
  "Custom public HTTPS OpenAI-compatible endpoint",
  "Ollama (empty API key accepted)",
];

export default function ByokPage() {
  return (
    <PublicPageFrame
      breadcrumbs={[
        { name: "Home", path: "/" },
        { name: "Product", path: "/product/" },
        { name: "BYO AI key", path: "/product/bring-your-own-ai-key/" },
      ]}
    >
      <header className="panel head-surface relative overflow-hidden p-6 sm:p-8 md:pr-72">
        <HeadArt scene="keys" />
        <p className="text-xs font-semibold uppercase tracking-wide text-link">Bring your own AI key</p>
        <h1 className="mt-2 text-2xl font-bold sm:text-3xl">
          Control your AI provider, cost and data boundary
        </h1>
        <p className="mt-3 max-w-3xl text-fg-muted">
          AI Software Modernizer is EUR 0 during launch. Connect up to three OpenAI-compatible AI
          providers per organization, order them for automatic fallback and keep direct control over
          billing and provider terms. If you have no key yet, up to 3 completed reviews can use the
          launch AI trial when platform fallback is enabled.
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <StartFreeButton />
          <Link
            href="/pricing/"
            className="action bg-slate-100 hover:brightness-95 max-sm:w-full dark:bg-slate-800"
          >
            View launch pricing
          </Link>
        </div>
      </header>

      <section className="grid gap-4 md:grid-cols-2">
        <article className="panel p-5">
          <h2 className="text-xl font-bold">Supported provider types</h2>
          <p className="mt-2 text-fg-muted">
            All providers speak the OpenAI chat-completions protocol and can be reordered by priority:
          </p>
          <ul className="mt-3 list-disc space-y-1 pl-5 text-fg-muted">
            {providers.map((name) => (
              <li key={name}>{name}</li>
            ))}
          </ul>
        </article>

        <article className="panel p-5">
          <h2 className="text-xl font-bold">How keys are protected</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-fg-muted">
            <li>Only organization owners and admins can list, add, edit, reorder, test or delete AI provider entries.</li>
            <li>API keys are encrypted at rest using Fernet.</li>
            <li>API responses only return whether a key is set and its final four characters.</li>
            <li>Changing a provider kind or base URL never transfers a previously saved key.</li>
            <li>Every create, update, move, delete and test action is recorded in the append-only audit log without key values.</li>
          </ul>
        </article>
      </section>

      <section className="panel space-y-3 p-6">
        <h2 className="text-xl font-bold">Endpoint SSRF protections</h2>
        <p className="text-fg-muted">
          When an organization saves or calls a provider endpoint, the API enforces public HTTPS by
          default (rejecting embedded credentials, queries, fragments, backslashes, <code className="rounded bg-slate-100 px-1 dark:bg-slate-800">@</code> signs
          and <code className="rounded bg-slate-100 px-1 dark:bg-slate-800">%</code> in hosts). DNS is resolved once per request and verified to
          return only global, non-reserved IP addresses — blocking private ranges, loopback, link-local,
          multicast and the Azure platform metadata address (<code className="rounded bg-slate-100 px-1 dark:bg-slate-800">168.63.129.16</code>).
          Requests connect directly to the validated IP while preserving the original Host header and
          TLS SNI, with redirects and environment proxies disabled.
        </p>
        <h2 className="pt-2 text-xl font-bold">3-review trial and static fallback</h2>
        <p className="text-fg-muted">
          When an organization has no saved keys and platform fallback is enabled, up to 3 completed
          reviews with AI coverage run on the platform trial. After those 3 reviews — or whenever AI
          providers fail or rate-limit — all deterministic static checks, architecture extraction,
          pipeline analysis and migration planning keep working, and unavailable AI sections are
          labelled honestly rather than faked.
        </p>
        <div className="flex flex-wrap gap-x-6 gap-y-2 pt-2 text-sm font-semibold">
          <Link href="/security/" className="text-link hover:underline">Full security controls</Link>
          <Link href="/product/code-review/" className="text-link hover:underline">Code review engine</Link>
          <Link href="/faq/" className="text-link hover:underline">FAQ</Link>
        </div>
      </section>

      <PublicCta />
    </PublicPageFrame>
  );
}
