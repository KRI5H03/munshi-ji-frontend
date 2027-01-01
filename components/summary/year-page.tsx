"use client";

import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { SalesPurchasesChart } from "@/components/summary/bar-chart";
import { OwnerOnly, PrintButton, SummaryPlaceholder, SummaryPrintHeader, tdNum, th, thNum } from "@/components/summary/common";
import { ExcelButton } from "@/components/summary/excel-button";
import { GstToPay } from "@/components/summary/gst-to-pay";
import { BackLink } from "@/components/shell/back-link";
import { GuardedLink } from "@/components/shell/navigation-guard";
import { Card, PageHeader, tableCls } from "@/components/ui/kit";
import { ListError } from "@/components/ui/list-states";
import { OpenRow } from "@/components/ui/open-row";
import { Switch } from "@/components/ui/switch";
import { useListUrl } from "@/hooks/use-list-url";
import { getYear, type Figures, type YearSummary } from "@/lib/api/summary";
import { formatMonth, formatPaise } from "@/lib/money";
import { keys } from "@/lib/query";
import { FIGURES, VIEWS, periodHref, periodTitle, viewFromUrl, type SummaryView } from "@/lib/summary";

const figureCells = (f: Figures) =>
  FIGURES.map(({ key }) => (
    <td key={key} className={tdNum}>
      {formatPaise(f[key])}
    </td>
  ));

function FiguresTable({ data, view }: { data: YearSummary; view: Exclude<SummaryView, "gst"> }) {
  const { fy, total } = data;
  const rows: (Figures & { period: string })[] =
    view === "month"
      ? data.months.map((m) => ({ ...m, period: m.month }))
      : view === "quarter"
        ? data.quarters.map((q) => ({ ...q, period: q.quarter }))
        : [{ ...total, period: "year" }];
  const head = { month: "Month", quarter: "Quarter", year: "Year" }[view];
  return (
    <div className="grid grid-cols-1 gap-4">
      {view !== "year" && (
        <Card className="print-flat">
          <SalesPurchasesChart
            bars={rows.map((r) => ({
              // "Apr", or "Apr to Jun"
              label: view === "month" ? formatMonth(r.period).slice(0, 3) : { q1: "Apr to Jun", q2: "Jul to Sep", q3: "Oct to Dec", q4: "Jan to Mar" }[r.period]!,
              title: periodTitle(fy, r.period),
              sales: r.sales,
              purchases: r.purchases,
            }))}
          />
        </Card>
      )}
      <Card className="print-flat overflow-x-auto p-0 sm:p-0">
        <table className={`statement ${tableCls}`} aria-label={`${head} totals`}>
          <thead className="border-b border-border bg-muted/60 text-muted-foreground">
            <tr>
              <th className={th}>{head}</th>
              {FIGURES.map((f) => (
                <th key={f.key} className={thNum}>
                  {f.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((r) => (
              <OpenRow key={r.period} href={periodHref(fy, r.period)}>
                <td className="px-3 py-1 font-semibold whitespace-nowrap">
                  <GuardedLink href={periodHref(fy, r.period)} className="underline-offset-4 hover:underline">
                    {periodTitle(fy, r.period)}
                  </GuardedLink>
                </td>
                {figureCells(r)}
              </OpenRow>
            ))}
          </tbody>
          {view !== "year" && (
            <tfoot className="border-t-2 border-border font-bold">
              <tr data-testid="total-row">
                <td className="px-3 py-1.5">Total</td>
                {figureCells(total)}
              </tr>
            </tfoot>
          )}
        </table>
      </Card>
    </div>
  );
}

function Year({ firmId, fy }: { firmId: string; fy: string }) {
  const url = useListUrl();
  const view = viewFromUrl(url.get("view"));
  const q = useQuery({ queryKey: keys.summary(firmId, "year", fy), queryFn: ({ signal }) => getYear(fy, signal), staleTime: 0 });
  const back = <BackLink href="/summary" to="all years" />;
  if (q.isError && !q.data) {
    return (
      <>
        <div className="mb-3">{back}</div>
        <ListError what="This year" error={q.error} onRetry={() => q.refetch()} />
      </>
    );
  }
  if (!q.data) return <SummaryPlaceholder />;
  const note = view === "gst" ? "Amounts in ₹. GST on sales, less the credit from purchases." : "Amounts in ₹. Sales and purchases include GST. Received and paid leave out kasar.";
  return (
    <>
      <div className="no-print">
        <PageHeader
          back={back}
          title={`Summary ${fy}`}
          sub={note}
          actions={
            <>
              <PrintButton onClick={() => window.print()} />
              <ExcelButton firmId={firmId} fy={fy} period="year" label="Excel, full year" />
            </>
          }
        />
        <div className="mb-4">
          <Switch label="Show by" options={VIEWS} value={view} onChange={(v) => url.set({ view: v === "month" ? null : v })} />
        </div>
      </div>
      <div className="print-area">
        <SummaryPrintHeader firmId={firmId} title={`Summary ${fy}${{ month: ", by month", quarter: ", by quarter", year: "", gst: ", GST to pay" }[view]}`} note={note} />
        {view === "gst" ? <GstToPay data={q.data} /> : <FiguresTable data={q.data} view={view} />}
      </div>
    </>
  );
}

/** /summary/2026-27 — one financial year by month, by quarter, as a whole, and its GST to pay. */
export function YearPage() {
  const { fy } = useParams<{ fy: string }>();
  return <OwnerOnly>{(firmId) => <Year key={fy} firmId={firmId} fy={decodeURIComponent(fy)} />}</OwnerOnly>;
}
