"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { AdjustStockButton } from "@/components/items/adjust-stock";
import { StockText } from "@/components/items/stock-badge";
import { PrimaryAction } from "@/components/shell/list-actions";
import { GuardedLink } from "@/components/shell/navigation-guard";
import { openedRow } from "@/lib/opened-row";
import { Card, PageHeader, btnOutline, btnPrimary, btnRow, tableCls } from "@/components/ui/kit";
import { OpenRow } from "@/components/ui/open-row";
import { ListError, ListMessage, ListPlaceholder, ListSearch, NoSuchPage } from "@/components/ui/list-states";
import { Pager } from "@/components/ui/pager";
import { useListUrl, useUrlSearch } from "@/hooks/use-list-url";
import { useFirmId } from "@/hooks/use-firm-id";
import { useTrackStock } from "@/hooks/use-track-stock";
import { listItemsPage } from "@/lib/api/items";
import { itemMeta, itemText } from "@/lib/item";
import { showingText } from "@/lib/paging";
import { keys } from "@/lib/query";
import type { Item } from "@/lib/types";
import { cn } from "@/lib/utils";

function ItemsTable({ firmId, items }: { firmId: string; items: Item[] }) {
  const trackStock = useTrackStock();
  return (
    <Card className="hidden overflow-hidden p-0 sm:block sm:p-0">
      <table className={tableCls}>
        <thead className="border-b border-border bg-muted/60 text-muted-foreground">
          <tr>
            <th className="px-4 py-1 font-semibold">Item</th>
            <th className="px-4 py-1 font-semibold">Design no.</th>
            <th className="px-4 py-1 font-semibold">HSN</th>
            {trackStock && <th className="px-4 py-1 text-right font-semibold">In stock</th>}
            <th className="px-4 py-1">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {items.map((i) => (
            <OpenRow key={i.id} href={`/items/${i.id}`}>
              <td className="px-4 py-1 font-bold">{i.description}</td>
              <td className="num px-4 py-1 whitespace-nowrap">{i.designNo}</td>
              <td className="num px-4 py-1 whitespace-nowrap text-muted-foreground">{i.hsnCode}</td>
              {trackStock && (
                <td className="px-4 py-1 text-right">
                  <StockText qty={i.stockQty} unit={i.unit} />
                </td>
              )}
              <td className="px-4 py-1">
                <span className="flex justify-end gap-2">
                  {trackStock && <AdjustStockButton firmId={firmId} item={i} className={btnRow} />}
                  <GuardedLink
                    href={`/items/${i.id}`}
                    className={btnRow}
                    aria-label={`Edit ${itemText(i, false)}`}
                  >
                    Edit
                  </GuardedLink>
                </span>
              </td>
            </OpenRow>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

function ItemCards({ firmId, items }: { firmId: string; items: Item[] }) {
  const trackStock = useTrackStock();
  return (
    <ul className="grid gap-3 sm:hidden">
      {items.map((i) => (
        <li key={i.id} className="rounded-xl border border-border bg-card">
          <GuardedLink
            href={`/items/${i.id}`} onNavigate={() => openedRow.set(`/items/${i.id}`)}
            aria-label={`Edit ${itemText(i, false)}`}
            className="block rounded-t-xl p-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <span className="flex items-baseline justify-between gap-3">
              <span className="text-lg font-bold">{i.description}</span>
              {trackStock && <StockText qty={i.stockQty} unit={i.unit} className="text-lg" />}
            </span>
            <span className="num mt-1 block text-muted-foreground">
              {itemMeta(i, false)}
            </span>
          </GuardedLink>
          {trackStock && (
            <div className="border-t border-border px-4 py-3">
              <AdjustStockButton firmId={firmId} item={i} className="h-11 w-full" />
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

export function ItemsList() {
  const trackStock = useTrackStock();
  const firmId = useFirmId();
  const url = useListUrl();
  const { text, setText, search, typing } = useUrlSearch(url);
  const page = url.page;
  const { data: paged, error, isError, isPending, isFetching, isPlaceholderData, refetch } = useQuery({
    queryKey: keys.itemsPage(firmId ?? "", { q: search, page }),
    queryFn: ({ signal }) => listItemsPage({ q: search, page }, signal),
    enabled: Boolean(firmId),
    placeholderData: keepPreviousData,
  });
  const data = paged?.rows;

  let body: React.ReactNode;
  if (isError && !data) {
    body = <ListError what="Items" error={error} onRetry={() => refetch()} />;
  } else if (isPending || !data) {
    body = <ListPlaceholder label="Loading items" columns={["flex-1", "w-24", "w-24", "w-24", "h-12 w-20"]} />;
  } else if (data.length === 0 && search) {
    body = (
      <ListMessage title={`No item matches “${search}”`}>
        <p className="text-muted-foreground">Search by item name or design no., like BC-101.</p>
        <button type="button" className={btnOutline} onClick={() => setText("")}>
          Clear search
        </button>
      </ListMessage>
    );
  } else if (data.length === 0 && page > 1) {
    body = <NoSuchPage page={page} firstPageHref={url.href({ page: null })} />;
  } else if (data.length === 0) {
    body = (
      <ListMessage title="No items yet">
        <p className="text-muted-foreground">Add the goods you sell{trackStock ? ", with the stock you have now" : ""}.</p>
        <GuardedLink href="/items/new" className={btnPrimary}>
          <Plus className="size-5" aria-hidden />
          Add your first item
        </GuardedLink>
      </ListMessage>
    );
  } else {
    body = (
      <div className={cn("transition-opacity duration-150", isPlaceholderData && "opacity-60")}>
        <ItemsTable firmId={firmId ?? ""} items={data} />
        <ItemCards firmId={firmId ?? ""} items={data} />
        {paged && <Pager paged={paged} label="Items" hrefFor={(n) => url.href({ page: n === 1 ? null : n })} />}
      </div>
    );
  }

  return (
    <>
      <PageHeader
        title="Items"
        sub={trackStock ? "Stock goes down by itself when you save a bill" : "The goods you buy and sell"}
        actions={<PrimaryAction sectionHref="/items" />}
      />
      <ListSearch value={text} onChange={setText} label="Search items" placeholder="Search item name or design no." />
      <p className="sr-only" role="status">
        {typing || (isFetching && isPlaceholderData) ? "Searching" : paged ? showingText(paged) : ""}
      </p>
      <div className="mt-4">{body}</div>
    </>
  );
}
