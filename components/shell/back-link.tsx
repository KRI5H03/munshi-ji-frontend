"use client";

import { ArrowLeft } from "lucide-react";
import { useRouter } from "next/navigation";
import { GuardedLink, useIsBlocked } from "@/components/shell/navigation-guard";
import { openedRow } from "@/lib/opened-row";

/**
 * "← Back" above the title of a page. When this page was opened from a table row it returns to that
 * very list (same page, filter and place), whichever list it was; otherwise it goes to `href`.
 */
export function BackLink({ href, to }: { href: string; to: string }) {
  const router = useRouter();
  const isBlocked = useIsBlocked();
  return (
    <GuardedLink
      href={href}
      data-back
      aria-label={`Back to ${to}`}
      onNavigate={(event) => {
        // A plain click only; with unsaved changes the link itself asks first.
        if (!isBlocked() && openedRow.goBack(router)) event.preventDefault();
      }}
      className="-ml-2 inline-flex h-11 items-center gap-2 rounded-lg px-2 text-lg font-medium text-accent-foreground outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <ArrowLeft className="size-5" aria-hidden />
      Back
    </GuardedLink>
  );
}
