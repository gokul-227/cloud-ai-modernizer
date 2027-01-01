"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { Copy, ScanSearch } from "lucide-react";
import { scan, summary, type Signal } from "@/lib/quickScan";
import { FilePicker } from "@/components/ui";

const colours = {
  High: "bg-rose-100 text-rose-900",
  Medium: "bg-amber-100 text-amber-900",
  Info: "bg-app text-link",
};

type Match = Signal & { source: string };

export function Scanner() {
  const pasted = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const [results, setResults] = useState<Match[]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copy, setCopy] = useState("");
  const [hasInput, setHasInput] = useState(false);

  function reset() {
    setHasInput(Boolean(pasted.current?.value || picker.current?.files?.length));
    setResults(undefined);
    setError("");
    setCopy("");
  }

  async function run() {
    reset();
    setBusy(true);
    try {
      const files = Array.from(picker.current?.files ?? []);
      const snippet = pasted.current?.value ?? "";
      if (!files.length && !snippet.trim()) throw new Error("Paste code or choose a file first.");
      if (files.length > 10 || files.reduce((n, file) => n + file.size, new Blob([snippet]).size) > 512000) {
        throw new Error("Choose up to 10 files and keep all input within 500 KiB.");
      }
      const matches: Match[] = [];
      const warnings: string[] = [];
      let completeInputs = 0;
      function inspect(text: string, label: string, name = "") {
        try {
          const before = warnings.length;
          const signals = scan(text, name, message => warnings.push(label + " · " + message));
          if (warnings.length === before) completeInputs++;
          const source = name ? label + " · " + name : label;
          matches.push(...signals.map(signal => ({ ...signal, source })));
        } catch {
          warnings.push(label + " · Choose non-empty text files only.");
        }
      }
      if (snippet.trim()) inspect(snippet, "Pasted code");
      for (const [i, file] of files.entries()) {
        const label = "File " + (i + 1);
        try {
          inspect(await file.text(), label, file.name);
        } catch {
          warnings.push(label + " · Could not read this file. Select it again.");
        }
      }
      setError(warnings.join(" "));
      if (!completeInputs && !matches.length) return;
      const order = { High: 0, Medium: 1, Info: 2 };
      setResults(matches.sort((a, b) => order[a.severity] - order[b.severity]));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not scan this input.");
    } finally {
      setBusy(false);
    }
  }

  const shareText = summary(results ?? [], !!error);
  return <>
    <section className="panel space-y-4 p-5 sm:p-6">
      <label className="block font-semibold" htmlFor="snippet">Paste code or a manifest</label>
      <textarea id="snippet" rows={6} disabled={busy} onChange={reset} ref={pasted}
        autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false}
        className="block w-full rounded-lg bg-slate-950 p-4 font-mono text-sm text-white placeholder:text-slate-300"
        placeholder="Paste plain text here. Remove credentials first." />
      <label className="block space-y-2 text-sm"><span className="block">Or choose local text files · Up to 10 files, 500 KiB total</span>
        <FilePicker ref={picker} multiple disabled={busy} onChange={reset} prompt="Choose text files" note="Or drop them here. They stay in this tab." />
      </label>
      <div className="flex flex-wrap gap-2">
        <button className="action brand-gradient hover:brightness-110" disabled={busy} onClick={run}><ScanSearch size={18} />{busy ? "Scanning…" : "Scan locally"}</button>
        {!hasInput && <button className="action soft min-h-11" disabled={busy} onClick={() => {
          if (!pasted.current || pasted.current.value || picker.current?.files?.length) return;
          pasted.current.value = 'items = ["apple", "pear"]\nfor item in items:\n    print item';
          void run();
        }}>Scan Python example</button>}
        <button className="action soft" disabled={busy} onClick={() => {
          if (pasted.current) pasted.current.value = "";
          if (picker.current) picker.current.value = "";
          reset();
        }}>Clear</button>
      </div>
      {error && <p role="alert" className="font-semibold text-red-800 dark:text-red-200">{error}</p>}
    </section>
    {results && <section className="panel space-y-4 p-5">
      <h2 className="text-xl font-bold"><span role="status">Modernisation report · {results.length} {results.length === 1 ? "signal" : "signals"}</span></h2>
      <p>{error ? "Partial scan. Some checks could not run. " : !results.length && "No rules matched. "}These are static hints. Verify each match and check for risks outside this list.</p>
      {results.map((item, index) => <article key={index} className="space-y-2 rounded-xl bg-slate-50 p-4 dark:bg-slate-900">
        <p className="text-xs [overflow-wrap:anywhere]">{item.source}{item.line && ` · Line ${item.line}`}</p>
        <h3 className="font-bold"><span className={`mr-2 rounded-full px-2 py-1 text-xs ${colours[item.severity]}`}>{item.severity}</span>{item.title}</h3>
        <p>{item.reason}</p><p><strong>Suggested target</strong> · {item.target}</p>
      </article>)}
      <h3 className="font-bold">Share counts only</h3>
      <p className="select-all text-sm [overflow-wrap:anywhere]">{shareText}</p>
      <button className="action soft" onClick={async () => {
        try {
          await navigator.clipboard.writeText(shareText);
          setCopy("Summary copied.");
        } catch { setCopy("Select the summary above to copy it manually."); }
      }}><Copy size={16}/> Copy summary</button>
      <p role="status">{copy}</p>
      <Link href="/login/" className="action brand-gradient w-full text-center hover:brightness-110">Run a full AI review free with your own key</Link>
      <p className="text-sm">Free during launch. Your provider may charge for use. You choose what to submit after sign-up.</p>
    </section>}
  </>;
}
