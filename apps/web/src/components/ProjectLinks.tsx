import Link from "next/link";

export function ProjectLinks({ project, review }: { project: string; review?: string }) {
  const report = review && `/app/reviews/detail/?id=${encodeURIComponent(review)}`;
  const item = "flex min-h-11 items-center rounded-lg px-3 font-semibold text-link hover:bg-hover";
  return (
    <nav aria-label="Project shortcuts" className="flex flex-wrap border-t border-divider px-2">
      {report && <>
        <Link className={item} href={report + "#findings"}>Findings</Link>
        <Link className={item} href={report + "#architecture"}>Architecture</Link>
        <Link className={item} href={report + "#cost"}>Cost</Link>
      </>}
      <a className={item} href={`?id=${encodeURIComponent(project)}&tab=3#repository`}>Ask the code</a>
      {report && <Link className={item} href={report + "#export"}>Share</Link>}
    </nav>
  );
}
