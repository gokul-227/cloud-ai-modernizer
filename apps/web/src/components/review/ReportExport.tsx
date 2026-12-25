"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Badge, Button, Card, ErrorNotice, Loading, Select, fmtDate, sentence } from "@/components/ui";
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
    <Card title="Export and share">
      <div className="space-y-4 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-slate-500">Download:</span>
          {EXPORT_FORMATS.map((f) => (
            <Button
              key={f.key}
              variant="secondary"
              loading={download.isPending && download.variables === f.key}
              onClick={() => download.mutate(f.key)}
            >
              {f.label}
            </Button>
          ))}
        </div>
        <p className="text-xs text-slate-500">Need a PDF? Download the HTML report, open it in your browser, choose Print and then Save as PDF. It is laid out for A4 pages.</p>
        {download.isSuccess && <p role="status">Download requested.</p>}
        <ErrorNotice error={download.error} />
        {canShare && <div className="flex flex-wrap items-center gap-2">
          <span className="text-slate-500">Read-only link, expires in</span>
          <Select className="sm:w-40" aria-label="Link expiry" value={days} onChange={(e) => setDays(Number(e.target.value))}>
            {SHARE_DAYS.map((d) => <option key={d} value={d}>{d} day{d === 1 ? "" : "s"}</option>)}
          </Select>
          <Button loading={create.isPending} onClick={() => create.mutate()}>Create share link</Button>
        </div>}
        <ErrorNotice error={create.error} />
        {created && (
          <div className="flex flex-wrap items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 p-2 dark:border-emerald-900 dark:bg-emerald-950">
            <input readOnly aria-label="Share link" className="min-w-0 flex-1 bg-transparent font-mono text-xs" value={link} onFocus={(e) => e.target.select()} />
            <Button
              variant="secondary"
              onClick={async () => {
                try { await navigator.clipboard.writeText(link); setCopyStatus("Copied"); }
                catch { setCopyStatus("Select the link to copy it manually."); }
              }}
            >
              Copy
            </Button>
            {copyStatus && <span role="status">{copyStatus}</span>}
            <span className="w-full text-xs text-slate-500">Anyone with this link can view the report until it expires or is revoked. It is shown only once.</span>
          </div>
        )}
        {shares.isLoading && <Loading label="Loading links" />}
        <ErrorNotice error={shares.error} onRetry={() => shares.refetch()} />
        {shares.data?.length === 0 && <p>No shared links yet</p>}
        {shares.data && shares.data.length > 0 && (
          <ul className="space-y-1" aria-label="Share links">
            {links.items?.map((s) => {
              const state = shareState(s);
              return (
                <li key={s.id} className="flex flex-wrap items-center gap-2 text-xs">
                  <code>…{s.token_hint}</code>
                  <Badge tone={state === "active" ? "green" : "slate"}>{sentence(state)}</Badge>
                  <span className="text-slate-500">
                    created {fmtDate(s.created_at)} · expires {fmtDate(s.expires_at)} · {s.access_count} view{s.access_count === 1 ? "" : "s"}
                  </span>
                  {canShare && state === "active" && (
                    <Button variant="ghost" className="px-2 py-0.5 text-xs" loading={revoke.isPending && revoke.variables === s.id} onClick={() => revoke.mutate(s.id)}>
                      Revoke
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <ListFooter {...links.footer} />
        {revoke.isSuccess && <p role="status">Share link revoked.</p>}
        <ErrorNotice error={revoke.error} />
      </div>
    </Card>
  );
}
