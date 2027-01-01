"use client";

import { useQuery } from "@tanstack/react-query";
import { Bell, CircleCheck, FileSearch, LoaderCircle, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Menu, MenuItem } from "@/components/Menu";
import { ScoreRing } from "@/components/review/Score";
import { reviewState } from "@/components/review/ReviewRow";
import { ErrorNotice, Loading, fmtDate } from "@/components/ui";
import { api, type Page, type Review } from "@/lib/api";
import { isActive } from "@/lib/lists";

const when = (r: Review) => r.finished_at ?? r.created_at;

/** When this person last opened the list, kept per organization on this device. The first visit starts with nothing new. */
function readSeen(key: string): string {
  try {
    const seen = localStorage.getItem(key);
    if (seen) return seen;
    const now = new Date().toISOString();
    localStorage.setItem(key, now);
    return now;
  } catch { return new Date().toISOString(); }
}

/** The bell in the top bar: which reviews finished, failed or are still running, newest first. */
export function UpdatesMenu({ org }: { org: string }) {
  const key = `acf.updates-seen.${org}`;
  const [seen, setSeen] = useState(() => readSeen(key));
  const reviews = useQuery({
    queryKey: ["reviews", "updates"],
    queryFn: () => api<Page<Review>>("/api/v1/reviews?limit=10"),
    refetchInterval: (q) => (q.state.data?.items?.some(isActive) ? 10_000 : 60_000),
  });
  const items = [...(reviews.data?.items ?? [])].sort((a, b) => when(b).localeCompare(when(a)));
  const isNew = (r: Review) => !isActive(r) && Date.parse(when(r)) > Date.parse(seen);
  const fresh = items.filter(isNew).length;
  const running = items.filter(isActive).length;
  const label = fresh ? `Updates, ${fresh} new` : running ? `Updates, ${running} running` : "Updates";
  const markSeen = () => {
    const now = new Date().toISOString();
    setSeen(now);
    try { localStorage.setItem(key, now); } catch { /* Private mode: the badge returns on the next visit. */ }
  };
  return (
    <Menu label="Updates" width="sm:w-[380px]" trigger={({ open, toggle, id }) => (
      <button type="button" className="round-control relative" aria-label={label} title="Updates" aria-haspopup="menu" aria-expanded={open}
        aria-controls={open ? id : undefined} onClick={() => { if (open) markSeen(); toggle(); }}>
        <Bell size={20} aria-hidden />
        {fresh > 0 && <span aria-hidden className="absolute -top-1 -right-1 grid h-5 min-w-5 place-items-center rounded-full bg-[#b42318] px-1 text-xs font-bold text-white">{fresh}</span>}
        {!fresh && running > 0 && <span aria-hidden className="absolute -top-0.5 -right-0.5 size-3 rounded-full bg-brand-600 ring-2 ring-surface motion-safe:animate-pulse" />}
      </button>
    )}>
      {close => <>
        <p className="px-2 pt-1 pb-2 text-xl font-bold">Updates</p>
        {reviews.isLoading && <Loading label="Loading updates" />}
        {reviews.error && !reviews.data && <ErrorNotice error={reviews.error} onRetry={() => reviews.refetch()} />}
        {reviews.data && !items.length && (
          <div className="brand-gradient rounded-xl p-5 text-center">
            <FileSearch size={36} aria-hidden className="mx-auto" />
            <p className="mt-2 text-lg font-bold">Nothing to report yet</p>
            <p className="mb-3">You hear from us here when a review is ready.</p>
            <Link href="/app/get-started/" onClick={close} className="action bg-white text-[#7a2e0b]">Start a review</Link>
          </div>
        )}
        {items.map(r => {
          const name = r.project_name ?? "Project";
          const running = isActive(r);
          const failed = r.status === "failed";
          return <MenuItem key={r.id} close={() => { markSeen(); close(); }} href={`/app/reviews/detail/?id=${r.id}`}
            hint={running ? reviewState(r) : `${fmtDate(when(r))}${isNew(r) ? " · New" : ""}`}
            icon={running ? <LoaderCircle size={20} aria-hidden className="motion-safe:animate-spin" /> : failed ? <TriangleAlert size={20} aria-hidden /> : r.overall_score == null ? <CircleCheck size={20} aria-hidden /> : <ScoreRing score={r.overall_score} size={36} />}>
            {running ? `Reviewing ${name}` : failed ? `${name} could not be reviewed` : `${name} is ready`}
          </MenuItem>;
        })}
        {items.length > 0 && <Link href="/app/reviews/" onClick={() => { markSeen(); close(); }} className="action soft mt-2 w-full">See all reviews</Link>}
      </>}
    </Menu>
  );
}
