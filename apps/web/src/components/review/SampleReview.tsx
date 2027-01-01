"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { Button, ErrorNotice } from "@/components/ui";
import { useAccess } from "@/lib/access";
import { api, type Project, type Review } from "@/lib/api";

/** First run: open the organization's review of a small made-up project, without uploading anything. */
export function SampleReviewButton() {
  const access = useAccess();
  const router = useRouter();
  const qc = useQueryClient();
  const open = useMutation({
    mutationFn: () => api<Review>("/api/v1/sample-review", { method: "POST" }),
    onSuccess: (review) => {
      void qc.invalidateQueries({ queryKey: ["reviews"] });
      router.push(`/app/reviews/detail/?id=${review.id}`);
    },
  });
  if (!access.can("workspace:create") || !access.can("repository:analyze")) return null;
  return (
    <div className="mt-3 flex flex-col items-center gap-2">
      <Button variant="secondary" loading={open.isPending} onClick={() => open.mutate()}>Open a sample review</Button>
      <p className="text-xs text-fg-muted">See a full report on a small made-up project first. Nothing is uploaded.</p>
      <ErrorNotice error={open.error} onRetry={() => open.mutate()} />
    </div>
  );
}

export const isSample = (project?: Pick<Project, "settings"> | null) => project?.settings?.sample === true;

/** Shown on every page of a sample review so it is never mistaken for a review of the member's own code. */
export function SampleNotice() {
  return (
    <p role="note" className="panel mb-3 border-l-4 border-l-brand-600 px-4 py-3 text-sm">
      <strong>Sample review.</strong> This report is about a small made-up project, not your code. Start a review of your
      own project when you are ready.
    </p>
  );
}
