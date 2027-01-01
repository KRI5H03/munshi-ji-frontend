"use client";

import { GuardedLink } from "@/components/shell/navigation-guard";
import { openedRow } from "@/lib/opened-row";
import { cn } from "@/lib/utils";

/** A customer's or supplier's name that opens their page. Esc there comes back here. */
export function PartyLink({ id, name, className, onOpen }: { id: string; name: string; className?: string; onOpen?: () => void }) {
  const href = `/customers/${id}`;
  return (
    <GuardedLink
      href={href}
      onNavigate={() => {
        openedRow.set(href);
        onOpen?.();
      }}
      className={cn("rounded-sm underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50", className)}
    >
      {name}
    </GuardedLink>
  );
}
