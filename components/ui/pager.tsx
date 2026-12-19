"use client";

import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { pageNumbers, showingText, type Paged } from "@/lib/paging";
import { cn } from "@/lib/utils";

const cell =
  "inline-flex h-11 min-w-11 items-center justify-center rounded-lg px-3 font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

/**
 * Under every list: "Showing 51–100 of 5,653" and ‹ Prev 1 2 3 … 12 Next ›.
 * Each page is a link (`hrefFor`), so it opens in a new tab and Back works.
 */
export function Pager({ paged, hrefFor, label }: { paged: Paged; hrefFor: (page: number) => string; label: string }) {
  const pages = Math.max(1, Math.ceil(paged.total / paged.pageSize));
  const page = Math.min(paged.page, pages);
  if (paged.total === 0) return null;
  const edge = (to: number, disabled: boolean, children: React.ReactNode, rel: string) =>
    disabled ? (
      <span aria-disabled className={cn(cell, "gap-1 text-muted-foreground/60")}>
        {children}
      </span>
    ) : (
      <Link href={hrefFor(to)} rel={rel} className={cn(cell, "gap-1 border border-input bg-card hover:bg-muted")}>
        {children}
      </Link>
    );
  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
      <p className="num text-muted-foreground" data-testid="showing">
        {showingText({ ...paged, page })}
      </p>
      {pages > 1 && (
        <nav aria-label={`${label} pages`} className="flex flex-wrap items-center gap-1">
          {edge(page - 1, page <= 1, <><ChevronLeft className="size-5" aria-hidden />Prev</>, "prev")}
          {pageNumbers(page, pages).map((n, i) =>
            n === null ? (
              <span key={`gap-${i}`} aria-hidden className="px-1 text-muted-foreground">
                …
              </span>
            ) : n === page ? (
              <span key={n} aria-current="page" className={cn(cell, "num bg-primary text-primary-foreground")}>
                {n}
              </span>
            ) : (
              <Link key={n} href={hrefFor(n)} aria-label={`Page ${n}`} className={cn(cell, "num hover:bg-muted")}>
                {n}
              </Link>
            ),
          )}
          {edge(page + 1, page >= pages, <>Next<ChevronRight className="size-5" aria-hidden /></>, "next")}
        </nav>
      )}
    </div>
  );
}
