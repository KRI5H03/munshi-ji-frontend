"use client";

import { cn } from "@/lib/utils";

/** A few choices in one box, one of them on. */
export function Switch<T extends string>({ label, options, value, onChange }: { label: string; options: readonly { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex max-w-full shrink-0 overflow-x-auto rounded-lg border border-input bg-card p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "h-10 rounded-md px-4 font-medium whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
            value === o.value ? "bg-accent font-semibold text-accent-foreground" : "text-muted-foreground hover:bg-muted",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
