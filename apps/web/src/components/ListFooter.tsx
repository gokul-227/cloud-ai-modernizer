import { Button, ErrorNotice } from "./ui";

/** Says how much of a list is on screen and loads the next part. Draws nothing when the whole list is shown. */
export function ListFooter({ shown, total, hasMore, loading, error, onMore }: {
  shown: number; total?: number | string; hasMore?: boolean; loading?: boolean; error?: unknown; onMore: () => void;
}) {
  if (!hasMore) return null;
  return (
    <div className="mt-3 space-y-2">
      {error ? <ErrorNotice error={error} onRetry={onMore} /> : null}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p role="status" className="text-xs text-slate-500">Showing {shown.toLocaleString()}{total != null && ` of ${total.toLocaleString()}`}</p>
        <Button variant="secondary" loading={loading} onClick={onMore}>Load more</Button>
      </div>
    </div>
  );
}

type Paged = { items?: unknown[]; total?: number | string; hasNextPage: boolean; isFetchingNextPage: boolean; isFetchNextPageError: boolean; error: unknown; fetchNextPage: () => unknown };

/** ListFooter for a usePages list. */
export const PagesFooter = ({ list }: { list: Paged }) => (
  <ListFooter shown={list.items?.length ?? 0} total={list.total} hasMore={list.hasNextPage} loading={list.isFetchingNextPage}
    error={list.isFetchNextPageError ? list.error : null} onMore={() => list.fetchNextPage()} />
);
