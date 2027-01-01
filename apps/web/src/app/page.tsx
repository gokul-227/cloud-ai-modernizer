import { publicMetadata, siteJsonLd } from "@/lib/publicPages";
import { JsonLd } from "@/components/public/JsonLd";
import { ArrowRight, Check, Gauge, KeyRound, ClipboardList, Bot, Bug, ChartLine, Cloud, CloudCog, Coins, FileArchive, FileSearch, FolderGit2, GitBranch, GitMerge, KanbanSquare, Lightbulb, Link2, ListChecks, MessageSquare, MessagesSquare, Network, ShieldCheck, Workflow } from "lucide-react";
import Link from "next/link";
import { PublicShell } from "@/components/public/PublicShell";
import { ReportExample } from "@/components/public/ReportExample";
import { GuideCard } from "@/components/public/GuideCard";
import { GUIDES } from "@/lib/guides";
import { TONES, TONE_CHIP, TONE_SOLID } from "@/lib/palette";
import { LANDING_INTEGRATIONS, STATUS_HEADING, groupByStatus } from "@/lib/landing";

export const metadata = publicMetadata("/");


const integrationIcons: Record<string, typeof Cloud> = {
  upload: FileArchive, public_git: FolderGit2, mcp: Bot, github: GitBranch, slack: MessageSquare, jira: KanbanSquare, linear: Workflow,
  aws: Cloud, azure: CloudCog, gcp: Network, gitlab: GitMerge, bitbucket: FolderGit2, teams: MessagesSquare, sentry: Bug, datadog: ChartLine,
};

const steps = [
  { icon: Link2, title: "Add your sources", text: "Paste a brief or user stories, upload a ZIP file or add a public repository link." },
  { icon: FileSearch, title: "Set the scope", text: "Choose your product stage and target cloud. If you’re unsure, ask for a recommendation." },
  { icon: Cloud, title: "Run the review", text: "The review maps your system, checks for risks and suggests cloud designs." },
  { icon: ListChecks, title: "Plan the work", text: "Check the evidence and decide which findings to fix first. Connected teams can create Jira or Linear tickets." },
];

const outputs = [
  { icon: ClipboardList, title: "Clearer requirements", text: "Spot missing details and turn broad goals into testable requirements." },
  { icon: Network, title: "Architecture map", text: "See how services, data stores and integrations fit together." },
  { icon: Cloud, title: "Cloud options", text: "Compare designs, trade-offs and steps for moving each part of the system." },
  { icon: ShieldCheck, title: "Security and quality findings", text: "Check severity, suggested fixes and file evidence where available." },
  { icon: Lightbulb, title: "Feature ideas", text: "Explore improvements based on your product and its stage." },
  { icon: Coins, title: "Cost savings to explore", text: "See where smaller resources or managed services could help." },
];

const questions = [
  ["Do you run my code?", "No. The review reads files without installing dependencies, building or running your app."],
  ["Can I start with just an idea?", "Yes. Paste a short description and choose the idea stage. You’ll get feedback on requirements and a proposed design."],
  ["Do I need a cloud account?", "No. You can compare designs using your code and requirements alone."],
  ["Which clouds can I compare?", "AWS, Microsoft Azure and Google Cloud. Choose the undecided option if you want a recommendation."],
  ["Will a review change my repository?", "No. A review produces a report. You decide which changes to make."],
];

function StartReview() {
  return (
    <Link href="/login/" className="action brand-gradient shadow-raise hover:brightness-110 max-sm:w-full">
      Start free <ArrowRight size={18} aria-hidden />
    </Link>
  );
}

const tile = (i: number) => `grid size-11 shrink-0 place-items-center rounded-xl text-white shadow-card ${TONE_SOLID[TONES[i % TONES.length]]}`;

export default function Landing() {
  return (
    <PublicShell landing>
      {siteJsonLd().map((data) => <JsonLd key={data["@type"]} data={data} />)}
      <section aria-labelledby="hero" data-tone="ink" className="head-surface home-hero relative overflow-hidden border-b border-divider">
        <div className="mx-auto grid max-w-7xl items-center gap-8 px-4 py-8 sm:px-6 lg:grid-cols-[5fr_6fr] lg:py-12">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-sm font-semibold text-white"><Workflow size={18} aria-hidden /> Legacy code review and migration planning</p>
            <h1 id="hero" className="mt-3 max-w-xl text-[30px] leading-9 font-extrabold tracking-tight sm:text-[40px] sm:leading-[46px]">Know what your system does, what could break and what to fix first.</h1>
            <p className="mt-3 max-w-lg text-[17px] leading-6 text-fg-muted">
              AI Software Modernizer reads your code, requirements and infrastructure files without running them.
              It maps the architecture, ranks findings by severity with file evidence, and compares a move to AWS, Azure or Google Cloud.
            </p>
            <p className="mt-3 font-semibold">Free during launch — bring your own AI key</p>
            <div className="my-5 flex flex-wrap gap-2">
              <StartReview />
              <Link href="/quick-scan/" className="action bg-surface text-link shadow-card hover:bg-hover max-sm:w-full"><FileSearch size={18} aria-hidden /> Quick scan without sign-in</Link>
              <a href="#report" className="action text-link hover:underline max-sm:w-full">See what you get</a>
            </div>
            <ul className="grid gap-2 text-sm sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
              {["Start with a description, ZIP file or repository", "Your code is read without running it", "No cloud account needed"].map(text => (
                <li key={text} className="flex items-start gap-2"><Check size={18} className="mt-px shrink-0 text-link" aria-hidden />{text}</li>
              ))}
            </ul>
          </div>
          <div id="example" className="relative">
            <div aria-hidden className="hero-gradient absolute -inset-3 rotate-2 rounded-2xl opacity-90 shadow-raise sm:-inset-5" />
            <div aria-hidden className="absolute -inset-3 -rotate-1 rounded-2xl bg-surface/40 sm:-inset-5" />
            <div className="relative rounded-lg shadow-raise"><ReportExample /></div>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <section aria-label="Modernisation workflow" className="my-6 grid gap-3 sm:grid-cols-3">
          {[[Gauge, "3-review trial", "Try the review workflow before choosing a provider"], [KeyRound, "Bring your own AI key", "You control the AI provider and its usage"], [ShieldCheck, "Read only analysis", "Source files are inspected without running your code"]].map(([Icon, title, body], i) => { const I = Icon as typeof Cloud; return <div key={title as string} className="panel flex gap-3 p-4"><span className={tile(i)}><I size={20} aria-hidden /></span><div><h2 className="font-bold">{title as string}</h2><p className="mt-0.5 text-sm text-fg-muted">{body as string}</p></div></div>; })}
        </section>

        <section id="how" className="py-4">
          <h2 className="mb-3 text-2xl font-bold">How it works</h2>
          <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map(({ icon: Icon, title, text }, index) => (
              <li key={title} data-tone={TONES[index % TONES.length]} className="fill-card reveal p-5">
                <div className="mb-10 flex items-center gap-2 text-xs font-semibold text-fg-muted"><span className={tile(index)}><Icon size={20} aria-hidden /></span><span className="rounded-full bg-black/25 px-2.5 py-1 text-white">Step {index + 1}</span></div>
                <h3 className="text-[17px] font-semibold">{title}</h3>
                <p className="mt-1 text-sm text-fg-muted">{text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="report" className="my-10">
          <h2 className="text-2xl font-bold">What you get</h2>
          <p className="mt-1 text-fg-muted">Report sections depend on your sources, product stage and which checks finish.</p>
          <ul className="mt-5 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {outputs.map(({ icon: Icon, title, text }, i) => (
              <li key={title} data-tone={TONES[(i + 2) % TONES.length]} className="soft-card lift reveal flex min-h-44 flex-col justify-between gap-6 p-6">
                <span className={tile(i + 2)}><Icon size={20} aria-hidden /></span>
                <div><h3 className="text-[17px] font-semibold">{title}</h3>
                  <p className="text-sm text-fg-muted">{text}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className="my-4 grid gap-4 lg:grid-cols-[1.15fr_.85fr]">
          <div className="panel p-5"><h2 className="text-xl font-bold">Compare cloud directions</h2><p className="mt-1 text-sm text-fg-muted">Review trade-offs from the same source evidence.</p>
            <div className="mt-4 overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b border-divider text-xs text-fg-muted"><th className="p-2 font-semibold">Cloud</th><th className="p-2 font-semibold">Design focus</th><th className="p-2 font-semibold">Estimate</th></tr></thead>
              <tbody className="divide-y divide-divider">{[["AWS", "Broad managed service options"], ["Azure", "Microsoft ecosystem integration"], ["Google Cloud", "Data and container platforms"]].map(([cloud, focus]) => <tr key={cloud}><td className="whitespace-nowrap p-2 font-semibold">{cloud}</td><td className="p-2">{focus}</td><td className="p-2 text-fg-muted">Shown when verified data is available</td></tr>)}</tbody></table></div></div>
          <div className="panel p-5"><h2 className="text-xl font-bold">Languages and frameworks</h2><p className="mt-1 text-sm text-fg-muted">Static checks cover common application stacks.</p>
            <ul className="mt-4 flex flex-wrap gap-2">{["TypeScript", "Python", "Java", "Go", "PHP", "Ruby", "Docker", "Kubernetes", "Terraform"].map((item, i) => <li key={item} className={`rounded-full px-3 py-1 text-sm font-semibold ${TONE_CHIP[TONES[i % TONES.length]]}`}>{item}</li>)}</ul></div>
        </section>

        <section className="my-6"><div className="mb-3 flex items-end justify-between gap-2"><h2 className="text-2xl font-bold">Guides for the work ahead</h2><Link href="/guides/" className="font-semibold text-link hover:underline">All guides</Link></div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{GUIDES.slice(0, 4).map((guide) => <GuideCard key={guide.slug} guide={guide} compact />)}</div></section>

        <section id="integrations" className="py-4">
          <h2 className="text-2xl font-bold">Inputs and integrations</h2>
          <p className="mt-1 text-fg-muted">Paste text directly or use a source below. Check Integrations after signing in to see what your team has enabled.</p>
          <div className="mt-4 grid gap-3 lg:grid-cols-[1fr_2fr]">
            {groupByStatus(LANDING_INTEGRATIONS).map(([status, items]) => (
              <div key={status} className="panel p-4">
                <h3 className="flex items-center gap-2 text-[17px] font-semibold">{STATUS_HEADING[status]}</h3>
                <ul className={`mt-3 grid gap-x-5 gap-y-4 ${status === "available" ? "" : "sm:grid-cols-2"}`}>
                  {items.map((item) => {
                    const Icon = integrationIcons[item.key] ?? Link2;
                    return (
                    <li key={item.key} id={item.key} className="flex gap-3 rounded-lg target:soft">
                      <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-pressed"><Icon size={20} aria-hidden /></span>
                      <div>
                      <h4 className="font-semibold">{item.name}</h4>
                      <p className="text-sm text-fg-muted">
                        {item.key === "public_git" ? "Import a public snapshot from GitHub, GitLab or Bitbucket." :
                          item.key === "mcp" ? "Use reviews in an MCP client with an API key." : item.text}
                      </p>
                      </div>
                    </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        </section>

        <div className="grid gap-4 py-4 md:grid-cols-[2fr_3fr]">
          <div className="space-y-4">
            <section id="security" className="panel p-5">
              <h2 className="text-xl font-bold">Security and privacy</h2>
              <ul className="mt-4 space-y-3 text-sm">
                {[
                  "Reviews read source files without running your code.",
                  "Repository imports skip unsafe paths, symbolic links and build folders.",
                  "Cloud inventory connections are optional and use read-only access.",
                  "You can remove sources from your project.",
                ].map(text => (
                  <li key={text} className="flex gap-3"><ShieldCheck size={18} className="shrink-0 text-link" aria-hidden />{text}</li>
                ))}
              </ul>
              <Link href="/security/" className="mt-4 inline-flex font-semibold text-link hover:underline">Security controls</Link>
            </section>
            <section aria-labelledby="pricing-teaser" className="panel p-5">
              <h2 id="pricing-teaser" className="text-xl font-bold">Pricing</h2>
              <p className="mt-1 text-sm text-fg-muted">Every feature is free during launch. Reviews use your own AI key, or the 3-review trial. Paid plans are not on sale yet.</p>
              <Link href="/pricing/" className="mt-3 inline-flex font-semibold text-link hover:underline">See plans</Link>
            </section>
          </div>
          <section id="faq" className="panel divide-y divide-divider px-5">
            <h2 className="py-4 text-xl font-bold">Frequently asked questions</h2>
            {questions.map(([question, answer]) => (
              <details key={question}>
                <summary className="py-3 font-semibold marker:text-link">{question}</summary>
                <p className="pb-4 text-fg-muted">{answer}</p>
              </details>
            ))}
          </section>
        </div>
      </div>
    </PublicShell>
  );
}
