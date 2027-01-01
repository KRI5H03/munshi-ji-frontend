"use client";

import { useParams } from "next/navigation";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { PartyLink } from "@/components/customers/party-link";
import { OwnerOnly, PrintButton, SummaryPlaceholder, SummaryPrintHeader, tdNum, th, thNum, usePrint } from "@/components/summary/common";
import { ExcelButton } from "@/components/summary/excel-button";
import { BackLink } from "@/components/shell/back-link";
import { GuardedLink } from "@/components/shell/navigation-guard";
import { Card, PageHeader, tableCls } from "@/components/ui/kit";
import { ListError, NoSuchPage } from "@/components/ui/list-states";
import { OpenRow } from "@/components/ui/open-row";
import { OrderToggle } from "@/components/ui/order-toggle";
import { Pager } from "@/components/ui/pager";
import { Switch } from "@/components/ui/switch";
import { useListUrl } from "@/hooks/use-list-url";
import { getPeriod, type BillKind, type PeriodQuery, type PeriodSide, type SummaryBill } from "@/lib/api/summary";
import { formatBp, formatDate, formatPaise, formatSigned } from "@/lib/money";
import { sortFromUrl } from "@/lib/paging";
import { keys } from "@/lib/query";
import { backFromPeriod, gstTotal, periodTitle } from "@/lib/summary";
import { cn } from "@/lib/utils";

const KINDS: { value: BillKind; label: string }[] = [
  { value: "all", label: "All bills" },
  { value: "sales", label: "Sales" },
  { value: "purchases", label: "Purchases" },
];
const kindFromUrl = (raw: string | null): BillKind => (raw === "sales" || raw === "purchases" ? raw : "all");
const billHref = (b: SummaryBill) => (b.docType === "sale" ? `/bills/${b.id}` : `/purchases/${b.id}`);
const billCount = (n: number) => `${n.toLocaleString("en-IN")} ${n === 1 ? "bill" : "bills"}`;

/** Sales or purchases split by GST rate. Rates + round off = the total of the bills. */
function RateTable({ title, side }: { title: string; side: PeriodSide }) {
  const money = (v: number, cls = tdNum) => <td className={cls}>{formatPaise(v)}</td>;
  const foot = cn(tdNum, "py-1.5");
  return (
    <Card className="print-flat overflow-x-auto p-0 sm:p-0">
      <table className={`statement ${tableCls}`} aria-label={`${title} by GST rate`}>
        <thead className="border-b border-border bg-muted/60 text-muted-foreground">
          <tr>
            <th className={cn(th, "w-full whitespace-nowrap")}>
              <span className="text-foreground">{title}</span> by GST rate
            </th>
            {["Taxable", "CGST", "SGST", "IGST"].map((h) => (
              <th key={h} className={thNum}>
                {h}
              </th>
            ))}
            <th className={cn(thNum, "whitespace-nowrap")}>With GST</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {side.rates.map((r) => (
            <tr key={r.gstRateBp}>
              <td className="num px-3 py-1 font-semibold">{formatBp(r.gstRateBp)}</td>
              {money(r.taxable)}
              {money(r.cgst)}
              {money(r.sgst)}
              {money(r.igst)}
              {money(r.taxable + gstTotal(r))}
            </tr>
          ))}
          {side.roundOff !== 0 && (
            <tr>
              <td className="px-3 py-1">Round off</td>
              <td colSpan={4} />
              <td className={tdNum}>{formatSigned(side.roundOff)}</td>
            </tr>
          )}
        </tbody>
        <tfoot className="border-t-2 border-border font-bold">
          <tr>
            <td className="px-3 py-1.5 whitespace-nowrap">Total of {billCount(side.bills)}</td>
            {money(side.taxable, foot)}
            {money(side.cgst, foot)}
            {money(side.sgst, foot)}
            {money(side.igst, foot)}
            {money(side.total, foot)}
          </tr>
        </tfoot>
      </table>
    </Card>
  );
}

/** `plain`: on paper there is nothing to click, and thousands of links would be slow to draw. */
function BillsTable({ rows, plain }: { rows: SummaryBill[]; plain: boolean }) {
  const cells = (b: SummaryBill) => (
    <>
      <td className="num px-3 py-1 whitespace-nowrap">{formatDate(b.date)}</td>
      <td className="px-3 py-1">{b.docType === "sale" ? "Sale" : "Purchase"}</td>
      <td className="num px-3 py-1 font-semibold whitespace-nowrap">
        {plain ? (
          b.billNo
        ) : (
          <GuardedLink href={billHref(b)} className="underline-offset-4 hover:underline">
            {b.billNo}
          </GuardedLink>
        )}
      </td>
      <td className="w-full px-3 py-1">{plain ? b.partyName : <PartyLink id={b.partyId} name={b.partyName} />}</td>
      <td className={tdNum}>{formatPaise(b.taxable)}</td>
      <td className={tdNum}>{formatPaise(gstTotal(b))}</td>
      <td className={tdNum}>{formatPaise(b.total)}</td>
    </>
  );
  return (
    <table className={`statement ${tableCls}`} aria-label="Bills">
      <thead className="border-b border-border bg-muted/60 text-muted-foreground">
        <tr>
          <th className={th}>Date</th>
          <th className={th}>Type</th>
          <th className={th}>Bill no.</th>
          <th className={th}>Party</th>
          <th className={thNum}>Taxable</th>
          <th className={thNum}>GST</th>
          <th className={thNum}>Total</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-border">
        {rows.map((b) =>
          plain ? (
            <tr key={b.id}>{cells(b)}</tr>
          ) : (
            <OpenRow key={b.id} href={billHref(b)}>
              {cells(b)}
            </OpenRow>
          ),
        )}
      </tbody>
    </table>
  );
}

function Period({ firmId, fy, period }: { firmId: string; fy: string; period: string }) {
  const url = useListUrl();
  const q: PeriodQuery = { type: kindFromUrl(url.get("type")), sort: sortFromUrl(url.get("sort")), page: url.page };
  const shown = useQuery({
    queryKey: keys.summary(firmId, "period", fy, period, q),
    queryFn: ({ signal }) => getPeriod(fy, period, q, signal),
    placeholderData: keepPreviousData,
    staleTime: 0,
  });
  // Paper always gets every bill, sales and purchases, whatever page or filter is on the screen.
  const whole: PeriodQuery = { type: "all", sort: q.sort, page: 1, all: true };
  const printing = usePrint(keys.summary(firmId, "print", fy, period, whole), (signal) => getPeriod(fy, period, whole, signal));
  const back = <BackLink href={backFromPeriod(fy, period)} to={`the year ${fy}`} />;

  if (shown.isError && !shown.data) {
    return (
      <>
        <div className="mb-3">{back}</div>
        <ListError what="This page" error={shown.error} onRetry={() => shown.refetch()} />
      </>
    );
  }
  if (!shown.data) return <SummaryPlaceholder />;
  const data = printing.data ?? shown.data;
  const { rows, total, page } = data.bills;
  const title = periodTitle(fy, period);
  const dates = `${formatDate(data.from)} to ${formatDate(data.to)}. Amounts in ₹.`;
  return (
    <>
      <div className="no-print">
        <PageHeader
          back={back}
          title={title}
          sub={dates}
          actions={
            <>
              <PrintButton onClick={printing.print} preparing={printing.preparing} />
              <ExcelButton firmId={firmId} fy={fy} period={period} />
            </>
          }
        />
      </div>
      <div className="print-area grid grid-cols-1 gap-4">
        <SummaryPrintHeader firmId={firmId} title={`Summary of ${title}`} note={dates} />
        <RateTable title="Sales" side={data.sales} />
        <RateTable title="Purchases" side={data.purchases} />
        <div className={cn("transition-opacity duration-150", shown.isPlaceholderData && "opacity-60")}>
          <div className="no-print mb-3 flex flex-wrap items-center justify-between gap-3">
            <Switch label="Which bills" options={KINDS} value={q.type} onChange={(t) => url.set({ type: t === "all" ? null : t, page: null })} />
            <OrderToggle value={q.sort} onChange={(o) => url.set({ sort: o === "oldest" ? o : null, page: null })} />
          </div>
          {/* Ctrl+P prints the screen as it is; only the Print button fetches every bill. */}
          {!printing.data && total > rows.length && (
            <p className="print-only mb-2 font-bold">Only the {rows.length} bills on the screen, of {billCount(total)}. Use the Print button for all.</p>
          )}
          {rows.length === 0 && page > 1 ? (
            <NoSuchPage page={page} firstPageHref={url.href({ page: null })} />
          ) : rows.length === 0 ? (
            <p className="text-muted-foreground">No bills here.</p>
          ) : (
            <Card className="print-flat overflow-x-auto p-0 sm:p-0">
              <BillsTable rows={rows} plain={printing.data !== null} />
            </Card>
          )}
          <div className="no-print">{total > 0 && <Pager paged={data.bills} label="Bills" hrefFor={(n) => url.href({ page: n === 1 ? null : n })} />}</div>
        </div>
      </div>
    </>
  );
}

/** /summary/2026-27/2026-12 — one month, quarter or year: GST rates, then its bills. */
export function PeriodPage() {
  const { fy, period } = useParams<{ fy: string; period: string }>();
  return <OwnerOnly>{(firmId) => <Period key={`${fy}/${period}`} firmId={firmId} fy={decodeURIComponent(fy)} period={decodeURIComponent(period)} />}</OwnerOnly>;
}
