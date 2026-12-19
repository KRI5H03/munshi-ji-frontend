"use client";

import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { PrimaryAction } from "@/components/shell/list-actions";
import { GuardedLink } from "@/components/shell/navigation-guard";
import { CancelledLabel } from "@/components/ui/cancelled-label";
import { Card, PageHeader, btnOutline, btnPrimary } from "@/components/ui/kit";
import { ListError, ListMessage, ListPlaceholder, ListSearch } from "@/components/ui/list-states";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useFirmId } from "@/hooks/use-firm-id";
import { PURCHASES_LIMIT, listPurchases } from "@/lib/api/purchases";
import { formatDate, formatRupees } from "@/lib/money";
import { keys } from "@/lib/query";
import type { PurchaseRow } from "@/lib/types";
import { cn } from "@/lib/utils";

function Amount({ purchase, className }: { purchase: PurchaseRow; className?: string }) {
  const cancelled = purchase.status === "cancelled";
  return (
    <span className={cn("num font-bold whitespace-nowrap", cancelled && "text-muted-foreground line-through", className)}>
      {formatRupees(purchase.grandTotal)}
    </span>
  );
}

function Status({ purchase }: { purchase: PurchaseRow }) {
  return purchase.status === "cancelled" ? <CancelledLabel /> : <span className="text-muted-foreground">Entered</span>;
}

function PurchasesTable({ purchases }: { purchases: PurchaseRow[] }) {
  return (
    <Card className="hidden overflow-hidden p-0 sm:block sm:p-0">
      <table className="w-full text-left">
        <thead className="border-b border-border bg-muted/60 text-muted-foreground">
          <tr>
            <th className="px-6 py-3 font-semibold">Supplier</th>
            <th className="px-4 py-3 font-semibold">Supplier bill no.</th>
            <th className="px-4 py-3 font-semibold">Date</th>
            <th className="px-4 py-3 text-right font-semibold">Amount</th>
            <th className="hidden px-4 py-3 font-semibold md:table-cell">Status</th>
            <th className="px-6 py-3">
              <span className="sr-only">Open</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {purchases.map((p) => (
            <tr key={p.id}>
              <td className="px-6 py-3">
                <span className="flex flex-wrap items-center gap-2 text-lg font-bold">
                  {p.billedToName}
                  {p.status === "cancelled" && (
                    <span className="md:hidden">
                      <CancelledLabel />
                    </span>
                  )}
                </span>
              </td>
              <td className="num px-4 py-3 whitespace-nowrap">{p.supplierInvoiceNo}</td>
              <td className="num px-4 py-3 whitespace-nowrap text-muted-foreground">{formatDate(p.date)}</td>
              <td className="px-4 py-3 text-right">
                <Amount purchase={p} className="text-lg" />
              </td>
              <td className="hidden px-4 py-3 md:table-cell">
                <Status purchase={p} />
              </td>
              <td className="px-6 py-3 text-right">
                <GuardedLink
                  href={`/purchases/${p.id}`}
                  className={btnOutline}
                  aria-label={`Open bill ${p.supplierInvoiceNo} from ${p.billedToName}`}
                >
                  Open
                </GuardedLink>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

function PurchaseCards({ purchases }: { purchases: PurchaseRow[] }) {
  return (
    <ul className="grid gap-3 sm:hidden">
      {purchases.map((p) => (
        <li key={p.id}>
          <GuardedLink
            href={`/purchases/${p.id}`}
            className="block rounded-xl border border-border bg-card p-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <span className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 text-lg font-bold">{p.billedToName}</span>
              <Amount purchase={p} className="text-lg" />
            </span>
            <span className="num mt-1 block">Bill {p.supplierInvoiceNo}</span>
            <span className="mt-1 flex items-center justify-between gap-3">
              <span className="num text-muted-foreground">{formatDate(p.date)}</span>
              {p.status === "cancelled" && <CancelledLabel />}
            </span>
          </GuardedLink>
        </li>
      ))}
    </ul>
  );
}

export function PurchasesList() {
  const firmId = useFirmId();
  const [text, setText] = useState("");
  const search = useDebouncedValue(text.trim(), 300);
  const { data, error, isError, isPending, isFetching, isPlaceholderData, refetch } = useQuery({
    queryKey: keys.purchasesSearch(firmId ?? "", search),
    queryFn: ({ signal }) => listPurchases(search, signal),
    enabled: Boolean(firmId),
    // While a new search loads, keep showing the last result instead of flashing placeholders.
    placeholderData: keepPreviousData,
  });
  const typing = text.trim() !== search;

  let body: React.ReactNode;
  if (isError && !data) {
    body = <ListError what="Purchases" error={error} onRetry={() => refetch()} />;
  } else if (isPending || !data) {
    body = <ListPlaceholder label="Loading purchases" columns={["flex-1", "w-28", "w-24", "w-24", "w-20", "h-12 w-20"]} />;
  } else if (data.length === 0 && search) {
    body = (
      <ListMessage title={`No purchase matches “${search}”`}>
        <p className="text-muted-foreground">Search by supplier name or the supplier’s bill number, like SV-42.</p>
        <button type="button" className={btnOutline} onClick={() => setText("")}>
          Clear search
        </button>
      </ListMessage>
    );
  } else if (data.length === 0) {
    body = (
      <ListMessage title="No purchases yet">
        <p className="text-muted-foreground">
          Enter the bills your suppliers give you. Saving one adds its pieces to stock.
        </p>
        <GuardedLink href="/purchases/new" className={btnPrimary}>
          <Plus className="size-5" aria-hidden />
          Enter your first purchase
        </GuardedLink>
      </ListMessage>
    );
  } else {
    body = (
      <div className={cn("transition-opacity duration-150", isPlaceholderData && "opacity-60")}>
        <PurchasesTable purchases={data} />
        <PurchaseCards purchases={data} />
        {data.length >= PURCHASES_LIMIT && (
          <p className="mt-4 text-muted-foreground">
            Showing the latest {PURCHASES_LIMIT} purchases. Search to find older ones.
          </p>
        )}
      </div>
    );
  }

  return (
    <>
      <PageHeader title="Purchases" sub="Bills from suppliers, newest first" actions={<PrimaryAction sectionHref="/purchases" />} />
      <ListSearch
        value={text}
        onChange={setText}
        label="Search purchases"
        placeholder="Search supplier name or supplier bill no."
      />
      <p className="sr-only" role="status">
        {typing || (isFetching && isPlaceholderData) ? "Searching" : data ? `${data.length} purchases shown` : ""}
      </p>
      <div className="mt-6">{body}</div>
    </>
  );
}
