import { publicMetadata, siteJsonLd } from "@/lib/publicPages";
import { JsonLd } from "@/components/public/JsonLd";
import { ArrowRight, ClipboardList, Bot, Bug, ChartLine, Cloud, CloudCog, Coins, FileArchive, FileSearch, FolderGit2, GitBranch, GitMerge, KanbanSquare, Lightbulb, Link2, ListChecks, MessageSquare, MessagesSquare, Network, ShieldCheck, Workflow } from "lucide-react";
import Link from "next/link";
import { GuideCover } from "@/components/public/GuideCover";
import { PublicShell } from "@/components/public/PublicShell";
import { ReportExample } from "@/components/public/ReportExample";
import { ModernizerIllustration } from "@/components/public/ModernizerIllustration";
import { GUIDES } from "@/lib/guides";
import { LANDING_INTEGRATIONS, STATUS_HEADING, groupByStatus } from "@/lib/landing";

export const metadata = publicMetadata("/");

const tiles = ["from-blue-500 to-cyan-400", "from-violet-500 to-indigo-500", "from-emerald-500 to-teal-400", "from-rose-500 to-orange-400", "from-amber-500 to-orange-400", "from-pink-500 to-fuchsia-500"];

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
    <Link href="/login/" className="action bg-brand-600 text-white hover:bg-brand-700 max-sm:w-full">
      Start free <ArrowRight size={18} aria-hidden />
    </Link>
  );
}

export default function Landing() {
  return (
    <PublicShell landing>
      {siteJsonLd().map((data) => <JsonLd key={data["@type"]} data={data} />)}
      <div className="mx-auto max-w-7xl px-3 sm:px-6 lg:px-10">
        <section aria-labelledby="hero" className="public-hero grid items-center gap-6 overflow-hidden rounded-2xl px-5 py-7 sm:px-8 md:grid-cols-[4fr_5fr] lg:gap-10">
          <div>
            <p className="flex items-center gap-2 font-semibold text-link"><Cloud aria-hidden /> Cloud modernisation</p>
            <h1 id="hero" className="mt-3 max-w-xl text-3xl font-bold tracking-tight sm:text-4xl lg:text-5xl">Make your next cloud move with evidence.</h1>
            <p className="mt-3 max-w-md text-slate-600 dark:text-slate-400">
              See how your system fits together, what could break and what to fix first.
              Compare a move to AWS, Azure or Google Cloud before you commit.
            </p>
            <p className="mt-3 font-medium">Free during launch — bring your own AI key</p>
            <div className="my-5 flex flex-wrap gap-2">
              <StartReview />
              <Link href="/quick-scan/" className="action soft max-sm:w-full"><FileSearch size={18} /> Quick scan without sign-in</Link>
              <a href="#report" className="action bg-slate-100 hover:brightness-95 max-sm:w-full dark:bg-slate-800">See what you get</a>
            </div>
            <ul className="space-y-3">
              {[
                { icon: ClipboardList, text: "Start with a description, ZIP file or repository", tile: tiles[0] },
                { icon: ShieldCheck, text: "Your code is read without running it", tile: tiles[2] },
                { icon: Cloud, text: "No cloud account needed", tile: tiles[1] },
              ].map(({ icon: Icon, text, tile }) => (
                <li key={text} className="flex items-center gap-3">
                  <span className={`color-tile grid size-9 shrink-0 place-items-center rounded-full bg-gradient-to-br ${tile} text-white`}><Icon size={20} aria-hidden /></span>
                  {text}
                </li>
              ))}
            </ul>
          </div>
          <div className="animate-in"><ModernizerIllustration /></div>
        </section>

        <section aria-label="Modernisation workflow" className="my-5 grid gap-3 sm:grid-cols-3">
          {[["3-review trial", "Try the review workflow before choosing a provider", "text-blue-700 dark:text-blue-300", "#0866ff"], ["Bring your own AI key", "You control the AI provider and its usage", "text-violet-700 dark:text-violet-300", "#7651d5"], ["Read only analysis", "Source files are inspected without running your code", "text-emerald-700 dark:text-emerald-300", "#21864a"]].map(([title, body, tone, fg]) => <div key={title} className="panel p-4" style={{ borderTop: `4px solid ${fg}` }}><h2 className={`font-bold ${tone}`}>{title}</h2><p className="mt-1 text-slate-600 dark:text-slate-400">{body}</p></div>)}
        </section>
        <section id="example" className="my-5"><ReportExample /></section>

        <section id="how" className="py-5">
          <h2 className="mb-3 text-xl font-bold">How it works</h2>
          <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map(({ icon: Icon, title, text }, index) => (
              <li key={title} className="panel border-t-4 border-brand-500 p-4">
                <div className="mb-3 flex items-center gap-2 text-xs font-semibold text-link"><span className={`color-tile grid size-10 place-items-center rounded-xl bg-gradient-to-br ${tiles[index]} text-white`}><Icon size={20} aria-hidden /></span>Step {index + 1}</div>
                <h3 className="text-[17px] font-semibold">{title}</h3>
                <p className="mt-1 text-slate-600 dark:text-slate-400">{text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="my-5 grid gap-4 lg:grid-cols-[1.15fr_.85fr]">
          <div className="panel p-5"><h2 className="text-xl font-bold">Compare cloud directions</h2><p className="mt-1 text-slate-600 dark:text-slate-400">Review trade-offs from the same source evidence.</p><div className="mt-4 overflow-x-auto"><table className="w-full text-left"><thead><tr className="border-b border-slate-200 text-sm dark:border-slate-700"><th className="p-2">Cloud</th><th className="p-2">Design focus</th><th className="p-2">Estimate</th></tr></thead><tbody>{[["AWS", "Broad managed service options", "Shown when verified data is available"], ["Azure", "Microsoft ecosystem integration", "Shown when verified data is available"], ["Google Cloud", "Data and container platforms", "Shown when verified data is available"]].map(([cloud, focus, estimate], i) => <tr key={cloud} className="border-b border-slate-100 last:border-0 dark:border-slate-800"><td className="p-2"><span className={`mr-2 inline-block size-3 rounded-full ${["bg-orange-400", "bg-sky-500", "bg-green-500"][i]}`} />{cloud}</td><td className="p-2">{focus}</td><td className="p-2 text-slate-600 dark:text-slate-400">{estimate}</td></tr>)}</tbody></table></div></div>
          <div className="panel p-5"><h2 className="text-xl font-bold">Languages and frameworks</h2><p className="mt-1 text-slate-600 dark:text-slate-400">Static checks cover common application stacks.</p><div className="mt-4 grid grid-cols-3 gap-2">{["TypeScript", "Python", "Java", "Go", "PHP", "Ruby", "Docker", "Kubernetes", "Terraform"].map((item, i) => <span key={item} className={`rounded-lg px-2 py-3 text-center text-xs font-semibold ${["bg-blue-100 text-blue-800", "bg-emerald-100 text-emerald-800", "bg-orange-100 text-orange-800", "bg-violet-100 text-violet-800"][i%4]}`}>{item}</span>)}</div></div>
        </section>

        <section className="my-5"><h2 className="mb-3 text-xl font-bold">Guides for the work ahead</h2><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{GUIDES.slice(0,4).map((guide,i)=><Link key={guide.slug} href={guide.path} className="panel overflow-hidden p-3 transition hover:-translate-y-0.5"><GuideCover variant={i} /><div className="p-2 pt-3"><span className="text-xs font-semibold text-link">{guide.category}</span><h3 className="mt-1 text-[17px] font-bold">{guide.headline}</h3><p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{guide.summary}</p></div></Link>)}</div></section>

        <section id="report" className="panel my-4 p-5">
          <h2 className="text-xl font-bold">What you get</h2>
          <p className="mt-1 text-slate-600 dark:text-slate-400">Report sections depend on your sources, product stage and which checks finish.</p>
          <ul className="mt-5 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {outputs.map(({ icon: Icon, title, text }, index) => (
              <li key={title} className="flex gap-3">
                <span className={`color-tile grid size-10 shrink-0 place-items-center rounded-full bg-gradient-to-br ${tiles[index]} text-white`}><Icon size={21} aria-hidden /></span>
                <div><h3 className="text-[17px] font-semibold">{title}</h3>
                  <p className="text-slate-600 dark:text-slate-400">{text}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section id="integrations" className="py-5">
          <h2 className="text-xl font-bold">Inputs and integrations</h2>
          <p className="mt-1 text-slate-600 dark:text-slate-400">Paste text directly or use a source below. Check Integrations after signing in to see what your team has enabled.</p>
          <div className="mt-4 space-y-3">
            {groupByStatus(LANDING_INTEGRATIONS).map(([status, items]) => (
              <div key={status} className="panel p-4">
                <h3 className="text-[17px] font-semibold">{STATUS_HEADING[status]}</h3>
                <ul className="mt-3 grid gap-x-5 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
                  {items.map((item, index) => {
                    const Icon = integrationIcons[item.key] ?? Link2;
                    return (
                    <li key={item.key} id={item.key} className="flex gap-3 rounded-lg target:soft">
                      <span className={`color-tile grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br ${tiles[index % tiles.length]} text-white`}><Icon size={20} aria-hidden /></span>
                      <div>
                      <h4 className="font-semibold">{item.name}</h4>
                      <p className="text-slate-600 dark:text-slate-400">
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
          <section id="security" className="panel p-5">
            <h2 className="text-xl font-bold">Security and privacy</h2>
            <ul className="mt-4 space-y-4">
              {[
                "Reviews read source files without running your code.",
                "Repository imports skip unsafe paths, symbolic links and build folders.",
                "Cloud inventory connections are optional and use read-only access.",
                "You can remove sources from your project.",
              ].map(text => (
                <li key={text} className="flex gap-3"><ShieldCheck size={20} className="shrink-0 text-link" aria-hidden />{text}</li>
              ))}
            </ul>
          </section>
          <section id="faq" className="panel divide-y divide-slate-200 px-5 dark:divide-slate-800">
            <h2 className="py-4 text-xl font-bold">Frequently asked questions</h2>
            {questions.map(([question, answer]) => (
              <details key={question}>
                <summary className="py-3 font-semibold marker:text-link">{question}</summary>
                <p className="pb-4 text-slate-600 dark:text-slate-400">{answer}</p>
              </details>
            ))}
          </section>
        </div>
      </div>
    </PublicShell>
  );
}
