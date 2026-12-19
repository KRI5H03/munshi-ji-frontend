"use client";

import type { Sort } from "@/lib/paging";
import { cn } from "@/lib/utils";

/** Newest first / Oldest first, on every dated list. */
export function OrderToggle({ value, onChange }: { value: Sort; onChange: (o: Sort) => void }) {
  return (
    <div role="radiogroup" aria-label="Order" className="inline-flex shrink-0 rounded-lg border border-input bg-card p-1">
      {(["newest", "oldest"] as const).map((o) => (
        <button
          key={o}
          type="button"
          role="radio"
          aria-checked={value === o}
          onClick={() => onChange(o)}
          className={cn(
            "h-10 rounded-md px-4 font-medium whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
            value === o ? "bg-accent font-semibold text-accent-foreground" : "text-muted-foreground hover:bg-muted",
          )}
        >
          {o === "newest" ? "Newest first" : "Oldest first"}
        </button>
      ))}
    </div>
  );
}
