"use client";

import { useRouter } from "next/navigation";
import { useConfirmLeave } from "@/components/shell/navigation-guard";
import { openedRow } from "@/lib/opened-row";
import { cn } from "@/lib/utils";

/**
 * A table row that opens a page: click it, or move to it with the arrow keys and press Enter
 * (see useShortcuts). A row with no `href` can be stepped on but opens nothing.
 */
export function OpenRow({ href, className, children, ...props }: { href: string | null } & Omit<React.ComponentProps<"tr">, "onClick">) {
  const router = useRouter();
  const confirmLeave = useConfirmLeave();
  const open = () =>
    href &&
    confirmLeave(() => {
      openedRow.set(href);
      router.push(href);
    });
  return (
    <tr
      {...props}
      data-row
      data-href={href ?? undefined}
      tabIndex={-1}
      onClick={(e) => {
        // Portals too: a click inside a dialog opened from this row is not a click on the row.
        if (href && (e.target as Element).closest("a")?.getAttribute("href") === href) openedRow.set(href);
        if (!e.currentTarget.contains(e.target as Node) || (e.target as Element).closest("a, button, input, select, label")) return;
        if (window.getSelection()?.toString()) return; // copying text
        open();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" && e.target === e.currentTarget && !e.repeat) {
          e.preventDefault();
          open();
        }
      }}
      className={cn("outline-none hover:bg-muted/60 focus:bg-accent focus:ring-2 focus:ring-ring focus:ring-inset", href && "cursor-pointer", className)}
    >
      {children}
    </tr>
  );
}
