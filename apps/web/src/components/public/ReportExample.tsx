import { ArrowRight, Database, FileCode2, Globe, Server, Lightbulb } from "lucide-react";
import { Badge } from "@/components/ui";

// Illustrate the iac.docker-latest rule in the review analyser without simulating a run.
export function ReportExample() {
  return (
    <article aria-labelledby="example-title" className="panel p-4 sm:p-6">
      <header className="flex items-center gap-3">
        <span className="soft grid size-11 shrink-0 place-items-center rounded-full"><FileCode2 aria-hidden /></span>
        <div>
          <p className="text-xs font-semibold text-link">Example report</p>
          <h2 id="example-title" className="text-xl font-bold">Product review · Orders app</h2>
        </div>
      </header>
      <h3 className="mt-5 text-[17px] font-semibold">Summary</h3>
      <p className="mt-1 text-slate-600 dark:text-slate-400">
        The web app sends orders to a Python API. The API stores them in PostgreSQL.
        Its container image can change between builds.
      </p>
      <h3 className="mt-5 text-[17px] font-semibold">Current architecture</h3>
      <div className="mt-2 grid grid-cols-[1fr_auto_1fr_auto_1fr] items-center rounded-lg bg-slate-50 py-5 text-center text-xs font-semibold dark:bg-slate-950">
        <div><Globe className="mx-auto mb-2 text-link" aria-hidden />Web app</div>
        <ArrowRight size={16} aria-hidden />
        <div><Server className="mx-auto mb-2 text-link" aria-hidden />Python API</div>
        <ArrowRight size={16} aria-hidden />
        <div><Database className="mx-auto mb-2 text-link" aria-hidden />PostgreSQL</div>
      </div>
      <h3 className="mt-5 text-[17px] font-semibold">Findings</h3>
      <details open className="mt-2">
        <summary className="font-semibold marker:text-link"><Badge tone="slate">Low</Badge> Unpinned base image</summary>
        <p className="my-2 text-slate-600 dark:text-slate-400">A new release of the base image could break a build even if the app stays the same.</p>
        <div className="rounded-md bg-slate-50 p-3 dark:bg-slate-950">
          <p className="mb-1 text-xs text-slate-600 dark:text-slate-400">Evidence · Dockerfile</p>
          <code>FROM python:latest</code>
        </div>
        <div className="soft mt-3 flex gap-2 rounded-md p-3">
          <Lightbulb size={20} className="shrink-0" aria-hidden />
          <div><h4 className="font-semibold">Recommendation</h4>
            <p>Pin the image to a specific version or digest so each build uses the same base.</p>
          </div>
        </div>
      </details>
    </article>
  );
}
