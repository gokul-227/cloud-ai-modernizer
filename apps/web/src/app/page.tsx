import { publicMetadata } from "@/lib/publicPages";
import { ArrowRight, ClipboardList, Cloud, Coins, FileSearch, Lightbulb, Link2, Network, ShieldCheck, ListChecks } from "lucide-react";
import Link from "next/link";
import { BRAND } from "@/components/Brand";
import { PublicShell } from "@/components/public/PublicShell";
import { ReportExample } from "@/components/public/ReportExample";
import { LANDING_INTEGRATIONS, STATUS_HEADING, groupByStatus } from "@/lib/landing";

export const metadata = publicMetadata("/");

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
      <div className="mx-auto max-w-7xl px-3 sm:px-6 lg:px-10">
        <section aria-labelledby="hero" className="grid items-center gap-6 py-6 md:min-h-[calc(100svh-7rem)] md:grid-cols-[4fr_5fr] lg:min-h-[calc(100svh-3.5rem)] lg:gap-16">
          <div>
            <p className="flex items-center gap-2 font-semibold text-link"><Cloud aria-hidden /> Cloud modernisation</p>
            <h1 id="hero" className="mt-3 max-w-sm text-2xl font-bold">Review your code and plan your move to the cloud</h1>
            <p className="mt-3 max-w-md text-slate-600 dark:text-slate-400">
              See how your system fits together, what could break and what to fix first.
              Compare a move to AWS, Azure or Google Cloud before you commit.
            </p>
            <p className="mt-3 font-medium">Free during launch — bring your own AI key</p>
            <div className="my-5 flex flex-wrap gap-2">
              <StartReview />
              <a href="#report" className="action bg-slate-100 hover:brightness-95 max-sm:w-full dark:bg-slate-800">See what you get</a>
            </div>
            <ul className="space-y-3">
              {[
                { icon: ClipboardList, text: "Start with a description, ZIP file or repository" },
                { icon: ShieldCheck, text: "Your code is read without running it" },
                { icon: Cloud, text: "No cloud account needed" },
              ].map(({ icon: Icon, text }) => (
                <li key={text} className="flex items-center gap-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-slate-100 dark:bg-slate-800"><Icon size={20} aria-hidden /></span>
                  {text}
                </li>
              ))}
            </ul>
          </div>
          <ReportExample />
        </section>

        <section id="how" className="py-5">
          <h2 className="mb-3 text-xl font-bold">How it works</h2>
          <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map(({ icon: Icon, title, text }, index) => (
              <li key={title} className="panel p-4">
                <div className="mb-3 flex items-center gap-2 text-xs font-semibold text-link"><Icon size={20} aria-hidden />Step {index + 1}</div>
                <h3 className="text-[17px] font-semibold">{title}</h3>
                <p className="mt-1 text-slate-600 dark:text-slate-400">{text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="report" className="panel my-4 p-5">
          <h2 className="text-xl font-bold">What you get</h2>
          <p className="mt-1 text-slate-600 dark:text-slate-400">Report sections depend on your sources, product stage and which checks finish.</p>
          <ul className="mt-5 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {outputs.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex gap-3">
                <span className="soft grid size-10 shrink-0 place-items-center rounded-full"><Icon size={21} aria-hidden /></span>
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
          <div className="mt-4 grid items-start gap-3 lg:grid-cols-3">
            {groupByStatus(LANDING_INTEGRATIONS).map(([status, items]) => (
              <div key={status} className="panel p-4">
                <h3 className="text-[17px] font-semibold">{STATUS_HEADING[status]}</h3>
                {status === "needs_platform_setup" && <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">Live connections are unverified here.</p>}
                <ul className="divide-y divide-slate-200 dark:divide-slate-800">
                  {items.map(item => (
                    <li key={item.key} id={item.key} className="py-3 last:pb-0 target:soft">
                      <h4 className="font-semibold">{item.name}</h4>
                      <p className="text-slate-600 dark:text-slate-400">
                        {item.key === "public_git" ? "Import a public snapshot from GitHub, GitLab or Bitbucket." :
                          item.key === "mcp" ? "Use reviews in an MCP client with an API key." : item.text}
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>

        <div className="grid items-start gap-4 py-4 md:grid-cols-[2fr_3fr]">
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
        <section className="panel flex flex-wrap items-center justify-between gap-4 p-5">
          <div><h2 className="text-xl font-bold">Ready for your first review?</h2>
            <p className="text-slate-600 dark:text-slate-400">Sign in and describe your product or add your code.</p>
          </div>
          <StartReview />
        </section>
        <footer className="py-6 text-center text-xs text-slate-600 dark:text-slate-400">© {new Date().getFullYear()} {BRAND}</footer>
      </div>
    </PublicShell>
  );
}
