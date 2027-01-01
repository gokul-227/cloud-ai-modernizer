import { useCurrentMembership } from "@/lib/hooks";

export function ArchiveNotice() {
  const days = useCurrentMembership().membership?.organization.archive_days;
  return <p className="my-2 text-sm text-fg-muted">
    {days == null ? "Check organization settings for code retention."
      : days === 0 ? "New archives and indexes are kept until deleted."
      : `New archives and indexes expire after ${days} days. Review reports are kept.`}
  </p>;
}
