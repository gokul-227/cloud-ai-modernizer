"use client";

import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { api, session, type Page, type Project, type Review, type ReviewSummary, type Workspace } from "./api";

const withCursor = (path: string, cursor: string) =>
  cursor ? `${path}${path.includes("?") ? "&" : "?"}cursor=${encodeURIComponent(cursor)}` : path;

/** How many rows match across every page. Falls back to "50+" while an older API sends no total. */
export const pageTotal = (p: Page<unknown>): number | string => p.total ?? (p.next_cursor ? `${p.items.length}+` : p.items.length);

/** A cursor list shown page by page. Pair it with <ListFooter>, so that a shortened list always says so. */
export function usePages<T>(queryKey: unknown[], path: string, { poll, ...options }: { poll?: (item: T) => boolean; enabled?: boolean } = {}) {
  const query = useInfiniteQuery({
    queryKey: [...queryKey, "pages"],
    queryFn: ({ pageParam }) => api<Page<T>>(withCursor(path, pageParam)),
    initialPageParam: "",
    getNextPageParam: (p) => p.next_cursor ?? undefined,
    // Typing in a search box keeps the last results on screen until the new ones arrive.
    placeholderData: keepPreviousData,
    refetchInterval: (q) => (poll && q.state.data?.pages.some((p) => p.items.some(poll)) ? 5000 : false),
    ...options,
  });
  const pages = query.data?.pages;
  const items = pages?.flatMap((p) => p.items);
  const last = pages?.at(-1);
  return { ...query, items, total: items && last && pageTotal({ items, next_cursor: last.next_cursor, total: last.total }) };
}

/** Every row of a cursor list, for menus that must offer all of them. */
export async function allPages<T>(path: string, expectedOrg: string | null = session.org()): Promise<Page<T>> {
  const items: T[] = [];
  const seen = new Set<string>();
  let cursor: string | null = "";
  while (cursor !== null) {
    if (seen.has(cursor)) {
      throw new Error("The service repeated a page. Reload to try again.");
    }
    seen.add(cursor);
    const page: Page<T> = await api<Page<T>>(withCursor(path, cursor), { expectedOrg });
    items.push(...page.items);
    cursor = page.next_cursor ?? null;
  }
  return { items, next_cursor: null, total: items.length };
}

export const useWorkspaces = (expectedOrg?: string | null) =>
  useQuery({ queryKey: ["workspaces"], queryFn: () => allPages<Workspace>("/api/v1/workspaces?limit=200", expectedOrg) });

/** The newest projects and the number of all projects. Use usePages or allPages to reach the rest. */
export const useRecentProjects = () =>
  useQuery({ queryKey: ["projects"], queryFn: () => api<Page<Project>>("/api/v1/projects?limit=200") });

export const isActive = (r: Pick<Review, "status">) => r.status === "queued" || r.status === "running";

/** Totals, scores and finding counts over every review, not only the ones on screen. */
export const useReviewSummary = () =>
  useQuery({
    queryKey: ["reviews", "summary"],
    queryFn: () => api<ReviewSummary>("/api/v1/reviews/summary"),
    refetchInterval: (q) => (q.state.data?.in_progress ? 5000 : false),
  });

/** One project's reviews, newest first. Shared by every panel of the project page. */
export const useProjectReviews = (projectId: string) =>
  usePages<Review>(["reviews", projectId], `/api/v1/projects/${projectId}/reviews?limit=20`, { poll: isActive, enabled: !!projectId });

export function useDebounced<T>(value: T, delay = 250): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return settled;
}

/** Draws a long list that is already loaded in steps. Change `resetKey` (a search or filter) to start again at the top. */
export function useSteps<T>(items: T[] | undefined, resetKey = "", step = 50) {
  const [at, setAt] = useState({ resetKey, size: step });
  const size = at.resetKey === resetKey ? at.size : step;
  const total = items?.length ?? 0;
  return {
    items: items?.slice(0, size),
    footer: { shown: Math.min(size, total), total, hasMore: total > size, onMore: () => setAt({ resetKey, size: size + step }) },
  };
}
