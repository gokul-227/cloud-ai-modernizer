import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { BreadcrumbItem } from "@/lib/publicPages";

export function Breadcrumbs({ items }: { items: BreadcrumbItem[] }) {
  return (
    <nav aria-label="Breadcrumb" className="mb-4 text-xs text-fg-muted">
      <ol className="flex flex-wrap items-center gap-1">
        {items.map((item, index) => {
          const isLast = index === items.length - 1;
          return (
            <li key={item.path} className="inline-flex items-center gap-1">
              {index > 0 && <ChevronRight size={14} aria-hidden className="shrink-0" />}
              {isLast ? (
                <span aria-current="page" className="font-medium text-slate-900 dark:text-slate-100">
                  {item.name}
                </span>
              ) : (
                <Link href={item.path} className="inline-flex items-center text-link hover:underline">
                  {item.name}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
