"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api, type Finding, type FindingComment, type Member } from "@/lib/api";
import { Avatar } from "@/components/Avatar";
import { Badge, Button, ErrorNotice, Input, Select, Textarea, fmtDate } from "@/components/ui";

/** Local calendar day as YYYY-MM-DD, to compare with a finding's due date. */
export function today(now = new Date()) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

export function memberName(members: Member[] | undefined, id: string | null | undefined) {
  if (!id) return null;
  const m = members?.find((x) => x.user_id === id);
  return m ? m.display_name || m.email : "Former member";
}

/** Assignee and due date chips for the collapsed finding row. */
export function FindingWorkBadges({ f, members, meId }: { f: Finding; members?: Member[]; meId?: string }) {
  const name = memberName(members, f.assignee_id);
  const overdue = !!f.due_date && f.status === "open" && f.due_date < today();
  return (
    <>
      {name && <Badge tone="slate">{f.assignee_id === meId ? "Assigned to you" : name}</Badge>}
      {f.due_date && <Badge tone={overdue ? "amber" : "slate"}>{overdue ? "Overdue · " : "Due "}{f.due_date}</Badge>}
    </>
  );
}

/** Assign a finding to a member, set a due date, and keep a short comment thread (ASM-F-019). */
export function FindingWork({ f, members, canTriage }: { f: Finding; members?: Member[]; canTriage: boolean }) {
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const comments = useQuery({
    queryKey: ["finding-comments", f.id],
    queryFn: () => api<FindingComment[]>(`/api/v1/findings/${f.id}/comments`),
  });
  const patch = useMutation({
    mutationFn: (body: { assignee_id?: string | null; due_date?: string | null }) =>
      api<Finding>(`/api/v1/findings/${f.id}`, { method: "PATCH", body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["findings", f.review_id] }),
  });
  const add = useMutation({
    mutationFn: (body: string) => api<FindingComment>(`/api/v1/findings/${f.id}/comments`, { body: { body } }),
    onSuccess: () => {
      setText("");
      qc.invalidateQueries({ queryKey: ["finding-comments", f.id] });
    },
  });
  const assignee = memberName(members, f.assignee_id);
  return (
    <div className="space-y-2 border-t border-divider pt-3" aria-label="Assignment and comments">
      {canTriage ? (
        <div className="flex flex-wrap items-center gap-2">
          <Select
            className="w-auto!"
            aria-label="Assignee"
            value={f.assignee_id ?? ""}
            disabled={patch.isPending || !members}
            onChange={(e) => patch.mutate({ assignee_id: e.target.value || null })}
          >
            <option value="">Unassigned</option>
            {f.assignee_id && !members?.some((m) => m.user_id === f.assignee_id) && <option value={f.assignee_id}>{assignee}</option>}
            {members?.map((m) => <option key={m.user_id} value={m.user_id}>{m.display_name || m.email}</option>)}
          </Select>
          <Input
            type="date"
            aria-label="Due date"
            className="w-auto!"
            value={f.due_date ?? ""}
            disabled={patch.isPending}
            onChange={(e) => patch.mutate({ due_date: e.target.value || null })}
          />
        </div>
      ) : (
        <p className="text-xs text-fg-muted">
          {assignee ? `Assigned to ${assignee}` : "Unassigned"}
          {f.due_date ? ` · due ${f.due_date}` : ""}
        </p>
      )}
      <ErrorNotice error={patch.error} />
      <div>
        <p className="text-sm font-medium">Comments{comments.data?.length ? ` (${comments.data.length})` : ""}</p>
        {comments.error ? <ErrorNotice error={comments.error} onRetry={() => comments.refetch()} /> : comments.data && comments.data.length > 0 ? (
          <ul className="mt-1 space-y-2">
            {comments.data.map((c) => (
              <li key={c.id} className="flex items-start gap-2">
                <Avatar size="sm" name={c.author_name ?? "Former member"} id={c.author_id ?? c.id} />
                <div className="min-w-0">
                  <div className="w-fit max-w-full rounded-[18px] bg-field px-3 py-2 text-sm">
                    <span className="block font-semibold">{c.author_name ?? "Former member"}</span>
                    <p className="whitespace-pre-wrap break-words">{c.body}</p>
                  </div>
                  <span className="ml-3 text-xs text-fg-muted">{fmtDate(c.created_at)}</span>
                </div>
              </li>
            ))}
          </ul>
        ) : comments.isLoading ? null : <p className="text-xs text-fg-muted">No comments yet.</p>}
      </div>
      {canTriage && (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (text.trim()) add.mutate(text.trim());
          }}
        >
          <Textarea aria-label="Add a comment" placeholder="Add a comment" rows={2} maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} />
          <Button type="submit" variant="secondary" disabled={add.isPending || !text.trim()}>Comment</Button>
          <ErrorNotice error={add.error} />
        </form>
      )}
    </div>
  );
}
