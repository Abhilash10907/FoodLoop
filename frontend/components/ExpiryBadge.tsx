import type { ExpiryStatus } from "@/lib/types";

export function ExpiryBadge({
  status,
  label,
}: {
  status: ExpiryStatus;
  label: string;
}) {
  const styles: Record<ExpiryStatus, string> = {
    fresh:
      "bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950 dark:text-emerald-300 dark:border-emerald-800",
    expiring_soon:
      "bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950 dark:text-amber-300 dark:border-amber-700",
    expired:
      "bg-red-100 text-red-800 border-red-200 dark:bg-red-950 dark:text-red-300 dark:border-red-800",
    no_printed_expiry:
      "bg-sky-50 text-sky-900 border-sky-200 dark:bg-sky-950 dark:text-sky-200 dark:border-sky-800",
    freshness_check_due:
      "bg-amber-50 text-amber-900 border-amber-300 dark:bg-amber-950 dark:text-amber-200 dark:border-amber-700",
  };

  const dots: Record<ExpiryStatus, string> = {
    fresh: "bg-emerald-500",
    expiring_soon: "bg-amber-500",
    expired: "bg-red-500",
    no_printed_expiry: "bg-sky-500",
    freshness_check_due: "bg-amber-500",
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border ${styles[status]}`}
    >
      <span className={`w-2 h-2 rounded-full ${dots[status]}`} />
      {label}
    </span>
  );
}
