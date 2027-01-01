"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { PartyLink } from "@/components/customers/party-link";
import { PrimaryAction } from "@/components/shell/list-actions";
import { GuardedLink } from "@/components/shell/navigation-guard";
import { openedRow } from "@/lib/opened-row";
import { Card, PageHeader, btnOutline, btnPrimary, btnRow, tableCls } from "@/components/ui/kit";
import { OpenRow } from "@/components/ui/open-row";
import { ListError, ListMessage, ListPlaceholder, ListSearch, NoSuchPage } from "@/components/ui/list-states";
import { OrderToggle } from "@/components/ui/order-toggle";
import { Pager } from "@/components/ui/pager";
import { StateBadge } from "@/components/ui/state-badge";
import { useListUrl, useUrlSearch } from "@/hooks/use-list-url";
import { useFirmId } from "@/hooks/use-firm-id";
import { listPurchases } from "@/lib/api/purchases";
import { showingText, sortFromUrl } from "@/lib/paging";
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

function PurchasesTable({ purchases }: { purchases: PurchaseRow[] }) {
  return (
    <Card className="hidden overflow-hidden p-0 sm:block sm:p-0">
      <table className={tableCls}>
        <thead className="border-b border-border bg-muted/60 text-muted-foreground">
          <tr>
            <th className="px-4 py-1 font-semibold">Supplier</th>
            <th className="px-4 py-1 font-semibold">Supplier bill no.</th>
            <th className="px-4 py-1 font-semibold">Date</th>
            <th className="px-4 py-1 text-right font-semibold">Amount</th>
            <th className="hidden px-4 py-1 font-semibold md:table-cell">Status</th>
            <th className="px-4 py-1">
              <span className="sr-only">Open</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {purchases.map((p) => (
            <OpenRow key={p.id} href={`/purchases/${p.id}`}>
              <td className="px-4 py-1">
                <span className="flex flex-wrap items-center gap-2 font-bold">
                  <PartyLink id={p.billedToContactId} name={p.billedToName} />
                  <span className="md:hidden">
                    <StateBadge state={p.state} />
                  </span>
                </span>
              </td>
              <td className="num px-4 py-1 whitespace-nowrap">{p.supplierInvoiceNo}</td>
              <td className="num px-4 py-1 whitespace-nowrap text-muted-foreground">{formatDate(p.date)}</td>
              <td className="px-4 py-1 text-right">
                <Amount purchase={p}  />
              </td>
              <td className="hidden px-4 py-1 md:table-cell">
                <StateBadge state={p.state} />
              </td>
              <td className="px-4 py-1 text-right">
                <GuardedLink
                  href={`/purchases/${p.id}`}
                  className={btnRow}
                  aria-label={`Open bill ${p.supplierInvoiceNo} from ${p.billedToName}`}
                >
                  Open
                </GuardedLink>
              </td>
            </OpenRow>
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
        // The bill link covers the whole card; the name sits above it with its own link.
        <li key={p.id} className="relative rounded-xl border border-border bg-card p-4 has-[a[data-card]:focus-visible]:ring-3 has-[a[data-card]:focus-visible]:ring-ring/50">
          <span className="flex items-baseline justify-between gap-3">
            <PartyLink id={p.billedToContactId} name={p.billedToName} className="relative z-10 min-w-0 text-lg font-bold" />
            <Amount purchase={p} className="text-lg" />
          </span>
          <GuardedLink data-card href={`/purchases/${p.id}`} onNavigate={() => openedRow.set(`/purchases/${p.id}`)} className="num mt-1 block outline-none after:absolute after:inset-0">
            Bill {p.supplierInvoiceNo}
          </GuardedLink>
          <span className="mt-1 flex items-center justify-between gap-3">
            <span className="num text-muted-foreground">{formatDate(p.date)}</span>
            <StateBadge state={p.state} />
          </span>
        </li>
      ))}
    </ul>
  );
}

export function PurchasesList() {
  const firmId = useFirmId();
  const url = useListUrl();
  const { text, setText, search, typing } = useUrlSearch(url);
  const sort = sortFromUrl(url.get("sort"));
  const page = url.page;
  const { data: paged, error, isError, isPending, isFetching, isPlaceholderData, refetch } = useQuery({
    queryKey: keys.purchasesPage(firmId ?? "", { q: search, sort, page }),
    queryFn: ({ signal }) => listPurchases({ q: search, sort, page }, signal),
    enabled: Boolean(firmId),
    // While the next page or search loads, keep showing the last one instead of flashing placeholders.
    placeholderData: keepPreviousData,
  });
  const data = paged?.rows;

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
  } else if (data.length === 0 && page > 1) {
    body = <NoSuchPage page={page} firstPageHref={url.href({ page: null })} />;
  } else if (data.length === 0) {
    body = (
      <ListMessage title="No purchases yet">
        <p className="text-muted-foreground">
          Enter the bills your suppliers give you.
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
        {paged && <Pager paged={paged} label="Purchases" hrefFor={(n) => url.href({ page: n === 1 ? null : n })} />}
      </div>
    );
  }

  return (
    <>
      <PageHeader
        title="Purchases"
        sub={`Bills from suppliers, ${sort === "oldest" ? "oldest" : "newest"} first`}
        actions={<PrimaryAction sectionHref="/purchases" />}
      />
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1 basis-72">
          <ListSearch
            value={text}
            onChange={setText}
            label="Search purchases"
            placeholder="Search supplier name or supplier bill no."
          />
        </div>
        <OrderToggle value={sort} onChange={(o) => url.set({ sort: o === "oldest" ? o : null, page: null })} />
      </div>
      <p className="sr-only" role="status">
        {typing || (isFetching && isPlaceholderData) ? "Searching" : paged ? showingText(paged) : ""}
      </p>
      <div className="mt-4">{body}</div>
    </>
  );
}
