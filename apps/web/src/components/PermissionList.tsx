import { Check } from "lucide-react";
import { groupPermissions, permissionLabel } from "@/lib/permissions";

/** A role's permissions in plain words, grouped by area. The key stays available as a tooltip. */
export function PermissionList({ permissions, label, columns }: { permissions: string[]; label: string; columns?: boolean }) {
  return (
    <div className={columns ? "grid gap-4 sm:grid-cols-2 xl:grid-cols-3" : "space-y-3"} role="group" aria-label={label}>
      {groupPermissions(permissions).map(([group, keys]) => (
        <div key={group}>
          <p className="text-xs font-semibold text-slate-500">{group}</p>
          <ul className="mt-1 space-y-1">
            {keys.map((key) => (
              <li key={key} title={key} className="flex items-start gap-2"><Check size={15} className="mt-1 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />{permissionLabel(key)}</li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
