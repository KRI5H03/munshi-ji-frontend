"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { PartyLink } from "@/components/customers/party-link";
import { PrimaryAction } from "@/components/shell/list-actions";
import { GuardedLink } from "@/components/shell/navigation-guard";
import { openedRow } from "@/lib/opened-row";
import { CancelledLabel } from "@/components/ui/cancelled-label";
import { Card, PageHeader, btnOutline, btnPrimary, btnRow, tableCls } from "@/components/ui/kit";
import { OpenRow } from "@/components/ui/open-row";
import { ListError, ListMessage, ListPlaceholder, ListSearch, NoSuchPage } from "@/components/ui/list-states";
import { OrderToggle } from "@/components/ui/order-toggle";
import { Pager } from "@/components/ui/pager";
import { useListUrl, useUrlSearch } from "@/hooks/use-list-url";
import { useFirmId } from "@/hooks/use-firm-id";
import { listSales, salesOnDay } from "@/lib/api/sales";
import { showingText, sortFromUrl } from "@/lib/paging";
import { formatDate, formatRupees, todayIso } from "@/lib/money";
import { keys } from "@/lib/query";
import type { SaleRow } from "@/lib/types";
import { cn } from "@/lib/utils";

function Today() {
  const firmId = useFirmId();
  // The date is read in the browser only (the query is off until the firm is known), never while prerendering.
  const today = firmId ? todayIso() : "";
  const { data, isError } = useQuery({
    queryKey: keys.salesDay(firmId ?? "", today),
    queryFn: ({ signal }) => salesOnDay(today, signal),
    enabled: Boolean(firmId),
  });
  const count = data?.count;
  const total = data?.total;

  const value = (text: string | undefined) =>
    text === undefined ? (
      isError ? (
        <span className="text-muted-foreground">—</span>
      ) : (
        <span aria-hidden className="mt-2 block h-8 w-28 animate-pulse rounded-md bg-muted" />
      )
    ) : (
      text
    );

  return (
    <div className="grid gap-4 sm:grid-cols-2" aria-busy={data === undefined && !isError}>
      <Card>
        <p className="text-muted-foreground">Bills today</p>
        <p className="num mt-1 text-3xl font-bold">{value(count?.toLocaleString("en-IN"))}</p>
      </Card>
      <Card>
        <p className="text-muted-foreground">Sales today</p>
        <p className="num mt-1 text-3xl font-bold">{value(total === undefined ? undefined : formatRupees(total))}</p>
      </Card>
    </div>
  );
}

function Amount({ sale, className }: { sale: SaleRow; className?: string }) {
  const cancelled = sale.status === "cancelled";
  return (
    <span className={cn("num font-bold whitespace-nowrap", cancelled && "text-muted-foreground line-through", className)}>
      {formatRupees(sale.grandTotal)}
    </span>
  );
}

function BillsTable({ sales }: { sales: SaleRow[] }) {
  return (
    <Card className="hidden overflow-hidden p-0 sm:block sm:p-0">
      <table className={tableCls}>
        <thead className="border-b border-border bg-muted/60 text-muted-foreground">
          <tr>
            <th className="px-4 py-1 font-semibold">Bill no.</th>
            <th className="px-4 py-1 font-semibold">Date</th>
            <th className="px-4 py-1 font-semibold">Customer</th>
            <th className="px-4 py-1 text-right font-semibold">Amount</th>
            <th className="px-4 py-1">
              <span className="sr-only">Open</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {sales.map((s) => (
            <OpenRow key={s.id} href={`/bills/${s.id}`}>
              <td className="num px-4 py-1 font-bold whitespace-nowrap">{s.invoiceNo}</td>
              <td className="num px-4 py-1 whitespace-nowrap text-muted-foreground">{formatDate(s.date)}</td>
              <td className="px-4 py-1">
                <span className="flex flex-wrap items-center gap-2">
                  <PartyLink id={s.billedToContactId} name={s.billedToName} />
                  {s.status === "cancelled" && <CancelledLabel />}
                </span>
              </td>
              <td className="px-4 py-1 text-right">
                <Amount sale={s}  />
              </td>
              <td className="px-4 py-1 text-right">
                <GuardedLink href={`/bills/${s.id}`} className={btnRow} aria-label={`Open or print bill ${s.invoiceNo}`}>
                  Open / Print
                </GuardedLink>
              </td>
            </OpenRow>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

function BillCards({ sales }: { sales: SaleRow[] }) {
  return (
    <ul className="grid gap-3 sm:hidden">
      {sales.map((s) => (
        // The bill link covers the whole card; the name sits above it with its own link.
        <li key={s.id} className="relative rounded-xl border border-border bg-card p-4 has-[a[data-card]:focus-visible]:ring-3 has-[a[data-card]:focus-visible]:ring-ring/50">
          <span className="flex items-baseline justify-between gap-3">
            <GuardedLink data-card href={`/bills/${s.id}`} onNavigate={() => openedRow.set(`/bills/${s.id}`)} className="num text-lg font-bold outline-none after:absolute after:inset-0">
              {s.invoiceNo}
            </GuardedLink>
            <Amount sale={s} className="text-lg" />
          </span>
          <span className="mt-1 block">
            <PartyLink id={s.billedToContactId} name={s.billedToName} className="relative z-10" />
          </span>
          <span className="mt-1 flex items-center justify-between gap-3">
            <span className="num text-muted-foreground">{formatDate(s.date)}</span>
            {s.status === "cancelled" && <CancelledLabel />}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function BillsList() {
  const firmId = useFirmId();
  const url = useListUrl();
  const { text, setText, search, typing } = useUrlSearch(url);
  const sort = sortFromUrl(url.get("sort"));
  const page = url.page;
  const { data: paged, error, isError, isPending, isFetching, isPlaceholderData, refetch } = useQuery({
    queryKey: keys.salesPage(firmId ?? "", { q: search, sort, page }),
    queryFn: ({ signal }) => listSales({ q: search, sort, page }, signal),
    enabled: Boolean(firmId),
    // While the next page or search loads, keep showing the last one instead of flashing placeholders.
    placeholderData: keepPreviousData,
  });
  const data = paged?.rows;

  let body: React.ReactNode;
  if (isError && !data) {
    body = <ListError what="Bills" error={error} onRetry={() => refetch()} />;
  } else if (isPending || !data) {
    body = <ListPlaceholder label="Loading bills" columns={["w-24", "w-24", "flex-1", "w-24", "h-12 w-32"]} />;
  } else if (data.length === 0 && search) {
    body = (
      <ListMessage title={`No bill matches “${search}”`}>
        <p className="text-muted-foreground">Search by customer name or bill number, like 12/2026-27.</p>
        <button type="button" className={btnOutline} onClick={() => setText("")}>
          Clear search
        </button>
      </ListMessage>
    );
  } else if (data.length === 0 && page > 1) {
    body = <NoSuchPage page={page} firstPageHref={url.href({ page: null })} />;
  } else if (data.length === 0) {
    body = (
      <ListMessage title="No bills yet">
        <p className="text-muted-foreground">Bills you make will be listed here, newest first.</p>
        <GuardedLink href="/bills/new" className={btnPrimary}>
          <Plus className="size-5" aria-hidden />
          Make your first bill
        </GuardedLink>
      </ListMessage>
    );
  } else {
    body = (
      <div className={cn("transition-opacity duration-150", isPlaceholderData && "opacity-60")}>
        <BillsTable sales={data} />
        <BillCards sales={data} />
        {paged && <Pager paged={paged} label="Bills" hrefFor={(n) => url.href({ page: n === 1 ? null : n })} />}
      </div>
    );
  }

  return (
    <>
      <PageHeader title="Bills" sub={sort === "oldest" ? "Oldest first" : "Newest first"} actions={<PrimaryAction sectionHref="/bills" />} />

      <Today />

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1 basis-72">
          <ListSearch
            value={text}
            onChange={setText}
            label="Search bills"
            placeholder="Search customer name or bill number"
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
