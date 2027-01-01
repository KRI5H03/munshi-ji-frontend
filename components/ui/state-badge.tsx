import { STATE_LABEL } from "@/lib/payments";
import { formatRupees } from "@/lib/money";
import type { BillState } from "@/lib/types";
import { cn } from "@/lib/utils";

const STATE_CLS: Record<BillState, string> = {
  paid: "border-emerald-600/40 bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
  part_paid: "border-amber-600/40 bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  unpaid: "border-destructive/40 bg-destructive/5 text-destructive",
  cancelled: "border-border bg-muted text-muted-foreground",
};

/** Paid, Part-paid (with what is due), Unpaid or Cancelled. The same on the party page and the Purchases list. */
export function StateBadge({ state, due }: { state: BillState; due?: number }) {
  return (
    <span className={cn("inline-flex items-center rounded-md border px-2 text-sm font-semibold", STATE_CLS[state])}>
      {STATE_LABEL[state]}
      {state === "part_paid" && due !== undefined && <span className="num font-normal">, {formatRupees(due)} due</span>}
    </span>
  );
}
