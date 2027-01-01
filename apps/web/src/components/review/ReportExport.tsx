"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Braces, Copy, FileText, Globe, Link2, type LucideIcon } from "lucide-react";
import { Badge, Button, ErrorNotice, Loading, fmtDate, sentence } from "@/components/ui";
import "./report.css";
import { api } from "@/lib/api";
import {
  EXPORT_FORMATS,
  SHARE_DAYS,
  downloadExport,
  shareState,
  shareUrl,
  type ExportFormat,
  type ReviewShare,
  type ReviewShareCreated,
} from "@/lib/reportExport";
import { ListFooter } from "@/components/ListFooter";
import { useSteps } from "@/lib/lists";

const FORMAT_ICON: Record<ExportFormat, LucideIcon> = { md: FileText, html: Globe, json: Braces };
const FORMAT_USE: Record<ExportFormat, string> = {
  md: "For wikis, tickets and pull requests",
  html: "Open in a browser, then Print and Save as PDF (A4)",
  json: "For scripts and other tools",
};

/** Export the review report (Markdown / HTML / JSON) and manage read-only share links. */
export function ReportExport({ reviewId, canShare = true }: { reviewId: string; canShare?: boolean }) {
  const qc = useQueryClient();
  const [days, setDays] = useState<number>(7);
  const [created, setCreated] = useState<ReviewShareCreated | null>(null);
  const [copyStatus, setCopyStatus] = useState("");
  const download = useMutation({ mutationFn: (f: ExportFormat) => downloadExport(reviewId, f) });
  const shares = useQuery({
    queryKey: ["review-shares", reviewId],
    queryFn: () => api<ReviewShare[]>(`/api/v1/reviews/${reviewId}/shares`),
  });
  const links = useSteps(shares.data);
  const create = useMutation({
    mutationFn: () => api<ReviewShareCreated>(`/api/v1/reviews/${reviewId}/share`, { body: { expires_in_days: days } }),
    onSuccess: (s) => {
      setCreated(s);
      setCopyStatus("");
      qc.invalidateQueries({ queryKey: ["review-shares", reviewId] });
    },
  });
  const revoke = useMutation({
    mutationFn: (id: string) => api<void>(`/api/v1/reviews/${reviewId}/shares/${id}`, { method: "DELETE" }),
    onSuccess: (_, id) => {
      if (created?.id === id) setCreated(null);
      qc.invalidateQueries({ queryKey: ["review-shares", reviewId] });
    },
  });
  const link = created ? shareUrl(created.path) : "";
  return (
    <div className="ex">
      <section className="ex-block" aria-labelledby="ex-download">
        <h2 id="ex-download">Download the report</h2>
        <ul className="ex-formats">
          {EXPORT_FORMATS.map((f) => {
            const Icon = FORMAT_ICON[f.key];
            return <li key={f.key}>
              <button type="button" data-format={f.key} disabled={download.isPending} aria-busy={download.isPending && download.variables === f.key || undefined} onClick={() => download.mutate(f.key)}>
                <Icon aria-hidden />
                <span><b>{f.label}</b><span>{FORMAT_USE[f.key]}</span></span>
              </button>
            </li>;
          })}
        </ul>
        {download.isSuccess && <p role="status" className="ex-ok">Download started: {EXPORT_FORMATS.find(f => f.key === download.variables)?.label}.</p>}
        <ErrorNotice error={download.error} />
      </section>

      <section className="ex-block" aria-labelledby="ex-share">
        <h2 id="ex-share">Share a read-only link</h2>
        {canShare ? <>
          <fieldset className="ex-days">
            <legend>Link expiry</legend>
            {SHARE_DAYS.map((d) => <label key={d}>
              <input type="radio" name="expiry" className="sr-only" checked={days === d} onChange={() => setDays(d)} />
              {d} day{d === 1 ? "" : "s"}
            </label>)}
          </fieldset>
          <Button loading={create.isPending} onClick={() => create.mutate()}><Link2 size={18} aria-hidden />Create share link</Button>
        </> : <p className="text-fg-muted">People who can run reviews on this project create share links.</p>}
        <ErrorNotice error={create.error} />
        {created && (
          <div className="ex-link">
            <input readOnly aria-label="Share link" value={link} onFocus={(e) => e.target.select()} />
            <Button
              onClick={async () => {
                try { await navigator.clipboard.writeText(link); setCopyStatus("Copied"); }
                catch { setCopyStatus("Select the link to copy it manually."); }
              }}
            >
              <Copy size={18} aria-hidden />Copy
            </Button>
            {copyStatus && <span role="status">{copyStatus}</span>}
            <p>Anyone with this link can view the report until it expires or is revoked. It is shown only once.</p>
          </div>
        )}
        {shares.isLoading && <Loading label="Loading links" />}
        <ErrorNotice error={shares.error} onRetry={() => shares.refetch()} />
        {shares.data?.length === 0 && !created && <p className="text-fg-muted">No shared links yet.</p>}
        {shares.data && shares.data.length > 0 && (
          <ul className="ex-links" aria-label="Share links">
            {links.items?.map((s) => {
              const state = shareState(s);
              return (
                <li key={s.id} data-state={state}>
                  <span className="ex-link-icon" aria-hidden><Link2 /></span>
                  <span className="min-w-0 flex-1">
                    <b>Link …{s.token_hint}</b> <Badge tone={state === "active" ? "green" : "slate"}>{sentence(state)}</Badge>
                    <span className="block text-fg-muted">Created {fmtDate(s.created_at)} · expires {fmtDate(s.expires_at)} · {s.access_count} view{s.access_count === 1 ? "" : "s"}</span>
                  </span>
                  {canShare && state === "active" && (
                    <Button variant="secondary" loading={revoke.isPending && revoke.variables === s.id} onClick={() => revoke.mutate(s.id)}>
                      Revoke
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <ListFooter {...links.footer} />
        {revoke.isSuccess && <p role="status" className="ex-ok">Link revoked. It no longer opens the report.</p>}
        <ErrorNotice error={revoke.error} />
      </section>
    </div>
  );
}
