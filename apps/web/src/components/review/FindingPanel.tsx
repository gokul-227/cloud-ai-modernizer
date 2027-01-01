"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { Flame, MessageSquare, Timer } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button, ErrorNotice, Input, sentence } from "@/components/ui";
import { AREA_LABEL, api, type Finding, type FindingTicket, type Integration, type Member } from "@/lib/api";
import { findingMeta } from "@/lib/reviewDetails";
import { FindingWork, FindingWorkBadges } from "./FindingWork";
import { TicketControl } from "./TicketControl";
import { AREA_ICON, AREA_TONE, RISK_LABEL, jobLabel } from "./areaArt";

/** One finding as a readable page: what is wrong, where, how to fix, then one main decision. */
export function FindingPanel({ f, trackers, tickets, onDecision, canTriage, members, meId, packages }: {
  f: Finding;
  trackers: Integration[];
  tickets: FindingTicket[];
  onDecision?: (saved: Finding, before: Finding) => void;
  canTriage: boolean;
  members?: Member[];
  meId?: string;
  packages?: ReactNode;
}) {
  const qc = useQueryClient();
  const [reason, setReason] = useState("");
  const meta = findingMeta(f);
  const Icon = AREA_ICON[f.area] ?? Flame;
  const update = useMutation({
    mutationFn: (status: Finding["status"]) =>
      api<Finding>(`/api/v1/findings/${f.id}`, { method: "PATCH", body: { status, reason: status === "dismissed" ? reason.trim() : null } }),
    onSuccess: async (saved) => {
      setReason("");
      onDecision?.(saved, f);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["findings", f.review_id] }),
        qc.invalidateQueries({ queryKey: ["reviews"] }),
      ]);
    },
  });
  const places = f.evidence.filter((e) => e.path || e.url || e.source);
  const grouped = meta.manifests.length > 0 || meta.advisories.length > 0;
  return (
    <article className="fd" data-tone={AREA_TONE[f.area] ?? "orange"}>
      <header className="fd-head">
        <span className="fd-icon" aria-hidden><Icon /></span>
        <p className="fd-chips">
          <span data-severity={f.severity}><Flame size={16} aria-hidden />{RISK_LABEL[f.severity]}</span>
          <span><Timer size={16} aria-hidden />{jobLabel(f.effort)}</span>
          <span>{AREA_LABEL[f.area]}</span>
          {f.status !== "open" && <span data-status={f.status}>{sentence(f.status)}</span>}
          {f.origin === "ai" && <span>AI · {Math.round(f.confidence * 100)}% sure</span>}
          {meta.needsVerification && <span>Needs verification</span>}
          {tickets.map((t) => <span key={t.id ?? t.external_key}>{t.external_key}</span>)}
        </p>
        <h2>{f.title}</h2>
      </header>

      <section className="fd-block" aria-labelledby={`fd-what-${f.id}`}>
        <h3 id={`fd-what-${f.id}`}>What is wrong</h3>
        <p>{f.description}</p>
        {meta.needsVerification && (
          <p className="fd-note">
            Not counted in the score: {meta.needsVerification.reason ?? "no cited line shows this issue."}
            {meta.needsVerification.claimedSeverity && ` The AI rated it ${meta.needsVerification.claimedSeverity}.`}
          </p>
        )}
        {(meta.cwe.length > 0 || meta.owasp.length > 0) && (
          <p className="fd-tags" aria-label="Classification">
            {meta.cwe.map((c) => (
              <a key={c} href={`https://cwe.mitre.org/data/definitions/${c.replace(/\D/g, "")}.html`} target="_blank" rel="noreferrer">{c}</a>
            ))}
            {meta.owasp.map((o) => <span key={o}>OWASP {o}</span>)}
          </p>
        )}
      </section>

      {(places.length > 0 || grouped) && <section className="fd-block" aria-labelledby={`fd-where-${f.id}`}>
        <h3 id={`fd-where-${f.id}`}>Where</h3>
        {grouped ? <>
          {meta.manifests.length > 0 && <ul className="fd-code">{meta.manifests.map((m) => <li key={m}><code>{m}</code></li>)}</ul>}
          {meta.advisories.length > 0 && <p className="fd-tags">{meta.advisories.map((a) => a.url
            ? <a key={a.id} href={a.url} target="_blank" rel="noreferrer">{a.id}</a> : <span key={a.id}>{a.id}</span>)}</p>}
        </> : <ul className="fd-code">
          {places.map((e, i) => e.url
            ? <li key={i}><a href={e.url} target="_blank" rel="noreferrer">{e.id ?? e.url}</a></li>
            : <li key={i}>
              <b>{e.path ?? e.source}{e.line ? `:${e.line}` : ""}</b>
              {e.snippet && <pre><code>{e.snippet}</code></pre>}
            </li>)}
        </ul>}
      </section>}

      <section className="fd-block fd-fix" aria-labelledby={`fd-fix-${f.id}`}>
        <h3 id={`fd-fix-${f.id}`}>How to fix</h3>
        <p>{f.recommendation}</p>
      </section>

      {meta.aiContext.length > 0 && (
        <details className="fd-fold">
          <summary>AI review also noted ({meta.aiContext.length})</summary>
          <ul>
            {meta.aiContext.map((c, i) => (
              <li key={i}><b>{c.title}</b>{!c.verified && " (location not verified)"}: {c.text}</li>
            ))}
          </ul>
        </details>
      )}
      {packages}
      {f.status_reason && <p className="fd-note">Reason: {f.status_reason}</p>}

      {canTriage && <div className="fd-actions">
        {f.status !== "fixed" && <Button disabled={update.isPending} onClick={() => update.mutate("fixed")}>Mark fixed</Button>}
        {f.status !== "accepted" && <Button variant="secondary" disabled={update.isPending} onClick={() => update.mutate("accepted")}>Accept</Button>}
        {f.status !== "open" && <Button variant="secondary" disabled={update.isPending} onClick={() => update.mutate("open")}>Reopen</Button>}
        {f.status !== "dismissed" && <details className="fd-dismiss">
          <summary>Not relevant?</summary>
          <div>
            <Input aria-label="Reason for dismissing" placeholder="Why it does not apply" value={reason} onChange={(e) => setReason(e.target.value)} />
            <Button variant="ghost" disabled={update.isPending || !reason.trim()} title={reason.trim() ? undefined : "Give a reason first"} onClick={() => update.mutate("dismissed")}>Dismiss</Button>
          </div>
        </details>}
      </div>}
      <ErrorNotice error={update.error} />

      <details className="fd-fold fd-discuss">
        <summary><MessageSquare size={18} aria-hidden />Discuss and assign <FindingWorkBadges f={f} members={members} meId={meId} /></summary>
        <FindingWork f={f} members={members} canTriage={canTriage} />
        {canTriage && !trackers.length && !tickets.length && <Link className="action soft" href="/app/integrations/">Connect a ticket tracker</Link>}
        {((canTriage && trackers.length > 0) || tickets.length > 0) && <TicketControl f={f} trackers={canTriage ? trackers : []} tickets={tickets} />}
      </details>
    </article>
  );
}
